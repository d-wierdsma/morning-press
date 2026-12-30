import { useState } from 'react';
import { Toggle, ToggleIcon } from '@ui-sdk/react/toggle';
import { Bookmark, BookOpen, Clock, ExternalLink, Lock, ThumbsDown, ThumbsUp } from 'lucide-react';
import { formatRelativeTime } from '../lib/api.js';

export function StoryCard({
  story,
  isSaved,
  isLiked = false,
  onToggleSave,
  onFeedback,
  onOpenReader,
  featured = false,
}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <article
      className={`group relative border-b paper-border py-5 last:border-b-0 ${
        featured ? 'pt-2' : ''
      }`}
    >
      <div className="flex gap-4 items-start">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold uppercase tracking-[0.08em] paper-muted mb-1.5">
            <span className="paper-accent">{story.source}</span>
            {story.subscriberOnly && (
              <span
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold tracking-normal normal-case border paper-border"
                style={{ backgroundColor: 'var(--paper-subtle)', color: 'var(--paper-ink)' }}
              >
                <Lock className="w-2.5 h-2.5" />
                Subscriber
              </span>
            )}
            <span aria-hidden="true">·</span>
            <span>{formatRelativeTime(story.publishedAt)}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {story.readingMinutes || 3} min
            </span>
          </div>

          <button
            type="button"
            onClick={() => onOpenReader(story)}
            className="text-left w-full focus-visible:outline-2 focus-visible:outline-offset-2 rounded cursor-pointer"
          >
            <h3
              className={`font-editorial font-semibold leading-snug tracking-tight group-hover:underline decoration-1 underline-offset-4 ${
                featured ? 'text-2xl sm:text-[1.7rem]' : 'text-lg sm:text-[1.22rem]'
              }`}
            >
              {story.title}
            </h3>
          </button>

          <p className="mt-2 text-[0.94rem] leading-relaxed paper-muted">
            {story.summary}
          </p>

          {story.keyTakeaway && story.keyTakeaway !== story.summary && (
            <div
              className="mt-3 pl-3 py-1 border-l-2 text-[0.84rem] leading-snug"
              style={{ borderColor: 'var(--paper-accent)' }}
            >
              <span className="font-semibold uppercase tracking-wider text-[10px] paper-accent mr-1.5">
                Takeaway
              </span>
              <span>{story.keyTakeaway}</span>
            </div>
          )}

          <div className="mt-3.5 flex items-center gap-1.5 flex-wrap">
            {story.subscriberOnly ? (
              <a
                href={story.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border paper-border hover:opacity-85 transition"
                style={{ backgroundColor: 'var(--paper-ink)', color: 'var(--paper-bg)' }}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open in {story.subscriberLabel || 'App'}
              </a>
            ) : (
              <button
                type="button"
                onClick={() => onOpenReader(story)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border paper-border hover:opacity-85 transition cursor-pointer"
                style={{ backgroundColor: 'var(--paper-subtle)' }}
              >
                <BookOpen className="w-3.5 h-3.5" />
                Read Article
              </button>
            )}

            {story.subscriberOnly ? (
              <button
                type="button"
                onClick={() => onOpenReader(story)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs paper-muted hover:underline cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Summary
              </button>
            ) : (
              <a
                href={story.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs paper-muted hover:underline"
                aria-label={`Open original article from ${story.source}`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden xs:inline">Source</span>
              </a>
            )}

            <div className="ml-auto flex items-center gap-1">
              {onFeedback && (
                <>
                  <button
                    type="button"
                    onClick={() => onFeedback(story, 'like')}
                    title="More like this"
                    aria-label="More like this"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-full border paper-border transition cursor-pointer hover:opacity-80"
                    style={
                      isLiked
                        ? { backgroundColor: 'var(--paper-ink)', color: 'var(--paper-bg)', borderColor: 'transparent' }
                        : { color: 'var(--paper-muted)' }
                    }
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onFeedback(story, 'dislike')}
                    title="Less like this (hide)"
                    aria-label="Less like this"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-full border paper-border paper-muted transition cursor-pointer hover:opacity-80"
                  >
                    <ThumbsDown className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              <Toggle
                pressed={isSaved}
                onPressedChange={() => onToggleSave(story)}
                aria-label={isSaved ? 'Remove from saved' : 'Save story for later'}
                className="inline-flex items-center justify-center w-8 h-8 rounded-full border paper-border transition cursor-pointer data-pressed:border-transparent"
                style={
                  isSaved
                    ? { backgroundColor: 'var(--paper-accent)', color: '#fff' }
                    : { backgroundColor: 'transparent', color: 'var(--paper-muted)' }
                }
              >
                <ToggleIcon>
                  <Bookmark className="w-3.5 h-3.5" fill={isSaved ? 'currentColor' : 'none'} />
                </ToggleIcon>
              </Toggle>
            </div>
          </div>
        </div>

        {story.imageUrl && !imgFailed && (
          <button
            type="button"
            onClick={() => onOpenReader(story)}
            className="shrink-0 overflow-hidden rounded-lg border paper-border cursor-pointer hidden sm:block w-28 h-24 mt-5"
            aria-label={`Read ${story.title}`}
          >
            <img
              src={story.imageUrl}
              alt=""
              loading="lazy"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          </button>
        )}
      </div>
    </article>
  );
}
