import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import { Switch, SwitchThumb } from '@ui-sdk/react/switch';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { toast } from '@ui-sdk/react/toast';
import { ArrowDown, ArrowUp, Check, Loader2, Plus, RotateCcw, Rss, Sparkles, Tablet, Trash2, X } from 'lucide-react';
import { api } from '../lib/api.js';

const GEMINI_MODELS = [
  { value: 'gemini-helium', label: 'Gemini Helium (Recommended — fast & crisp)' },
  { value: 'gemini-4-neon', label: 'Gemini 4 Neon (Frontier intelligence)' },
  { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Lowest cost)' },
];

export function SettingsDialog({ open, initialTab = 'paper', config, onClose, onSaved }) {
  const [tab, setTab] = useState(initialTab);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [newFeedBySection, setNewFeedBySection] = useState({});

  useEffect(() => {
    if (open && config) {
      setDraft(structuredClone(config));
      setTab(initialTab || 'paper');
    }
  }, [open, config, initialTab]);

  if (!draft) return null;

  function updateField(key, value) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function updateKindle(key, value) {
    setDraft((prev) => ({ ...prev, kindle: { ...prev.kindle, [key]: value } }));
  }

  function toggleSection(sectionId, enabled) {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => (s.id === sectionId ? { ...s, enabled } : s)),
    }));
  }

  function moveSection(index, direction) {
    setDraft((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.sections.length) return prev;
      const next = [...prev.sections];
      [next[index], next[target]] = [next[target], next[index]];
      return { ...prev, sections: next };
    });
  }

  function toggleFeed(sectionId, feedId, enabled) {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.id === sectionId
          ? { ...s, feeds: s.feeds.map((f) => (f.id === feedId ? { ...f, enabled } : f)) }
          : s,
      ),
    }));
  }

  function updateFeedPriority(sectionId, feedId, priority) {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.id === sectionId
          ? { ...s, feeds: s.feeds.map((f) => (f.id === feedId ? { ...f, priority } : f)) }
          : s,
      ),
    }));
  }

  function deleteFeed(sectionId, feedId) {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.id === sectionId ? { ...s, feeds: s.feeds.filter((f) => f.id !== feedId) } : s,
      ),
    }));
  }

  function addFeed(sectionId) {
    const entry = newFeedBySection[sectionId] || { name: '', url: '' };
    const url = entry.url.trim();
    const name = entry.name.trim() || url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
    if (!/^https?:\/\/.+/.test(url)) {
      toast.error('Enter a valid RSS or Atom feed URL starting with http:// or https://');
      return;
    }

    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.id === sectionId
          ? {
              ...s,
              feeds: [
                ...s.feeds,
                { id: `custom-${Date.now()}`, name, url, enabled: true },
              ],
            }
          : s,
      ),
    }));
    setNewFeedBySection((prev) => ({ ...prev, [sectionId]: { name: '', url: '' } }));
  }

  async function handleSave() {
    setSaving(true);
    try {
      const payload = structuredClone(draft);
      if (!payload.geminiApiKey) delete payload.geminiApiKey;
      if (!payload.kindle?.smtpPass) delete payload.kindle.smtpPass;
      const res = await api.updateConfig(payload);
      onSaved(res.config);
      toast.success('Settings saved', { description: 'Changes apply to your next edition.' });
      onClose();
    } catch (err) {
      toast.error('Could not save settings', { description: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function handleResetEditorial() {
    setResetting(true);
    try {
      const res = await api.resetEditorialDefaults();
      setDraft(structuredClone(res.config));
      onSaved(res.config);
      toast.success('Updated to latest default feeds & interests', {
        description: 'Your Gemini API key and Kindle settings were preserved.',
      });
    } catch (err) {
      toast.error('Could not reset defaults', { description: err.message });
    } finally {
      setResetting(false);
    }
  }

  async function handleTestSmtp() {
    setTestingSmtp(true);
    try {
      // Save current Kindle settings first so the test uses them
      const payload = structuredClone(draft);
      if (!payload.geminiApiKey) delete payload.geminiApiKey;
      if (!payload.kindle?.smtpPass) delete payload.kindle.smtpPass;
      const saved = await api.updateConfig(payload);
      onSaved(saved.config);
      await api.testKindleSmtp();
      toast.success('SMTP connection verified!', { description: 'Ready to deliver editions to your Kindle.' });
    } catch (err) {
      toast.error('SMTP test failed', { description: err.message });
    } finally {
      setTestingSmtp(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogBackdrop />
      <DialogContent className="mp-dialog-content">
        <div className="flex items-center justify-between px-5 py-4 border-b paper-border shrink-0">
          <div>
            <DialogTitle className="font-editorial text-xl font-bold leading-none">
              Newspaper Settings
            </DialogTitle>
            <DialogDescription className="text-xs paper-muted mt-1">
              Customize your beats, RSS feeds, Gemini editor, and Kindle delivery.
            </DialogDescription>
          </div>
          <DialogClose
            aria-label="Close settings"
            className="p-1.5 rounded-lg border paper-border paper-muted hover:opacity-80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </DialogClose>
        </div>

        <Tabs value={tab} onValueChange={setTab} className="flex flex-col flex-1 min-h-0">
          <TabsList
            aria-label="Settings sections"
            className="flex border-b paper-border px-5 gap-1 shrink-0 paper-subtle"
          >
            {[
              { value: 'paper', label: 'Paper & AI', Icon: Sparkles },
              { value: 'feeds', label: 'Feeds', Icon: Rss },
              { value: 'kindle', label: 'Kindle', Icon: Tablet },
            ].map(({ value, label, Icon }) => (
              <TabsTab
                key={value}
                value={value}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 border-transparent paper-muted transition cursor-pointer data-selected:border-current"
                style={tab === value ? { color: 'var(--paper-accent)', borderColor: 'var(--paper-accent)' } : undefined}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </TabsTab>
            ))}
          </TabsList>

          <div className="overflow-y-auto flex-1 px-5 py-5">
            {/* PAPER & AI TAB */}
            <TabsPanel value="paper" className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Masthead Title</span>
                  <input
                    type="text"
                    value={draft.paperTitle}
                    onChange={(e) => updateField('paperTitle', e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-subtle"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Subtitle</span>
                  <input
                    type="text"
                    value={draft.subtitle}
                    onChange={(e) => updateField('subtitle', e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-subtle"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold">Your Interests (Prioritized in Ranking)</span>
                <textarea
                  rows={2}
                  placeholder="e.g. Canada, Toronto Blue Jays, Maple Leafs, Raptors, MLB, NHL, sci-fi books"
                  value={draft.interests}
                  onChange={(e) => updateField('interests', e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-subtle"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold">Editorial Tone & Guardrails</span>
                <textarea
                  rows={2}
                  placeholder="e.g. Keep news calm and constructive. Avoid US Trump/partisan drama."
                  value={draft.toneNote || ''}
                  onChange={(e) => updateField('toneNote', e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-subtle"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Muted Keywords (filtered out automatically)</span>
                  <input
                    type="text"
                    placeholder="e.g. trump, maga, white house"
                    value={draft.mutedKeywords}
                    onChange={(e) => updateField('mutedKeywords', e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-subtle"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Stories per Section (2–10)</span>
                  <input
                    type="number"
                    min={2}
                    max={10}
                    value={draft.maxStoriesPerSection}
                    onChange={(e) => updateField('maxStoriesPerSection', Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-subtle"
                  />
                </label>
              </div>

              {(draft.tasteProfile?.likedTopics?.length > 0 ||
                draft.tasteProfile?.dislikedTopics?.length > 0) && (
                <div className="p-3.5 rounded-xl border paper-border paper-subtle space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">Learned Taste Profile</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateField('tasteProfile', {
                          likedTopics: [],
                          dislikedTopics: [],
                          likedSources: [],
                          dislikedSources: [],
                          hiddenStoryIds: [],
                        })
                      }
                      className="paper-accent hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                  {draft.tasteProfile.likedTopics.length > 0 && (
                    <div className="paper-muted">
                      <strong>Boosted:</strong> {draft.tasteProfile.likedTopics.slice(0, 12).join(', ')}
                    </div>
                  )}
                  {draft.tasteProfile.dislikedTopics.length > 0 && (
                    <div className="paper-muted">
                      <strong>Downranked:</strong> {draft.tasteProfile.dislikedTopics.slice(0, 12).join(', ')}
                    </div>
                  )}
                </div>
              )}

              {/* Gemini AI Section */}
              <div className="p-4 rounded-xl border paper-border paper-subtle space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-sm font-semibold">
                    <Sparkles className="w-4 h-4 paper-accent" />
                    Gemini Morning Editor
                  </div>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border paper-border">
                    {draft.hasGeminiKey ? `Active (${draft.geminiKeySource})` : 'RSS Fallback Mode'}
                  </span>
                </div>
                <p className="text-xs paper-muted leading-relaxed">
                  Optional. Add a Gemini API key to write custom front-page briefs, rank stories to your interests, and distill punchy takeaways. Without a key, Morning Press runs cleanly on RSS + Reader View.
                </p>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Gemini API Key</span>
                  <input
                    type="password"
                    placeholder={draft.hasGeminiKey ? '•••••••••••• (saved — leave blank to keep)' : 'AIza...'}
                    value={draft.geminiApiKey || ''}
                    onChange={(e) => updateField('geminiApiKey', e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-surface"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Model</span>
                  <select
                    value={draft.geminiModel}
                    onChange={(e) => updateField('geminiModel', e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-surface"
                  >
                    {GEMINI_MODELS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Daily Schedule */}
              <div className="p-4 rounded-xl border paper-border paper-subtle space-y-3">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-sm font-semibold">Automatic Morning Press Run</div>
                    <div className="text-xs paper-muted">Generate a fresh edition automatically every day.</div>
                  </div>
                  <Switch
                    checked={Boolean(draft.scheduleEnabled)}
                    onCheckedChange={(checked) => updateField('scheduleEnabled', checked)}
                    className="mp-switch"
                  >
                    <SwitchThumb className="mp-switch-thumb" />
                  </Switch>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold">Cron Schedule</span>
                    <input
                      type="text"
                      value={draft.scheduleCron}
                      onChange={(e) => updateField('scheduleCron', e.target.value)}
                      placeholder="30 6 * * *"
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border paper-border paper-surface"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold">Timezone</span>
                    <input
                      type="text"
                      value={draft.timezone}
                      onChange={(e) => updateField('timezone', e.target.value)}
                      placeholder="America/New_York"
                      className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-surface"
                    />
                  </label>
                </div>
              </div>
            </TabsPanel>

            {/* FEEDS TAB */}
            <TabsPanel value="feeds" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border paper-border paper-subtle text-xs">
                <span className="paper-muted">
                  Set each outlet’s priority (<strong>High</strong> leads the section).
                </span>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={handleResetEditorial}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border paper-border paper-surface font-medium hover:opacity-80 cursor-pointer disabled:opacity-60"
                >
                  {resetting ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                  Apply Latest Defaults
                </button>
              </div>

              {draft.sections.map((section, idx) => {
                const pending = newFeedBySection[section.id] || { name: '', url: '' };
                return (
                  <div key={section.id} className="p-4 rounded-xl border paper-border paper-subtle space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-editorial text-base font-bold">{section.name}</h3>
                        <p className="text-xs paper-muted">{section.description}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveSection(idx, -1)}
                          aria-label={`Move ${section.name} up`}
                          title="Move section up"
                          className="p-1 rounded border paper-border paper-surface paper-muted hover:opacity-80 cursor-pointer disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draft.sections.length - 1}
                          onClick={() => moveSection(idx, 1)}
                          aria-label={`Move ${section.name} down`}
                          title="Move section down"
                          className="p-1 rounded border paper-border paper-surface paper-muted hover:opacity-80 cursor-pointer disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <Switch
                          checked={section.enabled !== false}
                          onCheckedChange={(checked) => toggleSection(section.id, checked)}
                          aria-label={`Enable ${section.name} section`}
                          className="mp-switch ml-1"
                        >
                          <SwitchThumb className="mp-switch-thumb" />
                        </Switch>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {section.feeds.map((feed) => (
                        <div
                          key={feed.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border paper-border paper-surface text-xs"
                        >
                          <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={feed.enabled !== false}
                              onChange={(e) => toggleFeed(section.id, feed.id, e.target.checked)}
                            />
                            <div className="min-w-0">
                              <div className="font-medium truncate">{feed.name}</div>
                              <div className="paper-muted truncate text-[11px]">{feed.url}</div>
                            </div>
                          </label>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <select
                              aria-label={`Priority for ${feed.name}`}
                              value={feed.priority || 'normal'}
                              onChange={(e) => updateFeedPriority(section.id, feed.id, e.target.value)}
                              className="px-2 py-1 text-[11px] rounded border paper-border paper-subtle cursor-pointer"
                            >
                              <option value="high">High</option>
                              <option value="normal">Normal</option>
                              <option value="low">Low</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => deleteFeed(section.id, feed.id)}
                              aria-label={`Remove ${feed.name}`}
                              className="p-1 paper-muted hover:text-red-600 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        placeholder="Feed name"
                        value={pending.name}
                        onChange={(e) =>
                          setNewFeedBySection((prev) => ({
                            ...prev,
                            [section.id]: { ...pending, name: e.target.value },
                          }))
                        }
                        className="sm:w-36 px-2.5 py-1.5 text-xs rounded-lg border paper-border paper-surface"
                      />
                      <input
                        type="url"
                        placeholder="https://example.com/rss.xml"
                        value={pending.url}
                        onChange={(e) =>
                          setNewFeedBySection((prev) => ({
                            ...prev,
                            [section.id]: { ...pending, url: e.target.value },
                          }))
                        }
                        className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border paper-border paper-surface"
                      />
                      <button
                        type="button"
                        onClick={() => addFeed(section.id)}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border paper-border paper-surface hover:opacity-80 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add
                      </button>
                    </div>
                  </div>
                );
              })}
            </TabsPanel>

            {/* KINDLE TAB */}
            <TabsPanel value="kindle" className="space-y-4">
              <div className="p-3.5 rounded-xl border paper-border paper-subtle text-xs paper-muted leading-relaxed">
                <strong>Tip:</strong> Direct EPUB download works with zero setup. To enable one-tap or automatic morning delivery to your Kindle, enter your <code>@kindle.com</code> address + SMTP details (e.g. a Gmail App Password) and add your sender email to Amazon’s{' '}
                <em>Approved Personal Document E-mail List</em>.
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold">Your Send-to-Kindle Email</span>
                <input
                  type="email"
                  placeholder="you@kindle.com"
                  value={draft.kindle?.email || ''}
                  onChange={(e) => updateKindle('email', e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-subtle"
                />
              </label>

              <div className="space-y-3 p-4 rounded-xl border paper-border paper-subtle">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-sm font-semibold">Include Full Article Text in EPUB</div>
                    <div className="text-xs paper-muted">Extracts complete Reader View articles so you can read offline on Kindle.</div>
                  </div>
                  <Switch
                    checked={draft.kindle?.includeFullText !== false}
                    onCheckedChange={(checked) => updateKindle('includeFullText', checked)}
                    className="mp-switch"
                  >
                    <SwitchThumb className="mp-switch-thumb" />
                  </Switch>
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer pt-2 border-t paper-border">
                  <div>
                    <div className="text-sm font-semibold">Auto-Send Every Morning</div>
                    <div className="text-xs paper-muted">Email the EPUB automatically after each scheduled press run.</div>
                  </div>
                  <Switch
                    checked={Boolean(draft.kindle?.autoSend)}
                    onCheckedChange={(checked) => updateKindle('autoSend', checked)}
                    className="mp-switch"
                  >
                    <SwitchThumb className="mp-switch-thumb" />
                  </Switch>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="sm:col-span-2 block space-y-1">
                  <span className="text-xs font-semibold">SMTP Host</span>
                  <input
                    type="text"
                    placeholder="smtp.gmail.com"
                    value={draft.kindle?.smtpHost || ''}
                    onChange={(e) => updateKindle('smtpHost', e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-subtle"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Port</span>
                  <input
                    type="number"
                    value={draft.kindle?.smtpPort || 587}
                    onChange={(e) => updateKindle('smtpPort', Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-subtle"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">SMTP Username</span>
                  <input
                    type="text"
                    placeholder="you@gmail.com"
                    value={draft.kindle?.smtpUser || ''}
                    onChange={(e) => updateKindle('smtpUser', e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-subtle"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">SMTP App Password</span>
                  <input
                    type="password"
                    placeholder={draft.kindle?.hasSmtpPass ? '•••••••• (saved)' : 'App password'}
                    value={draft.kindle?.smtpPass || ''}
                    onChange={(e) => updateKindle('smtpPass', e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-subtle"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold">From Email (Approved by Amazon)</span>
                <input
                  type="email"
                  placeholder="Defaults to SMTP Username"
                  value={draft.kindle?.smtpFrom || ''}
                  onChange={(e) => updateKindle('smtpFrom', e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border paper-border paper-subtle"
                />
              </label>

              <button
                type="button"
                disabled={testingSmtp}
                onClick={handleTestSmtp}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border paper-border paper-subtle hover:opacity-80 cursor-pointer disabled:opacity-60"
              >
                {testingSmtp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                Save & Test SMTP Connection
              </button>
            </TabsPanel>
          </div>
        </Tabs>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t paper-border shrink-0">
          <DialogClose className="px-4 py-2 rounded-lg text-xs font-semibold border paper-border hover:opacity-80 cursor-pointer">
            Cancel
          </DialogClose>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--paper-ink)', color: 'var(--paper-bg)' }}
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Save Changes
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
