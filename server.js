import 'dotenv/config';
import express from 'express';
import cron from 'node-cron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateDailyEdition } from './server/curator.js';
import { buildEditionEpub, sendEditionToKindle, verifyKindleSmtp } from './server/kindle.js';
import { extractArticle } from './server/reader.js';
import {
  countEditions,
  ensureDataDirs,
  getEffectiveGeminiKey,
  listEditions,
  loadConfig,
  loadEdition,
  loadLatestEdition,
  loadSavedStories,
  recordStoryFeedback,
  removeStoryBookmark,
  resetEditorialDefaults,
  sanitizeConfigForClient,
  saveConfig,
  saveEdition,
  saveStoryBookmark,
} from './server/storage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT || 3000);

const app = express();
app.use(express.json({ limit: '2mb' }));

let activeCronTask = null;
let generationState = {
  inProgress: false,
  stage: '',
  startedAt: null,
  lastError: null,
};
let activeGenerationPromise = null;

async function triggerGeneration({ autoSendKindle = false } = {}) {
  if (activeGenerationPromise) {
    return activeGenerationPromise;
  }

  generationState = {
    inProgress: true,
    stage: 'Starting daily press run…',
    startedAt: new Date().toISOString(),
    lastError: null,
  };

  activeGenerationPromise = (async () => {
    try {
      const config = await loadConfig();
      const edition = await generateDailyEdition(config, (stage) => {
        generationState.stage = stage;
      });

      if (autoSendKindle && config.kindle?.autoSend && config.kindle?.email) {
        try {
          generationState.stage = 'Delivering EPUB to Kindle…';
          const result = await sendEditionToKindle(edition, config);
          edition.kindleSentAt = result.sentAt;
          await saveEdition(edition);
        } catch (err) {
          console.error('[MorningPress] Scheduled Kindle delivery failed:', err.message);
        }
      }

      return edition;
    } catch (err) {
      generationState.lastError = err.message;
      throw err;
    } finally {
      generationState.inProgress = false;
      generationState.stage = '';
      activeGenerationPromise = null;
    }
  })();

  return activeGenerationPromise;
}

async function setupScheduler() {
  if (activeCronTask) {
    activeCronTask.stop();
    activeCronTask = null;
  }

  const config = await loadConfig();
  if (!config.scheduleEnabled) {
    console.log('[MorningPress] Automatic daily schedule is paused.');
    return;
  }

  if (!cron.validate(config.scheduleCron)) {
    console.warn(`[MorningPress] Invalid cron expression "${config.scheduleCron}", falling back to "30 6 * * *"`);
    config.scheduleCron = '30 6 * * *';
  }

  activeCronTask = cron.schedule(
    config.scheduleCron,
    () => {
      console.log('[MorningPress] Running scheduled daily edition press run…');
      triggerGeneration({ autoSendKindle: true }).catch((err) => {
        console.error('[MorningPress] Scheduled generation failed:', err);
      });
    },
    { timezone: config.timezone || 'America/New_York' },
  );

  console.log(`[MorningPress] Daily scheduler active: "${config.scheduleCron}" (${config.timezone})`);
}

// Health check
app.get('/api/health', async (_req, res) => {
  try {
    const config = await loadConfig();
    const editions = await countEditions();
    res.json({
      status: 'ok',
      version: '1.0.0',
      editions,
      schedulerActive: Boolean(activeCronTask),
      aiConfigured: Boolean(getEffectiveGeminiKey(config)),
      generating: generationState.inProgress,
    });
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});

// Status of active press run
app.get('/api/editions/status', (_req, res) => {
  res.json(generationState);
});

// List archive editions
app.get('/api/editions', async (_req, res) => {
  try {
    const editions = await listEditions();
    res.json({ editions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Latest edition
app.get('/api/editions/latest', async (_req, res) => {
  try {
    const edition = await loadLatestEdition();
    if (!edition) {
      return res.json({ edition: null, generating: generationState.inProgress, stage: generationState.stage });
    }
    res.json({ edition, generating: generationState.inProgress, stage: generationState.stage });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Specific edition by date
app.get('/api/editions/:date', async (req, res) => {
  try {
    const edition = await loadEdition(req.params.date);
    if (!edition) {
      return res.status(404).json({ error: `Edition for ${req.params.date} not found.` });
    }
    res.json({ edition });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Trigger fresh daily edition
app.post('/api/editions/generate', async (_req, res) => {
  try {
    const edition = await triggerGeneration({ autoSendKindle: false });
    res.json({ edition });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to generate daily edition.' });
  }
});

// Full-text Reader View extractor
app.get('/api/reader', async (req, res) => {
  try {
    const { url, title, source, author, summary } = req.query;
    if (!url || !/^https?:\/\//i.test(String(url))) {
      return res.status(400).json({ error: 'A valid http(s) URL is required.' });
    }

    const article = await extractArticle(String(url), {
      title: String(title || ''),
      source: String(source || ''),
      author: String(author || ''),
      summary: String(summary || ''),
    });
    res.json({ article });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Unable to extract article.' });
  }
});

// Download edition as Kindle-ready EPUB
app.get('/api/editions/:date/epub', async (req, res) => {
  try {
    const edition = await loadEdition(req.params.date);
    if (!edition) {
      return res.status(404).json({ error: 'Edition not found.' });
    }
    const config = await loadConfig();
    const { buffer, filename } = await buildEditionEpub(edition, {
      includeFullText: config.kindle?.includeFullText !== false,
    });

    res.setHeader('Content-Type', 'application/epub+zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to build EPUB.' });
  }
});

// Email edition EPUB directly to Kindle
app.post('/api/editions/:date/kindle', async (req, res) => {
  try {
    const edition = await loadEdition(req.params.date);
    if (!edition) {
      return res.status(404).json({ error: 'Edition not found.' });
    }
    const config = await loadConfig();
    const result = await sendEditionToKindle(edition, config);
    edition.kindleSentAt = result.sentAt;
    await saveEdition(edition);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to send to Kindle.' });
  }
});

// Test Kindle SMTP credentials
app.post('/api/kindle/test', async (_req, res) => {
  try {
    const config = await loadConfig();
    await verifyKindleSmtp(config);
    res.json({ ok: true, message: 'SMTP connection verified successfully.' });
  } catch (err) {
    res.status(400).json({ error: err.message || 'SMTP verification failed.' });
  }
});

// Saved / bookmarked stories
app.get('/api/saved', async (_req, res) => {
  try {
    const saved = await loadSavedStories();
    res.json({ saved });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/saved', async (req, res) => {
  try {
    const story = req.body?.story;
    if (!story?.id || !story?.title) {
      return res.status(400).json({ error: 'Valid story object required.' });
    }
    const saved = await saveStoryBookmark(story);
    res.json({ saved });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/saved/:id', async (req, res) => {
  try {
    const saved = await removeStoryBookmark(req.params.id);
    res.json({ saved });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Record personal taste feedback (More like this / Less like this)
app.post('/api/feedback', async (req, res) => {
  try {
    const { story, sentiment, muteKeyword, editionDate } = req.body || {};
    if (!story?.id || !['like', 'dislike'].includes(sentiment)) {
      return res.status(400).json({ error: 'Valid story and sentiment ("like" or "dislike") are required.' });
    }
    const updatedConfig = await recordStoryFeedback({ story, sentiment, muteKeyword });

    // If disliked, also remove from the displayed edition so it stays hidden
    let updatedEdition = null;
    if (sentiment === 'dislike' && editionDate) {
      const ed = await loadEdition(editionDate);
      if (ed) {
        ed.sections = ed.sections.map((sec) => ({
          ...sec,
          stories: sec.stories.filter((s) => s.id !== story.id),
        }));
        ed.storyCount = ed.sections.reduce((sum, sec) => sum + sec.stories.length, 0);
        if (ed.deepDive?.id === story.id) {
          ed.deepDive = null;
        }
        updatedEdition = await saveEdition(ed);
      }
    }

    res.json({
      config: sanitizeConfigForClient(updatedConfig),
      edition: updatedEdition,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Settings & feeds configuration
app.get('/api/config', async (_req, res) => {
  try {
    const config = await loadConfig();
    res.json({ config: sanitizeConfigForClient(config) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/config', async (req, res) => {
  try {
    const updated = await saveConfig(req.body || {});
    await setupScheduler();
    res.json({ config: sanitizeConfigForClient(updated) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/config/reset-editorial', async (_req, res) => {
  try {
    const updated = await resetEditorialDefaults();
    res.json({ config: sanitizeConfigForClient(updated) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Serve built frontend bundle
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

async function start() {
  await ensureDataDirs();
  await loadConfig();
  await setupScheduler();

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[MorningPress] Listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = (signal) => {
    console.log(`[MorningPress] Received ${signal}, shutting down gracefully…`);
    if (activeCronTask) activeCronTask.stop();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  console.error('[MorningPress] Fatal startup error:', err);
  process.exit(1);
});
