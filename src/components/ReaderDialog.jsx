import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import { Toggle, ToggleIcon } from '@ui-sdk/react/toggle';
import { toast } from '@ui-sdk/react/toast';
import {
  AlertCircle,
  Bookmark,
  Clock,
  ExternalLink,
  Loader2,
  Minus,
  Plus,
  Share2,
  X,
} from 'lucide-react';
import { api, formatRelativeTime } from '../lib/api.js';

export function ReaderDialog({ story, isSaved, onToggleSave, onClose }) {
  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [fontSize, setFontSize] = useState(() => {
    const saved = Number(localStorage.getItem('mp-reader-font-size'));
    return saved >= 15 && saved <= 24 ? saved : 18;
  });

  useEffect(() => {
    localStorage.setItem('mp-reader-font-size', String(fontSize));
  }, [fontSize]);

  useEffect(() => {
    if (!story) {
      setArticle(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setArticle(null);

    api
      .getReaderArticle(story)
      .then((res) => {
        if (!cancelled) setArticle(res.article);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [story]);

  async function handleShare() {
    if (!story) return;
    try {
      if (navigator.share) {
        await navigator.share({ title: story.title, url: story.url });
      } else {
        await navigator.clipboard.writeText(story.url);
        toast.success('Link copied to clipboard');
      }
    } catch {
      // User dismissed native share sheet
    }
  }

  return (
    <Dialog
      open={Boolean(story)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogBackdrop />
      <DialogContent className="mp-dialog-content" initialFocus="content">
        {story && (
          <>
            {/* Sticky Reader Toolbar */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b paper-border shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-semibold uppercase tracking-wider paper-accent truncate">
                  {story.source}
                </span>
                <span className="paper-muted text-xs">·</span>
                <span className="text-xs paper-muted inline-flex items-center gap-1 shrink-0">
                  <Clock className="w-3 h-3" />
                  {article?.readingMinutes || story.readingMinutes || 3} min
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setFontSize((s) => Math.max(15, s - 1))}
                  aria-label="Decrease font size"
                  className="p-1.5 rounded-lg border paper-border paper-muted hover:opacity-80 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-medium paper-muted w-6 text-center">Aa</span>
                <button
                  type="button"
                  onClick={() => setFontSize((s) => Math.min(24, s + 1))}
                  aria-label="Increase font size"
                  className="p-1.5 rounded-lg border paper-border paper-muted hover:opacity-80 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>

                <Toggle
                  pressed={isSaved}
                  onPressedChange={() => onToggleSave(story)}
                  aria-label={isSaved ? 'Remove bookmark' : 'Bookmark story'}
                  className="ml-1 p-1.5 rounded-lg border paper-border cursor-pointer transition"
                  style={
                    isSaved
                      ? { backgroundColor: 'var(--paper-accent)', color: '#fff', borderColor: 'transparent' }
                      : { color: 'var(--paper-muted)' }
                  }
                >
                  <ToggleIcon>
                    <Bookmark className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
                  </ToggleIcon>
                </Toggle>

                <button
                  type="button"
                  onClick={handleShare}
                  aria-label="Share article"
                  className="p-1.5 rounded-lg border paper-border paper-muted hover:opacity-80 cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                </button>

                <DialogClose
                  aria-label="Close reader"
                  className="ml-1 p-1.5 rounded-lg border paper-border paper-muted hover:opacity-80 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </DialogClose>
              </div>
            </div>

            {/* Scrollable Article Content */}
            <div className="overflow-y-auto px-5 sm:px-8 py-6 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-[0.1em] paper-muted mb-2">
                {story.sectionName} · {formatRelativeTime(story.publishedAt)}
              </div>

              <DialogTitle className="font-editorial text-2xl sm:text-3xl font-bold leading-tight tracking-tight">
                {article?.title || story.title}
              </DialogTitle>

              <DialogDescription className="mt-2.5 text-sm paper-muted">
                {[article?.byline || story.author, article?.siteName || story.source]
                  .filter(Boolean)
                  .join(' · ')}
              </DialogDescription>

              {story.keyTakeaway && (
                <div
                  className="mt-5 p-3.5 rounded-lg border-l-3 text-sm leading-relaxed"
                  style={{
                    backgroundColor: 'var(--paper-subtle)',
                    borderLeftWidth: '3px',
                    borderLeftColor: 'var(--paper-accent)',
                  }}
                >
                  <div className="text-[10px] font-bold uppercase tracking-widest paper-accent mb-1">
                    Morning Brief Takeaway
                  </div>
                  <div>{story.keyTakeaway}</div>
                </div>
              )}

              <div className="mt-6">
                {loading && (
                  <div className="flex flex-col items-center justify-center py-12 gap-3 paper-muted">
                    <Loader2 className="w-6 h-6 animate-spin" />
                    <p className="text-sm">Extracting clean Reader View…</p>
                  </div>
                )}

                {!loading && error && (
                  <div className="p-4 rounded-lg border paper-border paper-subtle text-sm space-y-2">
                    <div className="flex items-center gap-2 font-medium paper-accent">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      Could not load full Reader View
                    </div>
                    <p className="paper-muted">{story.summary}</p>
                  </div>
                )}

                {!loading && article && (
                  <>
                    {article.subscriberOnly || story.subscriberOnly ? (
                      <div className="mb-5 p-4 rounded-xl border paper-border paper-subtle text-sm space-y-2.5">
                        <div className="font-semibold">
                          From your {article.subscriberLabel || story.subscriberLabel || 'Subscriber'} feed
                        </div>
                        <p className="text-xs paper-muted leading-relaxed">
                          Showing the official summary below. Tap below to read the full story directly in your signed-in {article.subscriberLabel || story.subscriberLabel || 'publisher'} app or browser.
                        </p>
                        <a
                          href={story.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold transition"
                          style={{ backgroundColor: 'var(--paper-ink)', color: 'var(--paper-bg)' }}
                        >
                          Read Full Story on {article.subscriberLabel || story.subscriberLabel || story.source}
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    ) : !article.extracted ? (
                      <div className="mb-5 p-3 rounded-lg border paper-border paper-subtle text-xs paper-muted flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 paper-accent" />
                        <span>
                          This publisher restricts full-text extraction ({article.fallbackReason || 'excerpt only'}). Showing the curated summary below — tap{' '}
                          <strong>Open Original</strong> to read on {story.source}.
                        </span>
                      </div>
                    ) : null}

                    <div
                      className="reader-prose"
                      style={{ fontSize: `${fontSize}px` }}
                      dangerouslySetInnerHTML={{ __html: article.html }}
                    />
                  </>
                )}
              </div>

              <div className="mt-8 pt-5 border-t paper-border flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs paper-muted">
                  Originally published by {story.source}
                </span>
                <a
                  href={story.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold transition"
                  style={{ backgroundColor: 'var(--paper-ink)', color: 'var(--paper-bg)' }}
                >
                  Open Original
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
