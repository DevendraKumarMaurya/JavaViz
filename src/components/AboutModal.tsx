import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Boxes,
  Braces,
  Cpu,
  HelpCircle,
  Keyboard,
  Play,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { APP_VERSION } from '../utils/changelog';
import javavizLogo from '../assets/javaviz-logo.png';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenTutorial: () => void;
  onOpenWhatsNew: () => void;
}

const GUIDE_STEPS = [
  {
    step: '01',
    title: 'Write Any Java or Pick a Preset',
    detail:
      'Pick a built-in example or write arbitrary Java in Main.java with autocomplete (Ctrl + Space), auto-paired brackets/quotes, and Beautify (Shift + Alt + F). Auto engine mode uses the fast Visual VM first and automatically runs OpenJDK 25 Wasm with full visualization whenever advanced Java APIs or syntax require it.',
    icon: Braces,
  },
  {
    step: '02',
    title: 'Play, Step & Scrub Execution',
    detail:
      'Press Space (or click Run) to play automatically, use Arrow Left/Right or toolbar buttons to move step-by-step, or drag the Execution Timeline scrubber to jump to any point in the trace.',
    icon: Play,
  },
  {
    step: '03',
    title: 'Inspect Control Flow Blocks',
    detail:
      'Follow loops (with iteration counts), branches (TRUE/FALSE), method calls, and return values as visual cards. Click any row inside the flow view to jump straight to that execution step.',
    icon: Boxes,
  },
  {
    step: '04',
    title: 'Explore Call Stack & Draggable Heap',
    detail:
      'Watch local variables and object fields mutate in real time. Drag heap cards to untangle linked structures, click references to pin SVG pointer arrows, or drag any divider to resize panels.',
    icon: Cpu,
  },
  {
    step: '05',
    title: 'Use Interactive Scanner & Console Dock',
    detail:
      'Programs using Scanner(System.in) pause cleanly to prompt for user input. Click output lines in Console to time-travel, inspect active locals in Variables, or hide the dock for extra workspace.',
    icon: Terminal,
  },
] as const;

export function AboutModal({ isOpen, onClose, onOpenTutorial, onOpenWhatsNew }: AboutModalProps) {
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
          key="about-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="About JavaViz and usage guide"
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
            className="relative z-10 w-full max-w-[620px] max-h-[86vh] flex flex-col rounded-xl bg-panel border border-edge-strong shadow-[0_24px_64px_rgba(0,0,0,0.8),0_0_0_1px_rgba(124,92,255,0.2)] overflow-hidden"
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
                  width={36}
                  height={36}
                  decoding="async"
                  className="w-9 h-9 rounded-full object-cover bg-white ring-1 ring-edge-strong shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[15px] font-semibold text-ink">About JavaViz</h2>
                    <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-brand/15 text-brand-bright border border-brand-bright/30">
                      v{APP_VERSION}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-ink-faint">
                    Browser-Based Java Execution Visualizer &amp; Usage Guide
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close about guide"
                className="p-1.5 rounded-md text-ink-faint hover:text-ink hover:bg-panel border border-transparent hover:border-edge-subtle cursor-pointer transition-colors"
                title="Close (Esc)"
              >
                <X size={15} />
              </button>
            </div>

            {/* Scrollable Guide Body */}
            <div className="flex-1 min-h-0 overflow-auto overscroll-contain p-5 flex flex-col gap-4">
              <section className="rounded-lg bg-surface border border-edge-subtle p-3.5">
                <h3 className="text-[11px] font-mono uppercase tracking-wider font-semibold text-brand-bright mb-1.5">
                  What is this?
                </h3>
                <p className="text-[12.5px] leading-relaxed text-ink-muted">
                  JavaViz is an interactive Java code execution visualizer that runs 100% inside
                  your browser with zero backend required. It pairs a fast deterministic{' '}
                  <strong className="text-ink">Visual VM</strong> with an integrated{' '}
                  <strong className="text-ink">OpenJDK 25 + TeaVM WebAssembly</strong> tracer so
                  any Java program compiles cleanly and visualizes Control Flow, Call Stack frames,
                  Heap objects, SVG pointer arrows, and <code className="font-mono text-ink">Scanner</code> console I/O.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h3 className="text-[11px] font-mono uppercase tracking-wider font-semibold text-ink-muted">
                  How to Use It — Quick Guide
                </h3>
                <div className="flex flex-col gap-2">
                  {GUIDE_STEPS.map((item) => {
                    const StepIcon = item.icon;
                    return (
                      <div
                        key={item.step}
                        className="flex items-start gap-3 rounded-lg bg-surface/80 border border-edge-subtle p-3"
                      >
                        <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                          <span className="font-mono text-[10px] font-bold text-brand-bright bg-brand/12 border border-brand/30 px-1.5 py-0.5 rounded">
                            {item.step}
                          </span>
                          <StepIcon size={14} className="text-ink-muted" />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-[12.5px] font-semibold text-ink">{item.title}</h4>
                          <p className="mt-0.5 text-[12px] leading-relaxed text-ink-muted">
                            {item.detail}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="grid sm:grid-cols-2 gap-2.5 text-[11.5px]">
                <div className="rounded-lg bg-surface border border-edge-subtle p-3">
                  <div className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider font-semibold text-ink-muted mb-1.5">
                    <Keyboard size={12} className="text-brand-bright" />
                    <span>Shortcuts</span>
                  </div>
                  <ul className="flex flex-col gap-1 text-ink-muted font-mono text-[11px]">
                    <li>Space — Play / Pause execution</li>
                    <li>Left / Right Arrow — Step backward / forward</li>
                    <li>Ctrl/Cmd + Enter — Compile &amp; Run editor code</li>
                    <li>Ctrl + Space — Trigger Java syntax suggestions</li>
                    <li>Shift + Alt + F — Beautify / format Java code</li>
                  </ul>
                </div>

                <div className="rounded-lg bg-surface border border-edge-subtle p-3">
                  <div className="font-mono text-[10.5px] uppercase tracking-wider font-semibold text-ink-muted mb-1.5">
                    Local Session Storage
                  </div>
                  <p className="text-ink-muted leading-relaxed">
                    Your source edits, Scanner input, breakpoints, current step, and custom panel
                    sizes are saved automatically in browser <code className="font-mono text-ink">localStorage</code>.
                    Click <strong className="text-ink">Revert</strong> in the editor anytime to
                    restore the selected preset template.
                  </p>
                </div>
              </section>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 px-5 py-3 bg-surface border-t border-edge-subtle shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTutorial();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-edge-subtle bg-card text-xs font-medium text-ink-muted hover:text-ink hover:border-edge-strong cursor-pointer whitespace-nowrap transition-colors"
                >
                  <HelpCircle size={13} className="text-brand-bright" />
                  <span>Replay Quick Tour</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenWhatsNew();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-edge-subtle bg-card text-xs font-medium text-ink-muted hover:text-ink hover:border-edge-strong cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Sparkles size={13} className="text-emerald-400" />
                  <span>What&apos;s New</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center px-4 py-1.5 rounded-md bg-gradient-to-r from-[#7c5cff] to-[#6366f1] text-white text-xs font-semibold cursor-pointer hover:brightness-110 whitespace-nowrap"
              >
                Got it
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
