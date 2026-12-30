import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';
import { loadCachedArticle, saveCachedArticle } from './storage.js';

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export function stripHtml(html = '') {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function estimateReadingMinutes(text = '') {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return {
    wordCount: words,
    minutes: Math.max(1, Math.round(words / 225)),
  };
}

function sanitizeArticleHtml(rawHtml, baseUrl) {
  const { document } = parseHTML(`<!doctype html><html><body>${rawHtml || ''}</body></html>`);

  const forbidden = document.querySelectorAll(
    'script, style, iframe, form, input, button, nav, aside, noscript, svg, canvas, video, audio, object, embed',
  );
  for (const el of forbidden) {
    el.remove();
  }

  for (const link of document.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href');
    try {
      const resolved = new URL(href, baseUrl).toString();
      if (/^https?:\/\//i.test(resolved)) {
        link.setAttribute('href', resolved);
        link.setAttribute('target', '_blank');
        link.setAttribute('rel', 'noopener noreferrer');
      } else {
        link.removeAttribute('href');
      }
    } catch {
      link.removeAttribute('href');
    }
  }

  for (const img of document.querySelectorAll('img')) {
    const src = img.getAttribute('src') || img.getAttribute('data-src');
    if (!src) {
      img.remove();
      continue;
    }
    try {
      const resolved = new URL(src, baseUrl).toString();
      if (/^https?:\/\//i.test(resolved)) {
        img.setAttribute('src', resolved);
        img.setAttribute('loading', 'lazy');
      } else {
        img.remove();
      }
    } catch {
      img.remove();
    }
  }

  // Strip inline event handlers and noisy style/class attributes
  for (const el of document.querySelectorAll('*')) {
    for (const attr of Array.from(el.attributes || [])) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'style' || name === 'class' || name === 'id' || name === 'width' || name === 'height') {
        el.removeAttribute(attr.name);
      }
    }
  }

  const paragraphs = [];
  for (const node of document.body.querySelectorAll('p, h2, h3, h4, blockquote, li')) {
    const text = node.textContent?.replace(/\s+/g, ' ').trim();
    if (text && text.length > 20) {
      paragraphs.push({
        tag: node.tagName.toLowerCase(),
        text,
      });
    }
  }

  return {
    html: document.body.innerHTML.trim(),
    paragraphs,
  };
}

export function getMeteredPublisherLabel(url = '') {
  const u = String(url);
  if (/(?:^|\.)theathletic\.com|nytimes\.com\/athletic/i.test(u)) return 'The Athletic';
  if (/(?:^|\.)nytimes\.com/i.test(u)) return 'The New York Times';
  if (/(?:^|\.)newyorker\.com/i.test(u)) return 'The New Yorker';
  if (/(?:^|\.)theatlantic\.com/i.test(u)) return 'The Atlantic';
  if (/(?:^|\.)economist\.com/i.test(u)) return 'The Economist';
  return null;
}

export function isSubscriberUrl(url = '') {
  return /(?:^|\.)theathletic\.com|nytimes\.com\/athletic/i.test(String(url));
}

export async function extractArticle(url, fallback = {}) {
  if (!url) {
    return buildFallbackArticle(url, fallback, 'No article URL provided');
  }

  // Respect subscriber-only domains (e.g. The Athletic) rather than attempting to scrape behind login walls
  if (isSubscriberUrl(url)) {
    return {
      ...buildFallbackArticle(url, fallback, 'Subscriber article'),
      subscriberOnly: true,
      subscriberLabel: 'The Athletic',
    };
  }

  const cached = await loadCachedArticle(url);
  if (cached && cached.extracted) {
    return cached;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timer);

    if (!response.ok) {
      return buildFallbackArticle(url, fallback, `Publisher returned HTTP ${response.status}`);
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('html') && !contentType.includes('xml')) {
      return buildFallbackArticle(url, fallback, 'Non-HTML content');
    }

    const html = await response.text();
    const { document } = parseHTML(html);

    // Ensure documentURI/baseURI works smoothly for Readability
    try {
      Object.defineProperty(document, 'documentURI', { value: response.url || url });
    } catch {
      // linkedom may disallow redefine
    }

    const reader = new Readability(document, { charThreshold: 220 });
    const parsed = reader.parse();

    if (!parsed || !parsed.textContent || parsed.textContent.trim().length < 240) {
      return buildFallbackArticle(url, fallback, 'Publisher limited full-text extraction');
    }

    const cleaned = sanitizeArticleHtml(parsed.content, response.url || url);
    const plainText = parsed.textContent.replace(/\s+/g, ' ').trim();
    const stats = estimateReadingMinutes(plainText);

    const article = {
      url,
      title: parsed.title || fallback.title || '',
      byline: parsed.byline || fallback.author || '',
      siteName: parsed.siteName || fallback.source || '',
      excerpt: parsed.excerpt || fallback.snippet || '',
      html: cleaned.html,
      paragraphs: cleaned.paragraphs,
      textContent: plainText,
      wordCount: stats.wordCount,
      readingMinutes: stats.minutes,
      extracted: true,
      fetchedAt: new Date().toISOString(),
    };

    await saveCachedArticle(url, article);
    return article;
  } catch (err) {
    return buildFallbackArticle(url, fallback, err.name === 'AbortError' ? 'Timed out fetching article' : err.message);
  }
}

function buildFallbackArticle(url, fallback, reason) {
  const meteredLabel = getMeteredPublisherLabel(url);
  const snippetText = stripHtml(fallback.rawContent || fallback.snippet || fallback.summary || '');
  const stats = estimateReadingMinutes(snippetText);
  const paragraphs = snippetText
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .reduce((acc, sentence) => {
      if (acc.length === 0 || acc[acc.length - 1].length > 320) {
        acc.push(sentence);
      } else {
        acc[acc.length - 1] += ` ${sentence}`;
      }
      return acc;
    }, [])
    .filter(Boolean);

  return {
    url,
    title: fallback.title || '',
    byline: fallback.author || '',
    siteName: fallback.source || '',
    excerpt: snippetText.slice(0, 280),
    html: paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n'),
    paragraphs: paragraphs.map((text) => ({ tag: 'p', text })),
    textContent: snippetText,
    wordCount: stats.wordCount,
    readingMinutes: stats.minutes,
    extracted: false,
    subscriberOnly: Boolean(meteredLabel),
    subscriberLabel: meteredLabel,
    fallbackReason: reason,
    fetchedAt: new Date().toISOString(),
  };
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
