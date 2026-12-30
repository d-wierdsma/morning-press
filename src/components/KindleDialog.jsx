import { useState } from 'react';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import { toast } from '@ui-sdk/react/toast';
import { BookDown, CheckCircle2, Loader2, Mail, Settings2, Tablet, X } from 'lucide-react';
import { api, formatPaperDate } from '../lib/api.js';

export function KindleDialog({ open, onClose, edition, config, onOpenSettings, onKindleSent }) {
  const [sending, setSending] = useState(false);

  const hasKindleEmail = Boolean(config?.kindle?.email);
  const hasSmtp = Boolean(config?.kindle?.smtpHost && config?.kindle?.smtpUser && config?.kindle?.hasSmtpPass);

  async function handleSendEmail() {
    if (!edition) return;
    setSending(true);
    try {
      const res = await api.sendToKindle(edition.date);
      toast.success('Delivered to Kindle', {
        description: `Sent ${res.filename} to ${res.sentTo}`,
      });
      onKindleSent?.(res.sentAt);
    } catch (err) {
      toast.error('Kindle delivery failed', { description: err.message });
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogBackdrop />
      <DialogContent className="mp-dialog-content">
        <div className="flex items-center justify-between px-5 py-4 border-b paper-border">
          <div className="flex items-center gap-2.5">
            <Tablet className="w-5 h-5 paper-accent" />
            <div>
              <DialogTitle className="font-editorial text-xl font-bold leading-none">
                Read on Kindle
              </DialogTitle>
              <DialogDescription className="text-xs paper-muted mt-1">
                {edition ? `${formatPaperDate(edition.date)} · ${edition.storyCount} stories` : 'Export today’s edition as an EPUB'}
              </DialogDescription>
            </div>
          </div>
          <DialogClose
            aria-label="Close Kindle export"
            className="p-1.5 rounded-lg border paper-border paper-muted hover:opacity-80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </DialogClose>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Option 1: Direct EPUB Download */}
          <div className="p-4 rounded-xl border paper-border paper-subtle space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">1. Download Kindle EPUB</h3>
                <p className="text-xs paper-muted mt-1 leading-relaxed">
                  Downloads a clean e-ink newspaper with table of contents, section briefs, takeaways, and full articles. On iPhone/Android, tap <strong>Share → Kindle</strong> or upload at amazon.com/sendtokindle.
                </p>
              </div>
            </div>

            {edition && (
              <a
                href={api.getEpubDownloadUrl(edition.date)}
                download={`Morning-Press-${edition.date}.epub`}
                onClick={() => toast.info('Preparing your EPUB…', { description: 'Building full-text chapters for Kindle.' })}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition"
                style={{ backgroundColor: 'var(--paper-ink)', color: 'var(--paper-bg)' }}
              >
                <BookDown className="w-4 h-4" />
                Download Morning-Press-{edition.date}.epub
              </a>
            )}
          </div>

          {/* Option 2: Direct Email to @kindle.com */}
          <div className="p-4 rounded-xl border paper-border paper-subtle space-y-3">
            <div>
              <h3 className="text-sm font-semibold">2. Email Straight to Kindle</h3>
              <p className="text-xs paper-muted mt-1 leading-relaxed">
                {hasKindleEmail
                  ? `Target device: ${config.kindle.email}`
                  : 'Configure your @kindle.com address and SMTP credentials to deliver editions with one tap or automatically each morning.'}
              </p>
            </div>

            {edition?.kindleSentAt && (
              <div className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Last sent {new Date(edition.kindleSentAt).toLocaleString()}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {hasKindleEmail && hasSmtp ? (
                <button
                  type="button"
                  disabled={sending || !edition}
                  onClick={handleSendEmail}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white transition cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: 'var(--paper-accent)' }}
                >
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                  {sending ? 'Building & Sending…' : 'Send Edition to Kindle'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings('kindle');
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold border paper-border hover:opacity-85 transition cursor-pointer"
                >
                  <Settings2 className="w-4 h-4" />
                  Configure Kindle Email in Settings
                </button>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
