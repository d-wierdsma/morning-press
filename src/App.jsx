import { useEffect, useMemo, useState } from 'react';
import {
  Toast,
  ToastDescription,
  ToastRegion,
  ToastTitle,
  toast,
} from '@ui-sdk/react/toast';
import {
  Bookmark,
  BookOpen,
  Calendar,
  Clock,
  Loader2,
  Moon,
  Newspaper,
  RefreshCw,
  Settings,
  Sparkles,
  Sun,
  Tablet,
} from 'lucide-react';
import { KindleDialog } from './components/KindleDialog.jsx';
import { ReaderDialog } from './components/ReaderDialog.jsx';
import { SettingsDialog } from './components/SettingsDialog.jsx';
import { StoryCard } from './components/StoryCard.jsx';
import { api, formatPaperDate } from './lib/api.js';

export default function App() {
  const [edition, setEdition] = useState(null);
  const [archive, setArchive] = useState([]);
  const [savedStories, setSavedStories] = useState([]);
  const [config, setConfig] = useState(null);

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [genStage, setGenStage] = useState('');

  const [activeSection, setActiveSection] = useState('all');
  const [likedIds, setLikedIds] = useState(() => new Set());
  const [readerStory, setReaderStory] = useState(null);
  const [kindleOpen, setKindleOpen] = useState(false);
  const [settingsState, setSettingsState] = useState({ open: false, tab: 'paper' });

  const [darkMode, setDarkMode] = useState(() => {
    const stored = localStorage.getItem('mp-theme');
    if (stored) return stored === 'dark';
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches || false;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('mp-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  async function bootstrap() {
    setLoading(true);
    try {
      const [latestRes, archiveRes, savedRes, configRes] = await Promise.all([
        api.getLatestEdition(),
        api.getEditions(),
        api.getSaved(),
        api.getConfig(),
      ]);

      setArchive(archiveRes.editions || []);
      setSavedStories(savedRes.saved || []);
      setConfig(configRes.config || null);

      if (latestRes.edition) {
        setEdition(latestRes.edition);
      } else {
        // First run: automatically press today's inaugural edition
        await handleGenerateEdition(true);
      }
    } catch (err) {
      toast.error('Could not load newspaper', { description: err.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    bootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll live progress stage while generating
  useEffect(() => {
    if (!generating) return;
    const timer = setInterval(() => {
      api
        .getGenerationStatus()
        .then((st) => {
          if (st.stage) setGenStage(st.stage);
        })
        .catch(() => {});
    }, 1000);
    return () => clearInterval(timer);
  }, [generating]);

  async function handleGenerateEdition(silent = false) {
    if (generating) return;
    setGenerating(true);
    setGenStage('Fetching fresh stories across your sections…');
    try {
      const res = await api.generateEdition();
      setEdition(res.edition);
      const archiveRes = await api.getEditions();
      setArchive(archiveRes.editions || []);
      if (!silent) {
        toast.success('Fresh edition hot off the press', {
          description: `${res.edition.storyCount} stories curated across ${res.edition.sections.length} sections.`,
        });
      }
    } catch (err) {
      toast.error('Edition press run failed', { description: err.message });
    } finally {
      setGenerating(false);
      setGenStage('');
    }
  }

  async function handleSelectEdition(date) {
    if (!date || date === edition?.date) return;
    try {
      const res = await api.getEdition(date);
      setEdition(res.edition);
      setActiveSection('all');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast.error('Could not open archived edition', { description: err.message });
    }
  }

  const savedIdSet = useMemo(() => new Set(savedStories.map((s) => s.id)), [savedStories]);

  async function handleToggleSave(story) {
    const currentlySaved = savedIdSet.has(story.id);
    try {
      if (currentlySaved) {
        const res = await api.removeSaved(story.id);
        setSavedStories(res.saved || []);
        toast('Removed from Saved');
      } else {
        const res = await api.saveStory(story);
        setSavedStories(res.saved || []);
        toast.success('Saved for later');
      }
    } catch (err) {
      toast.error('Could not update bookmark', { description: err.message });
    }
  }

  async function handleStoryFeedback(story, sentiment) {
    try {
      const res = await api.sendFeedback({
        story,
        sentiment,
        editionDate: edition?.date,
      });
      if (res.config) setConfig(res.config);
      if (res.edition) setEdition(res.edition);

      if (sentiment === 'like') {
        setLikedIds((prev) => new Set(prev).add(story.id));
        toast.success('More like this', {
          description: `Boosting similar stories and ${story.source} in future editions.`,
        });
      } else {
        toast('Story hidden', {
          description: 'We’ll show less like this in future editions.',
        });
      }
    } catch (err) {
      toast.error('Could not save feedback', { description: err.message });
    }
  }

  const visibleSections = useMemo(() => {
    if (!edition?.sections) return [];
    if (activeSection === 'all') return edition.sections;
    return edition.sections.filter((s) => s.id === activeSection);
  }, [edition, activeSection]);

  const navItems = useMemo(() => {
    const base = [{ id: 'all', label: 'Front Page' }];
    if (edition?.sections) {
      for (const sec of edition.sections) {
        if (sec.stories.length > 0) {
          base.push({ id: sec.id, label: sec.shortName || sec.name });
        }
      }
    }
    base.push({ id: 'saved', label: `Saved${savedStories.length ? ` (${savedStories.length})` : ''}` });
    return base;
  }, [edition, savedStories.length]);

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Compact Utility Bar */}
      <header
        className="sticky top-0 z-30 border-b paper-border backdrop-blur-md"
        style={{ backgroundColor: 'color-mix(in srgb, var(--paper-bg) 88%, transparent)' }}
      >
        <div className="max-w-3xl mx-auto px-4 h-12 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                setActiveSection('all');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="font-editorial font-bold text-base tracking-tight truncate cursor-pointer"
            >
              {edition?.paperTitle || config?.paperTitle || 'The Morning Press'}
            </button>

            {archive.length > 1 && edition && (
              <label className="inline-flex items-center gap-1 text-xs paper-muted border paper-border rounded-full px-2 py-0.5 paper-surface">
                <Calendar className="w-3 h-3 shrink-0" />
                <select
                  aria-label="Select edition date"
                  value={edition.date}
                  onChange={(e) => handleSelectEdition(e.target.value)}
                  className="bg-transparent text-xs font-medium outline-none cursor-pointer"
                >
                  {archive.map((ed) => (
                    <option key={ed.date} value={ed.date}>
                      {ed.date}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGenerateEdition(false)}
              title="Press a fresh edition"
              aria-label="Refresh edition"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium border paper-border paper-surface hover:opacity-80 transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{generating ? 'Pressing…' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              disabled={!edition}
              onClick={() => setKindleOpen(true)}
              title="Export or Send to Kindle"
              aria-label="Send to Kindle"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium border paper-border paper-surface hover:opacity-80 transition cursor-pointer disabled:opacity-50"
            >
              <Tablet className="w-3.5 h-3.5 paper-accent" />
              <span className="hidden sm:inline">Kindle</span>
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? 'Switch to Paper Light mode' : 'Switch to Night Ink mode'}
              aria-label="Toggle color theme"
              className="p-1.5 rounded-full border paper-border paper-surface paper-muted hover:opacity-80 transition cursor-pointer"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => setSettingsState({ open: true, tab: 'paper' })}
              title="Settings & Feeds"
              aria-label="Open settings"
              className="p-1.5 rounded-full border paper-border paper-surface paper-muted hover:opacity-80 transition cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Sticky Horizontal Section Pills */}
        {edition && (
          <nav
            aria-label="Newspaper sections"
            className="max-w-3xl mx-auto px-4 pb-2 pt-0.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
          >
            {navItems.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(item.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="shrink-0 px-3 py-1 rounded-full text-xs font-medium transition cursor-pointer border"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--paper-ink)',
                          color: 'var(--paper-bg)',
                          borderColor: 'var(--paper-ink)',
                        }
                      : {
                          backgroundColor: 'var(--paper-surface)',
                          color: 'var(--paper-muted)',
                          borderColor: 'var(--paper-rule)',
                        }
                  }
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}
      </header>

      {/* Main Broadsheet Container */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 pt-6 pb-16">
        {/* Live Press Banner */}
        {generating && (
          <div className="mb-6 p-3.5 rounded-xl border paper-border paper-surface flex items-center gap-3 text-sm">
            <Loader2 className="w-4 h-4 animate-spin paper-accent shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-xs uppercase tracking-wider paper-accent">
                Press Run In Progress
              </div>
              <div className="text-xs paper-muted truncate">{genStage || 'Curating today’s stories…'}</div>
            </div>
          </div>
        )}

        {loading && !edition && (
          <div className="py-24 flex flex-col items-center justify-center text-center gap-4">
            <Newspaper className="w-10 h-10 paper-accent opacity-80" />
            <div>
              <h1 className="font-editorial text-2xl font-bold">Setting today’s type…</h1>
              <p className="text-sm paper-muted mt-1">
                {genStage || 'Fetching your news, tech, books, sports, longreads, and culture feeds.'}
              </p>
            </div>
            <Loader2 className="w-5 h-5 animate-spin paper-muted" />
          </div>
        )}

        {!loading && !edition && (
          <div className="py-20 text-center space-y-4">
            <Newspaper className="w-10 h-10 mx-auto paper-accent" />
            <h1 className="font-editorial text-2xl font-bold">No edition printed yet</h1>
            <p className="text-sm paper-muted max-w-sm mx-auto">
              Press your first daily edition now — it takes just a few seconds to pull your feeds.
            </p>
            <button
              type="button"
              onClick={() => handleGenerateEdition(false)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--paper-ink)', color: 'var(--paper-bg)' }}
            >
              <RefreshCw className="w-4 h-4" />
              Press Today’s Edition
            </button>
          </div>
        )}

        {/* SAVED READING LIST VIEW */}
        {edition && activeSection === 'saved' && (
          <section>
            <div className="border-b-2 pb-3 mb-4" style={{ borderColor: 'var(--paper-rule-strong)' }}>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest paper-accent">
                <Bookmark className="w-3.5 h-3.5" />
                Reading List
              </div>
              <h1 className="font-editorial text-3xl font-bold mt-1">Saved Stories</h1>
            </div>

            {savedStories.length === 0 ? (
              <div className="py-16 text-center paper-muted text-sm">
                Tap the bookmark icon on any story to save it here for later reading.
              </div>
            ) : (
              <div className="paper-surface rounded-2xl border paper-border px-5">
                {savedStories.map((story) => (
                  <StoryCard
                    key={story.id}
                    story={story}
                    isSaved={true}
                    onToggleSave={handleToggleSave}
                    onOpenReader={setReaderStory}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* NEWSPAPER EDITION VIEW */}
        {edition && activeSection !== 'saved' && (
          <>
            {/* Masthead (Front Page only) */}
            {activeSection === 'all' && (
              <section className="mb-8">
                <div
                  className="text-center py-5 border-t-[3px] border-b"
                  style={{ borderTopColor: 'var(--paper-rule-strong)', borderBottomColor: 'var(--paper-rule)' }}
                >
                  <div className="text-[11px] font-semibold uppercase tracking-[0.18em] paper-muted">
                    Edition No. {edition.editionNumber || 1} · {formatPaperDate(edition.date)}
                  </div>
                  <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight mt-2">
                    {edition.paperTitle || 'The Morning Press'}
                  </h1>
                  <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs paper-muted">
                    <span>{edition.storyCount} stories</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />~{edition.estimatedMinutes} min read
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Sparkles className="w-3 h-3 paper-accent" />
                      {edition.curatedBy?.startsWith('gemini:') ? 'AI-Curated Edition' : 'RSS Curated Edition'}
                    </span>
                  </div>
                </div>

                {/* Morning Brief Card */}
                <div className="mt-5 p-5 rounded-2xl border paper-border paper-surface">
                  <div className="text-[11px] font-bold uppercase tracking-[0.14em] paper-accent mb-2">
                    Morning Briefing
                  </div>
                  <p className="font-editorial text-lg sm:text-[1.22rem] leading-relaxed">
                    {edition.frontPageLead}
                  </p>
                </div>

                {/* Daily Deep Dive Spotlight */}
                {edition.deepDive && (
                  <div
                    className="mt-4 p-5 rounded-2xl border paper-border relative overflow-hidden"
                    style={{ backgroundColor: 'var(--paper-subtle)' }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[0.14em] paper-accent">
                      <span>Today’s Deep Dive · {edition.deepDive.sectionName}</span>
                      <span className="paper-muted font-medium">
                        {edition.deepDive.readingMinutes || 6} min read
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setReaderStory(edition.deepDive)}
                      className="text-left block mt-2 group cursor-pointer"
                    >
                      <h2 className="font-editorial text-xl sm:text-2xl font-bold leading-snug group-hover:underline underline-offset-4">
                        {edition.deepDive.title}
                      </h2>
                    </button>

                    <p className="mt-2 text-sm paper-muted leading-relaxed">
                      {edition.deepDive.pitch || edition.deepDive.summary}
                    </p>

                    <div className="mt-3.5 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setReaderStory(edition.deepDive)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                        style={{ backgroundColor: 'var(--paper-ink)', color: 'var(--paper-bg)' }}
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        Open Reader View
                      </button>
                      <span className="text-xs paper-muted">{edition.deepDive.source}</span>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Curated Sections */}
            <div className="space-y-10">
              {visibleSections.map((sec) => (
                <section key={sec.id} id={`section-${sec.id}`}>
                  <div
                    className="border-b-2 pb-2.5 mb-2 flex items-baseline justify-between gap-3"
                    style={{ borderColor: 'var(--paper-rule-strong)' }}
                  >
                    <h2 className="font-editorial text-2xl sm:text-[1.75rem] font-bold tracking-tight">
                      {sec.name}
                    </h2>
                    <span className="text-xs paper-muted shrink-0">
                      {sec.stories.length} {sec.stories.length === 1 ? 'story' : 'stories'}
                    </span>
                  </div>

                  {sec.sectionBrief && (
                    <p className="font-editorial italic text-[0.98rem] paper-muted mb-4 leading-relaxed">
                      {sec.sectionBrief}
                    </p>
                  )}

                  {sec.stories.length === 0 ? (
                    <div className="p-5 rounded-xl border paper-border paper-surface text-sm paper-muted">
                      No fresh items were returned from this section’s feeds.
                    </div>
                  ) : (
                    <div className="paper-surface rounded-2xl border paper-border px-4 sm:px-6">
                      {sec.stories.map((story, idx) => (
                        <StoryCard
                          key={story.id}
                          story={story}
                          featured={idx === 0 && activeSection === 'all' && sec.id === edition.sections[0]?.id}
                          isSaved={savedIdSet.has(story.id)}
                          isLiked={likedIds.has(story.id)}
                          onToggleSave={handleToggleSave}
                          onFeedback={handleStoryFeedback}
                          onOpenReader={setReaderStory}
                        />
                      ))}
                    </div>
                  )}
                </section>
              ))}
            </div>

            {/* Colophon / Footer */}
            <footer className="mt-14 pt-6 border-t paper-border text-center text-xs paper-muted space-y-2">
              <div className="font-editorial text-sm paper-ink font-semibold">
                {edition.paperTitle || 'The Morning Press'}
              </div>
              <div>
                Printed {new Date(edition.generatedAt).toLocaleString()} · Add to your phone Home Screen for the full app experience.
              </div>
            </footer>
          </>
        )}
      </main>

      {/* Modals & Sheets */}
      <ReaderDialog
        story={readerStory}
        isSaved={readerStory ? savedIdSet.has(readerStory.id) : false}
        onToggleSave={handleToggleSave}
        onClose={() => setReaderStory(null)}
      />

      <KindleDialog
        open={kindleOpen}
        onClose={() => setKindleOpen(false)}
        edition={edition}
        config={config}
        onOpenSettings={(tab) => setSettingsState({ open: true, tab })}
        onKindleSent={(sentAt) =>
          setEdition((prev) => (prev ? { ...prev, kindleSentAt: sentAt } : prev))
        }
      />

      <SettingsDialog
        open={settingsState.open}
        initialTab={settingsState.tab}
        config={config}
        onClose={() => setSettingsState((prev) => ({ ...prev, open: false }))}
        onSaved={(nextConfig) => setConfig(nextConfig)}
      />

      {/* Toast Notifications */}
      <ToastRegion className="mp-toast-region">
        {() => (
          <Toast className="mp-toast">
            <ToastTitle className="font-semibold" />
            <ToastDescription className="text-xs opacity-85" />
          </Toast>
        )}
      </ToastRegion>
    </div>
  );
}
