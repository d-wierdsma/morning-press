import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createDefaultConfig } from './defaults.js';

const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
const EDITIONS_DIR = path.join(DATA_DIR, 'editions');
const READER_CACHE_DIR = path.join(DATA_DIR, 'reader-cache');
const CONFIG_PATH = path.join(DATA_DIR, 'config.json');
const SAVED_PATH = path.join(DATA_DIR, 'saved.json');

export async function ensureDataDirs() {
  await fs.mkdir(EDITIONS_DIR, { recursive: true });
  await fs.mkdir(READER_CACHE_DIR, { recursive: true });
}

async function readJson(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
}

async function writeJson(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tempPath, filePath);
}

function normalizeTasteProfile(raw = {}, fallback = {}) {
  return {
    likedTopics: Array.isArray(raw.likedTopics) ? raw.likedTopics : fallback.likedTopics || [],
    dislikedTopics: Array.isArray(raw.dislikedTopics) ? raw.dislikedTopics : fallback.dislikedTopics || [],
    likedSources: Array.isArray(raw.likedSources) ? raw.likedSources : fallback.likedSources || [],
    dislikedSources: Array.isArray(raw.dislikedSources) ? raw.dislikedSources : fallback.dislikedSources || [],
    hiddenStoryIds: Array.isArray(raw.hiddenStoryIds) ? raw.hiddenStoryIds.slice(0, 200) : fallback.hiddenStoryIds || [],
  };
}

export async function loadConfig() {
  await ensureDataDirs();
  const defaults = createDefaultConfig();
  const stored = await readJson(CONFIG_PATH, null);
  if (!stored) {
    await writeJson(CONFIG_PATH, defaults);
    return defaults;
  }

  return {
    ...defaults,
    ...stored,
    tasteProfile: normalizeTasteProfile(stored.tasteProfile, defaults.tasteProfile),
    kindle: {
      ...defaults.kindle,
      ...(stored.kindle || {}),
    },
    sections: Array.isArray(stored.sections) && stored.sections.length > 0 ? stored.sections : defaults.sections,
  };
}

export async function saveConfig(nextConfig) {
  const existing = await loadConfig();

  const merged = {
    ...existing,
    paperTitle: String(nextConfig.paperTitle ?? existing.paperTitle).trim() || 'The Morning Press',
    subtitle: String(nextConfig.subtitle ?? existing.subtitle).trim() || 'Your Daily Curated Edition',
    interests: String(nextConfig.interests ?? existing.interests),
    mutedKeywords: String(nextConfig.mutedKeywords ?? existing.mutedKeywords),
    toneNote: String(nextConfig.toneNote ?? existing.toneNote),
    tasteProfile: normalizeTasteProfile(nextConfig.tasteProfile ?? existing.tasteProfile, existing.tasteProfile),
    maxStoriesPerSection: Math.min(10, Math.max(2, Number(nextConfig.maxStoriesPerSection ?? existing.maxStoriesPerSection) || 5)),
    scheduleEnabled: Boolean(nextConfig.scheduleEnabled ?? existing.scheduleEnabled),
    scheduleCron: String(nextConfig.scheduleCron ?? existing.scheduleCron).trim() || '30 6 * * *',
    timezone: String(nextConfig.timezone ?? existing.timezone).trim() || 'America/Toronto',
    geminiModel: String(nextConfig.geminiModel ?? existing.geminiModel).trim() || 'gemini-helium',
    geminiApiKey:
      nextConfig.geminiApiKey === undefined
        ? existing.geminiApiKey
        : nextConfig.geminiApiKey === '__CLEAR__'
          ? ''
          : String(nextConfig.geminiApiKey).trim() || existing.geminiApiKey,
    kindle: {
      ...existing.kindle,
      ...(nextConfig.kindle || {}),
      smtpPort: Number(nextConfig.kindle?.smtpPort ?? existing.kindle.smtpPort) || 587,
      smtpPass:
        nextConfig.kindle?.smtpPass === undefined
          ? existing.kindle.smtpPass
          : nextConfig.kindle.smtpPass === '__CLEAR__'
            ? ''
            : String(nextConfig.kindle.smtpPass).trim() || existing.kindle.smtpPass,
    },
    sections: Array.isArray(nextConfig.sections) && nextConfig.sections.length > 0 ? nextConfig.sections : existing.sections,
  };

  await writeJson(CONFIG_PATH, merged);
  return merged;
}

export async function resetEditorialDefaults() {
  const existing = await loadConfig();
  const defaults = createDefaultConfig();
  const merged = {
    ...existing,
    subtitle: defaults.subtitle,
    interests: defaults.interests,
    mutedKeywords: defaults.mutedKeywords,
    toneNote: defaults.toneNote,
    sections: defaults.sections,
  };
  await writeJson(CONFIG_PATH, merged);
  return merged;
}

const STOP_WORDS = new Set([
  'about', 'after', 'again', 'against', 'could', 'first', 'found', 'great', 'heres',
  'might', 'never', 'other', 'over', 'really', 'should', 'since', 'still', 'story',
  'their', 'there', 'these', 'thing', 'things', 'think', 'those', 'three', 'today',
  'under', 'watch', 'where', 'which', 'while', 'would', 'years', 'being', 'every',
  'makes', 'going', 'after', 'before', 'between', 'report', 'update', 'latest', 'says',
]);

function extractTopicTerms(title = '') {
  const words = String(title)
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));

  return [...new Set(words)].slice(0, 3);
}

export async function recordStoryFeedback({ story, sentiment, muteKeyword }) {
  const config = await loadConfig();
  const profile = normalizeTasteProfile(config.tasteProfile);
  const terms = extractTopicTerms(story?.title || '');

  if (sentiment === 'like') {
    for (const term of terms) {
      if (!profile.likedTopics.includes(term)) profile.likedTopics.unshift(term);
      profile.dislikedTopics = profile.dislikedTopics.filter((t) => t !== term);
    }
    if (story?.source && !profile.likedSources.includes(story.source)) {
      profile.likedSources.unshift(story.source);
    }
    profile.dislikedSources = profile.dislikedSources.filter((s) => s !== story?.source);
  } else if (sentiment === 'dislike') {
    if (story?.id && !profile.hiddenStoryIds.includes(story.id)) {
      profile.hiddenStoryIds.unshift(story.id);
    }
    for (const term of terms.slice(0, 2)) {
      if (!profile.dislikedTopics.includes(term)) profile.dislikedTopics.unshift(term);
      profile.likedTopics = profile.likedTopics.filter((t) => t !== term);
    }
    if (muteKeyword && muteKeyword.trim()) {
      const kw = muteKeyword.trim().toLowerCase();
      const existingList = String(config.mutedKeywords || '')
        .split(/[,;\n]+/)
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);
      if (!existingList.includes(kw)) {
        config.mutedKeywords = [...existingList, kw].join(', ');
      }
    }
  }

  profile.likedTopics = profile.likedTopics.slice(0, 40);
  profile.dislikedTopics = profile.dislikedTopics.slice(0, 40);
  profile.likedSources = profile.likedSources.slice(0, 20);
  profile.dislikedSources = profile.dislikedSources.slice(0, 20);
  profile.hiddenStoryIds = profile.hiddenStoryIds.slice(0, 200);

  return saveConfig({
    ...config,
    tasteProfile: profile,
  });
}

export function getEffectiveGeminiKey(config) {
  return (config.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
}

export function getEffectiveSmtpPass(config) {
  return (config.kindle?.smtpPass || process.env.SMTP_PASS || '').trim();
}

export function sanitizeConfigForClient(config) {
  const effectiveGeminiKey = getEffectiveGeminiKey(config);
  const effectiveSmtpPass = getEffectiveSmtpPass(config);

  return {
    ...config,
    geminiApiKey: '',
    hasGeminiKey: Boolean(effectiveGeminiKey),
    geminiKeySource: config.geminiApiKey ? 'settings' : process.env.GEMINI_API_KEY ? 'env' : 'none',
    kindle: {
      ...config.kindle,
      smtpPass: '',
      hasSmtpPass: Boolean(effectiveSmtpPass),
      smtpPassSource: config.kindle?.smtpPass ? 'settings' : process.env.SMTP_PASS ? 'env' : 'none',
    },
  };
}

export function formatEditionDate(date = new Date(), timeZone = 'America/Toronto') {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // Fall back to UTC ISO date
  }
  return date.toISOString().slice(0, 10);
}

export async function saveEdition(edition) {
  await ensureDataDirs();
  const safeDate = String(edition.date).replace(/[^0-9-]/g, '');
  const filePath = path.join(EDITIONS_DIR, `${safeDate}.json`);
  await writeJson(filePath, edition);
  return edition;
}

export async function loadEdition(date) {
  const safeDate = String(date).replace(/[^0-9-]/g, '');
  const filePath = path.join(EDITIONS_DIR, `${safeDate}.json`);
  return readJson(filePath, null);
}

export async function listEditions() {
  await ensureDataDirs();
  const files = await fs.readdir(EDITIONS_DIR);
  const jsonFiles = files
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort()
    .reverse();

  const summaries = [];
  for (const file of jsonFiles.slice(0, 60)) {
    const edition = await readJson(path.join(EDITIONS_DIR, file), null);
    if (!edition) continue;
    summaries.push({
      date: edition.date,
      editionNumber: edition.editionNumber,
      generatedAt: edition.generatedAt,
      curatedBy: edition.curatedBy,
      storyCount: edition.storyCount,
      estimatedMinutes: edition.estimatedMinutes,
      frontPageLead: edition.frontPageLead,
      kindleSentAt: edition.kindleSentAt || null,
    });
  }
  return summaries;
}

export async function loadLatestEdition() {
  const list = await listEditions();
  if (list.length === 0) return null;
  return loadEdition(list[0].date);
}

export async function countEditions() {
  await ensureDataDirs();
  const files = await fs.readdir(EDITIONS_DIR);
  return files.filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).length;
}

export async function loadSavedStories() {
  await ensureDataDirs();
  const data = await readJson(SAVED_PATH, []);
  return Array.isArray(data) ? data : [];
}

export async function saveStoryBookmark(story) {
  const saved = await loadSavedStories();
  const existingIdx = saved.findIndex((s) => s.id === story.id || s.url === story.url);
  const record = {
    ...story,
    savedAt: new Date().toISOString(),
  };
  if (existingIdx >= 0) {
    saved[existingIdx] = record;
  } else {
    saved.unshift(record);
  }
  await writeJson(SAVED_PATH, saved);
  return saved;
}

export async function removeStoryBookmark(storyId) {
  const saved = await loadSavedStories();
  const next = saved.filter((s) => s.id !== storyId);
  await writeJson(SAVED_PATH, next);
  return next;
}

function urlCacheKey(url) {
  return crypto.createHash('sha256').update(url).digest('hex').slice(0, 24);
}

export async function loadCachedArticle(url) {
  const filePath = path.join(READER_CACHE_DIR, `${urlCacheKey(url)}.json`);
  return readJson(filePath, null);
}

export async function saveCachedArticle(url, article) {
  const filePath = path.join(READER_CACHE_DIR, `${urlCacheKey(url)}.json`);
  await writeJson(filePath, article);
  return article;
}
