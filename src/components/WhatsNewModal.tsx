import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Tag, X } from 'lucide-react';
import {
  APP_VERSION,
  CHANGELOG_RELEASES,
  type ChangeCategory,
} from '../utils/changelog';
import javavizLogo from '../assets/javaviz-logo.png';

interface WhatsNewModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function categoryBadgeClass(category: ChangeCategory): string {
  switch (category) {
    case 'New':
      return 'bg-brand/18 text-brand-bright border-brand-bright/35';
    case 'Improved':
      return 'bg-sky-500/12 text-sky-300 border-sky-500/30';
    case 'Fixed':
      return 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30';
  }
}

export function WhatsNewModal({ isOpen, onClose }: WhatsNewModalProps) {
  const [latest, ...previous] = CHANGELOG_RELEASES;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="whats-new-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Version info and changelog"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
        >
          <div
            className="fixed inset-0 bg-[#050508]/72"
            onClick={onClose}
            aria-hidden="true"
          />

          <motion.div
            className="relative z-10 w-full max-w-[580px] max-h-[86vh] flex flex-col rounded-xl bg-panel border border-edge-strong shadow-[0_24px_64px_rgba(0,0,0,0.82),0_0_0_1px_rgba(124,92,255,0.22)] overflow-hidden"
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-card border-b border-edge-subtle shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={javavizLogo}
                  alt=""
                  aria-hidden="true"
                  className="w-9 h-9 rounded-full object-cover bg-white ring-1 ring-edge-strong shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[15px] font-semibold text-ink">
                      What&apos;s New in JavaViz
                    </h2>
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-brand/20 text-brand-bright border border-brand-bright/35">
                      v{APP_VERSION}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-ink-faint">
                    Latest updates, UI improvements &amp; release history
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close what's new"
                className="p-1.5 rounded-md text-ink-faint hover:text-ink hover:bg-panel border border-transparent hover:border-edge-subtle cursor-pointer transition-colors"
                title="Close (Esc)"
              >
                <X size={15} />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 min-h-0 overflow-auto overscroll-contain p-5 flex flex-col gap-5">
              {latest && (
                <section className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-emerald-400">
                        <Tag size={11} />
                        <span>Latest Release · v{latest.version}</span>
                      </span>
                    </div>
                    <span className="font-mono text-[10.5px] text-ink-faint">{latest.date}</span>
                  </div>

                  <div className="rounded-lg bg-surface border border-edge-subtle p-3.5">
                    <h3 className="text-[13.5px] font-semibold text-ink">{latest.title}</h3>
                    <p className="mt-1 text-[12px] text-ink-muted leading-relaxed">
                      {latest.summary}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2">
                    {latest.changes.map((chg, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-2.5 rounded-lg bg-surface/80 border border-edge-subtle p-3"
                      >
                        <span
                          className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 mt-0.5 ${categoryBadgeClass(
                            chg.category,
                          )}`}
                        >
                          {chg.category}
                        </span>
                        <div className="min-w-0">
                          <h4 className="text-[12.5px] font-semibold text-ink">{chg.title}</h4>
                          <p className="mt-0.5 text-[11.5px] text-ink-muted leading-relaxed">
                            {chg.description}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {previous.length > 0 && (
                <section className="flex flex-col gap-2.5 pt-2 border-t border-edge-subtle">
                  <h3 className="font-mono text-[10.5px] uppercase tracking-wider font-semibold text-ink-faint">
                    Previous Versions
                  </h3>
                  <div className="flex flex-col gap-2.5">
                    {previous.map((rel) => (
                      <div
                        key={rel.version}
                        className="rounded-lg bg-surface/60 border border-edge-subtle p-3 flex flex-col gap-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11.5px] font-semibold text-ink">
                            v{rel.version} — {rel.title}
                          </span>
                          <span className="font-mono text-[10px] text-ink-faint shrink-0">
                            {rel.date}
                          </span>
                        </div>
                        <p className="text-[11.5px] text-ink-muted leading-relaxed">{rel.summary}</p>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 px-5 py-3 bg-surface border-t border-edge-subtle shrink-0">
              <span className="font-mono text-[11px] text-ink-faint">
                Current version: <span className="text-ink-muted">v{APP_VERSION}</span>
              </span>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-gradient-to-r from-[#7c5cff] to-[#6366f1] text-white text-xs font-semibold cursor-pointer hover:brightness-110 whitespace-nowrap shrink-0"
              >
                <Check size={13} />
                <span>Got it</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
