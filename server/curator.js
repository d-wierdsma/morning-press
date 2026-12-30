import crypto from 'node:crypto';
import Parser from 'rss-parser';
import { GoogleGenAI } from '@google/genai';
import { extractArticle, isSubscriberUrl, stripHtml, estimateReadingMinutes } from './reader.js';
import {
  countEditions,
  formatEditionDate,
  getEffectiveGeminiKey,
  loadEdition,
  saveEdition,
} from './storage.js';

const rssParser = new Parser({
  timeout: 10_000,
  headers: {
    'User-Agent': 'MorningPress/1.0 (+https://github.com/morning-press; Personal RSS Newspaper)',
    Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
  },
  customFields: {
    item: [
      ['media:content', 'mediaContent'],
      ['media:thumbnail', 'mediaThumbnail'],
      ['content:encoded', 'contentEncoded'],
    ],
  },
});

function makeStoryId(url, title) {
  return crypto
    .createHash('sha1')
    .update(`${url || ''}|${title || ''}`)
    .digest('hex')
    .slice(0, 12);
}

function normalizeUrl(rawUrl) {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl);
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (key.startsWith('utm_') || key === 'ref' || key === 'source' || key === 'fbclid' || key === 'gclid') {
        parsed.searchParams.delete(key);
      }
    }
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return String(rawUrl).trim();
  }
}

function extractImageFromItem(item) {
  if (item.enclosure?.url && /\.(jpe?g|png|webp|avif)/i.test(item.enclosure.url)) {
    return item.enclosure.url;
  }
  if (item.mediaContent?.$?.url) return item.mediaContent.$.url;
  if (Array.isArray(item.mediaContent) && item.mediaContent[0]?.$?.url) return item.mediaContent[0].$.url;
  if (item.mediaThumbnail?.$?.url) return item.mediaThumbnail.$.url;
  if (Array.isArray(item.mediaThumbnail) && item.mediaThumbnail[0]?.$?.url) return item.mediaThumbnail[0].$.url;

  const html = item.contentEncoded || item.content || '';
  const match = String(html).match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
  if (match && !/pixel|tracker|spacer|1x1/i.test(match[1])) {
    return match[1];
  }
  return null;
}

function parseKeywords(csv = '') {
  return String(csv)
    .split(/[,;\n]+/)
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length >= 2);
}

function titleTokens(title = '') {
  return new Set(
    String(title)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 3),
  );
}

function isNearDuplicateTitle(a, b) {
  const ta = titleTokens(a);
  const tb = titleTokens(b);
  if (ta.size < 3 || tb.size < 3) return false;
  let overlap = 0;
  for (const word of ta) {
    if (tb.has(word)) overlap++;
  }
  return overlap / Math.min(ta.size, tb.size) >= 0.72;
}

const CLICKBAIT_RE =
  /\b(you won'?t believe|shocking|bizarre|here'?s why|what to know|what you need to know|reasons why|you could one day|mind-blowing|breaks the internet|goes viral|jaw-dropping|will blow your mind|everything we know|ranked from worst|best of 20\d\d|top \d+\s+(things|ways|reasons|tricks|hacks|secrets|stories|moments))\b/i;

function getClickbaitPenalty(title = '') {
  return CLICKBAIT_RE.test(title) ? -48 : 0;
}

function makeFallbackSummary(text, title) {
  const clean = stripHtml(text || '');
  if (!clean || clean.toLowerCase() === String(title || '').toLowerCase()) {
    return 'Tap to open the full article in Reader View for complete details and context.';
  }
  const sentences = clean.split(/(?<=[.!?])\s+/).filter((s) => s.length > 20);
  if (sentences.length >= 2) {
    return `${sentences[0]} ${sentences[1]}`.slice(0, 320);
  }
  return clean.length > 280 ? `${clean.slice(0, 277).trim()}…` : clean;
}

function makeFallbackTakeaway(summary, source) {
  const firstSentence = String(summary || '').split(/(?<=[.!?])\s+/)[0] || '';
  if (firstSentence.length > 30 && firstSentence.length <= 165) {
    return firstSentence;
  }
  return `Reported by ${source}. Open Reader View for the complete story.`;
}

async function fetchFeedItems(feed) {
  try {
    const parsed = await rssParser.parseURL(feed.url);
    const items = (parsed.items || []).slice(0, 12).map((item) => {
      const url = normalizeUrl(item.link || item.guid || '');
      const title = stripHtml(item.title || '').trim();
      const rawContent = item.contentEncoded || item.content || item.summary || item.contentSnippet || '';
      const snippet = stripHtml(item.contentSnippet || item.summary || rawContent).slice(0, 600);
      const publishedAt = item.isoDate || item.pubDate || new Date().toISOString();
      const parsedTime = Date.parse(publishedAt);
      const stats = estimateReadingMinutes(stripHtml(rawContent) || snippet);

      return {
        id: makeStoryId(url, title),
        title,
        url,
        source: feed.name || parsed.title || 'Feed',
        author: stripHtml(item.creator || item.author || ''),
        publishedAt: Number.isNaN(parsedTime) ? new Date().toISOString() : new Date(parsedTime).toISOString(),
        publishedMs: Number.isNaN(parsedTime) ? Date.now() - 43_200_000 : parsedTime,
        snippet,
        rawContent: String(rawContent).slice(0, 12_000),
        imageUrl: extractImageFromItem(item),
        readingMinutes: Math.max(2, stats.minutes),
        priority: feed.priority || 'normal',
        cadence: feed.cadence || 'daily',
        subscriberOnly: Boolean(feed.subscriberOnly || isSubscriberUrl(url)),
        subscriberLabel: feed.subscriberOnly || isSubscriberUrl(url) ? 'The Athletic' : null,
      };
    });

    return { feed, items: items.filter((i) => i.title && i.url), error: null };
  } catch (err) {
    return { feed, items: [], error: err.message || 'Failed to fetch feed' };
  }
}

async function runGeminiEditor(sectionCandidates, config) {
  const apiKey = getEffectiveGeminiKey(config);
  if (!apiKey) {
    return { ok: false, reason: 'no_key' };
  }

  const ai = new GoogleGenAI({ apiKey });
  const model = config.geminiModel || 'gemini-helium';

  const compactInput = sectionCandidates.map((sec) => ({
    sectionId: sec.id,
    sectionName: sec.name,
    maxStories: config.maxStoriesPerSection,
    candidates: sec.candidates.map((c) => ({
      id: c.id,
      title: c.title,
      source: c.source,
      priority: c.priority || 'normal',
      publishedAt: c.publishedAt,
      snippet: c.snippet.slice(0, 320),
    })),
  }));

  const schema = {
    type: 'object',
    properties: {
      frontPageLead: {
        type: 'string',
        description: 'A crisp 2-3 sentence Editor Morning Brief tying together today’s biggest developments.',
      },
      deepDiveId: {
        type: 'string',
        description: 'The story id of the single best longread, essay, book piece, or in-depth feature of the day.',
      },
      deepDivePitch: {
        type: 'string',
        description: 'One compelling sentence explaining why this Deep Dive is worth reading today.',
      },
      sections: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            sectionId: { type: 'string' },
            sectionBrief: {
              type: 'string',
              description: 'A 1-2 sentence morning briefing summarizing the main themes in this section today.',
            },
            stories: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  summary: {
                    type: 'string',
                    description: 'Concise 2-sentence journalistic summary of the story.',
                  },
                  keyTakeaway: {
                    type: 'string',
                    description: 'One punchy, informative takeaway sentence (under 140 characters).',
                  },
                },
                required: ['id', 'summary', 'keyTakeaway'],
              },
            },
          },
          required: ['sectionId', 'sectionBrief', 'stories'],
        },
      },
    },
    required: ['frontPageLead', 'deepDiveId', 'deepDivePitch', 'sections'],
  };

  const taste = config.tasteProfile || {};
  const systemInstruction = [
    `You are the Morning Editor of "${config.paperTitle}", a personal daily newspaper read on a phone and Kindle.`,
    'Write in crisp, calm, smart journalistic prose (zero clickbait, zero doomscrolling hype).',
    config.toneNote
      ? `Editorial tone & guardrails: ${config.toneNote}`
      : 'Keep the tone grounded and avoid sensational US partisan politics.',
    config.mutedKeywords
      ? `Strictly exclude stories centered on these muted topics: ${config.mutedKeywords}`
      : '',
    'Curate purely by editorial quality, depth of analysis, relevance, and outlet priority — do NOT artificially round-robin across outlets.',
    'Reject clickbait headlines, listicles, "best of" roundups, and shallow viral blurbs in favor of substantive reporting and in-depth analysis.',
    'Strongly favor candidates marked priority: "high" (such as The Athletic for Sports, NYT Magazine / The New Yorker / The Atlantic / Guardian Long Read for Features, and flagship Canadian/World papers), pulling in normal/low-priority outlets only when they add serious reporting or a unique angle.',
    'Select the best non-duplicate stories for each section up to each section’s maxStories count.',
    config.interests
      ? `Reader personal interests to prioritize when relevant: ${config.interests}`
      : 'Balance Canadian & international news with thoughtful books, sports, tech, and science coverage.',
    taste.likedTopics?.length
      ? `Topics the reader recently upvoted (favor similar coverage): ${taste.likedTopics.slice(0, 15).join(', ')}`
      : '',
    taste.likedSources?.length
      ? `Favorite sources: ${taste.likedSources.slice(0, 8).join(', ')}`
      : '',
    taste.dislikedTopics?.length
      ? `Topics the reader recently downvoted (avoid): ${taste.dislikedTopics.slice(0, 15).join(', ')}`
      : '',
    'Only use story IDs that appear in the provided candidates. Never invent URLs or facts beyond the snippets.',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const interaction = await ai.interactions.create({
      model,
      store: false,
      system_instruction: systemInstruction,
      input: `Curate today's edition from these RSS candidates:\n${JSON.stringify(compactInput)}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
    });

    const rawText = interaction.output_text;
    if (!rawText) {
      return { ok: false, reason: 'empty_response' };
    }

    const parsed = JSON.parse(rawText);
    return { ok: true, model, data: parsed };
  } catch (err) {
    console.warn('[MorningPress] Gemini curation fallback:', err.message);
    return { ok: false, reason: err.message || 'gemini_error' };
  }
}

export async function generateDailyEdition(config, onProgress = () => {}) {
  const editionDate = formatEditionDate(new Date(), config.timezone);
  const existingToday = await loadEdition(editionDate);
  const totalEditions = await countEditions();
  const editionNumber = existingToday?.editionNumber || totalEditions + 1;

  const mutedKeywords = parseKeywords(config.mutedKeywords);
  const interestKeywords = parseKeywords(config.interests);
  const taste = config.tasteProfile || {};
  const likedTopics = (taste.likedTopics || []).map((t) => t.toLowerCase());
  const dislikedTopics = (taste.dislikedTopics || []).map((t) => t.toLowerCase());
  const likedSources = new Set(taste.likedSources || []);
  const dislikedSources = new Set(taste.dislikedSources || []);
  const hiddenStoryIds = new Set(taste.hiddenStoryIds || []);
  const enabledSections = (config.sections || []).filter((s) => s.enabled !== false);

  onProgress('Fetching headlines across your sections…');

  const feedErrors = [];
  const sectionCandidates = [];
  const globalSeenUrls = new Set();

  for (const section of enabledSections) {
    const enabledFeeds = (section.feeds || []).filter((f) => f.enabled !== false && f.url);
    const results = await Promise.all(enabledFeeds.map(fetchFeedItems));

    const combined = [];
    for (const res of results) {
      if (res.error) {
        feedErrors.push({ section: section.name, feed: res.feed.name, error: res.error });
      }
      combined.push(...res.items);
    }

    // Filter muted keywords, deduplicate, and score
    const deduped = [];
    const now = Date.now();

    for (const item of combined) {
      if (globalSeenUrls.has(item.url)) continue;
      if (hiddenStoryIds.has(item.id)) continue;

      const haystack = `${item.title} ${item.snippet}`.toLowerCase();
      if (mutedKeywords.some((kw) => haystack.includes(kw))) continue;
      if (deduped.some((existing) => isNearDuplicateTitle(existing.title, item.title))) continue;

      globalSeenUrls.add(item.url);

      const ageHours = Math.max(0, (now - item.publishedMs) / 3_600_000);
      const decayPerHour = item.cadence === 'weekly' ? 0.18 : 0.48;
      const recencyScore = Math.max(0, 72 - ageHours * decayPerHour);
      const priorityBoost =
        item.priority === 'high' ? 46 : item.priority === 'low' ? -30 : 6;
      const rawInterestBoost = interestKeywords.reduce((acc, kw) => (haystack.includes(kw) ? acc + 28 : acc), 0);
      const interestBoost = Math.min(56, rawInterestBoost);
      const likedTopicBoost = likedTopics.reduce((acc, kw) => (haystack.includes(kw) ? acc + 18 : acc), 0);
      const dislikedTopicPenalty = dislikedTopics.reduce((acc, kw) => (haystack.includes(kw) ? acc - 26 : acc), 0);
      const sourceBoost = (likedSources.has(item.source) ? 18 : 0) - (dislikedSources.has(item.source) ? 22 : 0);
      const subscriberBoost = item.subscriberOnly ? 14 : 0;
      const clickbaitPenalty = getClickbaitPenalty(item.title);
      const contentBoost = Math.min(14, Math.floor(item.snippet.length / 50));

      deduped.push({
        ...item,
        sectionId: section.id,
        sectionName: section.name,
        score:
          recencyScore +
          priorityBoost +
          interestBoost +
          likedTopicBoost +
          dislikedTopicPenalty +
          sourceBoost +
          subscriberBoost +
          clickbaitPenalty +
          contentBoost,
      });
    }

    // Pure weighted curation: rank strictly by editorial priority, recency, and personal taste (no forced round-robin)
    deduped.sort((a, b) => b.score - a.score);
    const targetPoolSize = Math.max(12, config.maxStoriesPerSection * 2);
    const curatedPool = deduped.slice(0, targetPoolSize);

    sectionCandidates.push({
      id: section.id,
      name: section.name,
      shortName: section.shortName || section.name,
      description: section.description || '',
      candidates: curatedPool,
    });
  }

  // Optional Gemini Editorial Pass
  let aiResult = { ok: false, reason: 'no_key' };
  const hasAnyCandidates = sectionCandidates.some((s) => s.candidates.length > 0);
  if (hasAnyCandidates && getEffectiveGeminiKey(config)) {
    onProgress(`Curating morning brief with ${config.geminiModel || 'gemini-helium'}…`);
    aiResult = await runGeminiEditor(sectionCandidates, config);
  }

  onProgress('Typesetting edition and preparing Reader View…');

  const aiSectionMap = new Map();
  if (aiResult.ok && Array.isArray(aiResult.data?.sections)) {
    for (const sec of aiResult.data.sections) {
      aiSectionMap.set(sec.sectionId, sec);
    }
  }

  const finalSections = [];
  const allFinalStories = [];

  for (const sec of sectionCandidates) {
    const candidateById = new Map(sec.candidates.map((c) => [c.id, c]));
    const aiSec = aiSectionMap.get(sec.id);

    let chosenStories = [];
    if (aiSec && Array.isArray(aiSec.stories) && aiSec.stories.length > 0) {
      const usedIds = new Set();
      for (const aiStory of aiSec.stories) {
        const base = candidateById.get(aiStory.id);
        if (!base || usedIds.has(base.id)) continue;
        usedIds.add(base.id);
        chosenStories.push({
          id: base.id,
          sectionId: sec.id,
          sectionName: sec.name,
          title: base.title,
          url: base.url,
          source: base.source,
          author: base.author,
          publishedAt: base.publishedAt,
          imageUrl: base.imageUrl,
          summary: aiStory.summary || makeFallbackSummary(base.snippet, base.title),
          keyTakeaway: aiStory.keyTakeaway || makeFallbackTakeaway(aiStory.summary || base.snippet, base.source),
          snippet: base.snippet,
          rawContent: base.rawContent,
          readingMinutes: base.readingMinutes,
          subscriberOnly: Boolean(base.subscriberOnly),
          subscriberLabel: base.subscriberLabel || null,
        });
        if (chosenStories.length >= config.maxStoriesPerSection) break;
      }
    }

    // Backfill from top ranked RSS candidates if needed
    if (chosenStories.length < Math.min(config.maxStoriesPerSection, sec.candidates.length)) {
      const usedIds = new Set(chosenStories.map((s) => s.id));
      for (const base of sec.candidates) {
        if (usedIds.has(base.id)) continue;
        const summary = makeFallbackSummary(base.snippet, base.title);
        chosenStories.push({
          id: base.id,
          sectionId: sec.id,
          sectionName: sec.name,
          title: base.title,
          url: base.url,
          source: base.source,
          author: base.author,
          publishedAt: base.publishedAt,
          imageUrl: base.imageUrl,
          summary,
          keyTakeaway: makeFallbackTakeaway(summary, base.source),
          snippet: base.snippet,
          rawContent: base.rawContent,
          readingMinutes: base.readingMinutes,
          subscriberOnly: Boolean(base.subscriberOnly),
          subscriberLabel: base.subscriberLabel || null,
        });
        usedIds.add(base.id);
        if (chosenStories.length >= config.maxStoriesPerSection) break;
      }
    }

    const sourcesList = [...new Set(chosenStories.map((s) => s.source))].slice(0, 3).join(', ');
    const fallbackBrief =
      chosenStories.length > 0
        ? `${chosenStories.length} curated stories from ${sourcesList} covering today's top developments in ${sec.name.toLowerCase()}.`
        : `No fresh stories were available from your ${sec.name} feeds right now.`;

    finalSections.push({
      id: sec.id,
      name: sec.name,
      shortName: sec.shortName,
      description: sec.description,
      sectionBrief: aiSec?.sectionBrief || fallbackBrief,
      stories: chosenStories,
    });

    allFinalStories.push(...chosenStories);
  }

  // Pick Deep Dive feature story
  let deepDive = null;
  if (aiResult.ok && aiResult.data?.deepDiveId) {
    const match = allFinalStories.find((s) => s.id === aiResult.data.deepDiveId);
    if (match) {
      deepDive = {
        ...match,
        pitch: aiResult.data.deepDivePitch || 'Selected as today’s standout longform read.',
      };
    }
  }
  if (!deepDive && allFinalStories.length > 0) {
    const preferred =
      finalSections.find((s) => s.id === 'science')?.stories[0] ||
      finalSections.find((s) => s.id === 'books')?.stories[0] ||
      allFinalStories[0];
    deepDive = {
      ...preferred,
      pitch: `A standout feature from ${preferred.source} worth slowing down for today.`,
    };
  }

  // Pre-extract Reader View for Deep Dive and Front-Page lead so they open instantaneously
  const preloadTargets = [deepDive, finalSections[0]?.stories[0]].filter(Boolean);
  await Promise.allSettled(
    preloadTargets.map(async (story) => {
      const article = await extractArticle(story.url, story);
      if (article?.readingMinutes) {
        story.readingMinutes = article.readingMinutes;
        const inSec = allFinalStories.find((s) => s.id === story.id);
        if (inSec) inSec.readingMinutes = article.readingMinutes;
      }
    }),
  );

  // Clean rawContent out of the saved edition JSON to keep edition snapshots snappy (Reader cache holds full HTML)
  for (const sec of finalSections) {
    for (const story of sec.stories) {
      delete story.rawContent;
    }
  }
  if (deepDive) {
    delete deepDive.rawContent;
  }

  const topHeadlines = finalSections
    .slice(0, 3)
    .map((s) => s.stories[0]?.title)
    .filter(Boolean);

  const fallbackLead =
    topHeadlines.length > 0
      ? `Today's edition brings together ${allFinalStories.length} stories across ${finalSections.length} sections, led by "${topHeadlines[0]}". Tap any story for the clean Reader View or export the complete paper to your Kindle.`
      : 'Your daily edition is ready. Configure your favorite feeds in Settings to tailor your morning paper.';

  const estimatedMinutes = Math.max(
    4,
    Math.round(allFinalStories.reduce((sum, s) => sum + Math.min(s.readingMinutes || 3, 6), 0) * 0.45),
  );

  const edition = {
    date: editionDate,
    editionNumber,
    paperTitle: config.paperTitle,
    subtitle: config.subtitle,
    generatedAt: new Date().toISOString(),
    curatedBy: aiResult.ok ? `gemini:${aiResult.model}` : 'rss',
    aiFallbackReason: aiResult.ok ? null : aiResult.reason,
    frontPageLead: (aiResult.ok && aiResult.data?.frontPageLead) || fallbackLead,
    deepDive,
    sections: finalSections,
    storyCount: allFinalStories.length,
    estimatedMinutes,
    feedErrors,
    kindleSentAt: existingToday?.kindleSentAt || null,
  };

  await saveEdition(edition);
  return edition;
}
