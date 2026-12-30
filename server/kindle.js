import JSZip from 'jszip';
import nodemailer from 'nodemailer';
import { extractArticle } from './reader.js';
import { getEffectiveSmtpPass } from './storage.js';

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatReadableDate(dateStr) {
  const [year, month, day] = String(dateStr).split('-').map(Number);
  if (!year || !month || !day) return dateStr;
  const d = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

async function runWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

const EPUB_CSS = `
body {
  font-family: Georgia, "Bookerly", "Times New Roman", serif;
  line-height: 1.55;
  margin: 0;
  padding: 0 0.4em;
  color: #111111;
}
.masthead {
  text-align: center;
  border-top: 3px solid #111111;
  border-bottom: 1px solid #111111;
  padding: 1.2em 0 1em;
  margin-bottom: 1.4em;
}
.masthead-kicker {
  font-family: sans-serif;
  font-size: 0.72em;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  margin: 0 0 0.5em;
}
.masthead h1 {
  font-size: 2.1em;
  margin: 0.1em 0;
  line-height: 1.1;
}
.masthead-meta {
  font-family: sans-serif;
  font-size: 0.8em;
  color: #444444;
  margin-top: 0.6em;
}
.lead-box {
  border-left: 3px solid #111111;
  padding: 0.4em 0 0.4em 1em;
  margin: 1.2em 0 1.6em;
}
.section-header {
  border-bottom: 2px solid #111111;
  padding-bottom: 0.4em;
  margin: 0 0 1em;
}
.section-header h1 {
  font-size: 1.6em;
  margin: 0 0 0.25em;
}
.section-brief {
  font-style: italic;
  color: #333333;
  margin: 0.3em 0 0;
}
.story {
  margin: 1.4em 0 2em;
  padding-bottom: 1.2em;
  border-bottom: 1px solid #cccccc;
}
.story h2 {
  font-size: 1.28em;
  line-height: 1.25;
  margin: 0 0 0.35em;
}
.byline {
  font-family: sans-serif;
  font-size: 0.78em;
  color: #555555;
  margin: 0 0 0.75em;
}
.takeaway {
  background: #f3f3f3;
  border-left: 3px solid #333333;
  padding: 0.55em 0.85em;
  margin: 0.75em 0 1em;
  font-size: 0.94em;
}
.takeaway strong {
  font-family: sans-serif;
  font-size: 0.78em;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  display: block;
  margin-bottom: 0.2em;
}
.article-body p {
  margin: 0 0 0.85em;
  text-align: left;
}
.article-body h3, .article-body h4 {
  font-size: 1.05em;
  margin: 1.1em 0 0.4em;
}
.article-body blockquote {
  border-left: 2px solid #777777;
  padding-left: 0.9em;
  margin: 0.9em 0;
  font-style: italic;
}
.source-link {
  font-family: sans-serif;
  font-size: 0.76em;
  color: #444444;
  word-break: break-all;
}
nav ol {
  padding-left: 1.2em;
}
nav li {
  margin: 0.45em 0;
}
`;

function renderParagraphsXhtml(paragraphs = []) {
  const allowed = new Set(['p', 'h2', 'h3', 'h4', 'blockquote', 'li']);
  return paragraphs
    .slice(0, 80)
    .map((block) => {
      const rawTag = allowed.has(block.tag) ? block.tag : 'p';
      const tag = rawTag === 'h2' ? 'h3' : rawTag === 'li' ? 'p' : rawTag;
      const prefix = rawTag === 'li' ? '• ' : '';
      return `<${tag}>${escapeXml(prefix + block.text)}</${tag}>`;
    })
    .join('\n');
}

function wrapXhtml(title, bodyHtml) {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeXml(title)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css" />
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

export async function buildEditionEpub(edition, options = {}) {
  const includeFullText = options.includeFullText !== false;
  const readableDate = formatReadableDate(edition.date);
  const paperTitle = edition.paperTitle || 'The Morning Press';
  const bookTitle = `${paperTitle} — ${readableDate}`;
  const uid = `urn:morning-press:${edition.date}:${edition.editionNumber || 1}`;

  // Fetch full reader-mode paragraphs for included stories if requested
  const allStories = edition.sections.flatMap((s) => s.stories);
  const articleMap = new Map();

  if (includeFullText && allStories.length > 0) {
    await runWithConcurrency(allStories, 4, async (story) => {
      try {
        const extracted = await extractArticle(story.url, story);
        articleMap.set(story.id, extracted);
      } catch {
        // Keep summary fallback
      }
    });
  }

  const zip = new JSZip();
  // EPUB spec requires uncompressed mimetype as the very first entry
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" />
  </rootfiles>
</container>`,
  );

  zip.file('OEBPS/styles.css', EPUB_CSS);

  const nonEmptySections = edition.sections.filter((s) => s.stories.length > 0);

  // Front Page / Cover XHTML
  const tocItemsHtml = nonEmptySections
    .map((sec) => `<li><a href="section-${escapeXml(sec.id)}.xhtml">${escapeXml(sec.name)}</a> (${sec.stories.length} stories)</li>`)
    .join('\n');

  const deepDiveHtml = edition.deepDive
    ? `<div class="takeaway">
        <strong>Today's Deep Dive · ${escapeXml(edition.deepDive.source)}</strong>
        <div>${escapeXml(edition.deepDive.title)}</div>
        <div style="margin-top:0.3em;">${escapeXml(edition.deepDive.pitch || edition.deepDive.summary)}</div>
      </div>`
    : '';

  const coverBody = `
    <div class="masthead">
      <p class="masthead-kicker">Edition No. ${escapeXml(String(edition.editionNumber || 1))}</p>
      <h1>${escapeXml(paperTitle)}</h1>
      <p class="masthead-meta">${escapeXml(readableDate)} · ${edition.storyCount} Stories · ~${edition.estimatedMinutes} min read</p>
    </div>
    <div class="lead-box">
      <p><strong>Morning Brief:</strong> ${escapeXml(edition.frontPageLead)}</p>
    </div>
    ${deepDiveHtml}
    <h2>Inside Today's Paper</h2>
    <nav>
      <ol>
        ${tocItemsHtml}
      </ol>
    </nav>
  `;
  zip.file('OEBPS/cover.xhtml', wrapXhtml(bookTitle, coverBody));

  // Section Chapters
  const chapterFiles = [];
  for (const sec of nonEmptySections) {
    const filename = `section-${sec.id}.xhtml`;
    chapterFiles.push({ id: `sec-${sec.id}`, href: filename, title: sec.name });

    const storiesHtml = sec.stories
      .map((story) => {
        const extracted = articleMap.get(story.id);
        const bodyBlocks =
          includeFullText && extracted?.paragraphs?.length > 0
            ? `<div class="article-body">${renderParagraphsXhtml(extracted.paragraphs)}</div>`
            : `<div class="article-body"><p>${escapeXml(story.summary)}</p></div>`;

        const bylineParts = [story.source, story.author, `${extracted?.readingMinutes || story.readingMinutes || 3} min read`].filter(Boolean);

        return `
          <article class="story">
            <h2>${escapeXml(story.title)}</h2>
            <p class="byline">${escapeXml(bylineParts.join(' · '))}</p>
            <div class="takeaway">
              <strong>Key Takeaway</strong>
              ${escapeXml(story.keyTakeaway || story.summary)}
            </div>
            ${includeFullText && extracted?.extracted ? `<p><em>${escapeXml(story.summary)}</em></p>` : ''}
            ${bodyBlocks}
            <p class="source-link">Original: ${escapeXml(story.url)}</p>
          </article>
        `;
      })
      .join('\n');

    const secBody = `
      <header class="section-header">
        <h1>${escapeXml(sec.name)}</h1>
        <p class="section-brief">${escapeXml(sec.sectionBrief)}</p>
      </header>
      ${storiesHtml}
    `;

    zip.file(`OEBPS/${filename}`, wrapXhtml(`${sec.name} — ${paperTitle}`, secBody));
  }

  // EPUB 3 Navigation Document
  const navList = [
    `<li><a href="cover.xhtml">Front Page</a></li>`,
    ...chapterFiles.map((ch) => `<li><a href="${escapeXml(ch.href)}">${escapeXml(ch.title)}</a></li>`),
  ].join('\n        ');

  zip.file(
    'OEBPS/nav.xhtml',
    wrapXhtml(
      'Table of Contents',
      `<h1>Contents</h1>
      <nav epub:type="toc" id="toc">
        <ol>
        ${navList}
        </ol>
      </nav>`,
    ),
  );

  // Legacy NCX TOC (ensures smooth Kindle chapter jumping)
  const navPoints = [
    { id: 'nav-cover', order: 1, title: 'Front Page', href: 'cover.xhtml' },
    ...chapterFiles.map((ch, i) => ({
      id: `nav-${i + 2}`,
      order: i + 2,
      title: ch.title,
      href: ch.href,
    })),
  ]
    .map(
      (pt) => `
    <navPoint id="${pt.id}" playOrder="${pt.order}">
      <navLabel><text>${escapeXml(pt.title)}</text></navLabel>
      <content src="${escapeXml(pt.href)}" />
    </navPoint>`,
    )
    .join('');

  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${escapeXml(uid)}" />
    <meta name="dtb:depth" content="1" />
    <meta name="dtb:totalPageCount" content="0" />
    <meta name="dtb:maxPageNumber" content="0" />
  </head>
  <docTitle><text>${escapeXml(bookTitle)}</text></docTitle>
  <navMap>${navPoints}
  </navMap>
</ncx>`,
  );

  // OPF Package Manifest + Spine
  const manifestChapters = chapterFiles
    .map((ch) => `    <item id="${escapeXml(ch.id)}" href="${escapeXml(ch.href)}" media-type="application/xhtml+xml" />`)
    .join('\n');
  const spineChapters = chapterFiles.map((ch) => `    <itemref idref="${escapeXml(ch.id)}" />`).join('\n');

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">${escapeXml(uid)}</dc:identifier>
    <dc:title>${escapeXml(bookTitle)}</dc:title>
    <dc:creator>${escapeXml(paperTitle)}</dc:creator>
    <dc:language>en</dc:language>
    <dc:date>${escapeXml(edition.date)}</dc:date>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml" />
    <item id="css" href="styles.css" media-type="text/css" />
    <item id="cover" href="cover.xhtml" media-type="application/xhtml+xml" />
${manifestChapters}
  </manifest>
  <spine toc="ncx">
    <itemref idref="cover" />
${spineChapters}
  </spine>
</package>`,
  );

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    buffer,
    filename: `Morning-Press-${edition.date}.epub`,
  };
}

function createTransport(config) {
  const kindle = config.kindle || {};
  const pass = getEffectiveSmtpPass(config);

  if (!kindle.smtpHost || !kindle.smtpUser || !pass) {
    throw new Error('SMTP settings are incomplete. Add your SMTP host, username, and app password in Settings → Kindle.');
  }

  return nodemailer.createTransport({
    host: kindle.smtpHost,
    port: Number(kindle.smtpPort) || 587,
    secure: Boolean(kindle.smtpSecure),
    auth: {
      user: kindle.smtpUser,
      pass,
    },
  });
}

export async function verifyKindleSmtp(config) {
  const transporter = createTransport(config);
  await transporter.verify();
  return { ok: true };
}

export async function sendEditionToKindle(edition, config) {
  const kindle = config.kindle || {};
  if (!kindle.email || !kindle.email.includes('@')) {
    throw new Error('No Kindle email configured. Add your @kindle.com address in Settings → Kindle.');
  }

  const transporter = createTransport(config);
  const { buffer, filename } = await buildEditionEpub(edition, {
    includeFullText: kindle.includeFullText !== false,
  });

  const fromAddress = kindle.smtpFrom || kindle.smtpUser;
  const readableDate = formatReadableDate(edition.date);

  await transporter.sendMail({
    from: fromAddress,
    to: kindle.email,
    subject: `${edition.paperTitle || 'The Morning Press'} — ${readableDate}`,
    text: `Attached is your ${readableDate} edition of ${edition.paperTitle || 'The Morning Press'} (${edition.storyCount} stories).`,
    attachments: [
      {
        filename,
        content: buffer,
        contentType: 'application/epub+zip',
      },
    ],
  });

  return {
    sentTo: kindle.email,
    filename,
    bytes: buffer.length,
    sentAt: new Date().toISOString(),
  };
}
