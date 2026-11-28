import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Code2,
  Cpu,
  Keyboard,
  Play,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';

export type TutorialTargetId = 'controls' | 'editor' | 'blocks' | 'memory' | 'console';

interface TutorialStep {
  id: string;
  target: TutorialTargetId;
  preferPlacement: 'bottom' | 'right' | 'left' | 'top';
  title: string;
  subtitle: string;
  description: string;
  tips: string[];
  icon: typeof Sparkles;
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'welcome-controls',
    target: 'controls',
    preferPlacement: 'bottom',
    title: 'Write Java or Pick a Preset',
    subtitle: 'Execution Controls & Timeline',
    description:
      'Choose a built-in Java preset or edit Main.java directly, then play or scrub through every JVM execution step.',
    tips: [
      'Click Run (or press Space) to auto-play execution, or use Left/Right Arrow keys to step line by line.',
      'Drag the purple Execution Timeline scrubber or click any milestone dot to jump backward or forward.',
    ],
    icon: Play,
  },
  {
    id: 'editor-breakpoints',
    target: 'editor',
    preferPlacement: 'right',
    title: 'Source Editor & Breakpoints',
    subtitle: 'Live Line Tracking',
    description:
      'Write Java classes, loops, recursion, collections, and OOP code. The active line stays highlighted in real time.',
    tips: [
      'Click any line number in the gutter to toggle a red breakpoint, then jump straight to it from the toolbar.',
      'Press Ctrl/Cmd + Enter after editing code to re-compile and visualize your changes.',
    ],
    icon: Code2,
  },
  {
    id: 'control-flow',
    target: 'blocks',
    preferPlacement: 'left',
    title: 'Interactive Control Flow',
    subtitle: 'Visual Method & Loop Cards',
    description:
      'See methods, branches (TRUE/FALSE), loops with iteration counters, and returns mapped into clear visual cards.',
    tips: [
      'Click any statement row or loop header in Control Flow to jump directly to the step where it ran.',
      'Check the "What just happened?" box below the flow for a plain-English summary of the current step.',
    ],
    icon: Boxes,
  },
  {
    id: 'stack-and-heap',
    target: 'memory',
    preferPlacement: 'left',
    title: 'Call Stack & Draggable Heap',
    subtitle: 'Objects, Arrays & Pointer Arrows',
    description:
      'Track local variables per stack frame on top while heap objects, linked nodes, arrays, and collections live below.',
    tips: [
      'Hover or click any reference pill or heap card to pin focus and highlight live SVG pointer arrows.',
      'Drag heap cards anywhere inside the Memory canvas to untangle pointers; use Reset Layout to snap back.',
    ],
    icon: Cpu,
  },
  {
    id: 'scanner-console',
    target: 'console',
    preferPlacement: 'top',
    title: 'Scanner Input & Console Dock',
    subtitle: 'Interactive System.in & Time-Travel',
    description:
      'Programs using Scanner pause automatically when waiting for input, and console lines stay linked to their exact steps.',
    tips: [
      'When Scanner requests nextLine() or nextInt(), type your value in the amber prompt bar and click Send.',
      'Click any Console row or switch to the Variables and Events tabs to inspect full trace state.',
    ],
    icon: Terminal,
  },
];

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface ViewportSize {
  width: number;
  height: number;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(max, value));
}

function computePopoverStyle(
  targetRect: RectBox | null,
  viewport: ViewportSize,
  cardWidth: number,
  cardHeight: number,
  preferPlacement: TutorialStep['preferPlacement'],
): { top: number; left: number; width: number } {
  const margin = 14;
  const maxW = Math.min(cardWidth, Math.max(260, viewport.width - margin * 2));
  if (!targetRect || viewport.width === 0 || viewport.height === 0) {
    return {
      top: Math.max(margin, Math.round((viewport.height - cardHeight) / 2)),
      left: Math.max(margin, Math.round((viewport.width - maxW) / 2)),
      width: maxW,
    };
  }

  const gap = 14;
  const targetRight = targetRect.left + targetRect.width;
  const targetBottom = targetRect.top + targetRect.height;

  if (preferPlacement === 'bottom') {
    return {
      top: clamp(targetBottom + gap, margin, viewport.height - cardHeight - margin),
      left: clamp(
        targetRect.left + Math.round((targetRect.width - maxW) / 2),
        margin,
        viewport.width - maxW - margin,
      ),
      width: maxW,
    };
  }

  if (preferPlacement === 'top') {
    return {
      top: clamp(targetRect.top - cardHeight - gap, margin, viewport.height - cardHeight - margin),
      left: clamp(
        targetRect.left + Math.round((targetRect.width - maxW) / 2),
        margin,
        viewport.width - maxW - margin,
      ),
      width: maxW,
    };
  }

  if (preferPlacement === 'right') {
    const spaceRight = viewport.width - targetRight - margin;
    if (spaceRight >= maxW + gap) {
      return {
        top: clamp(targetRect.top + 18, margin, viewport.height - cardHeight - margin),
        left: targetRight + gap,
        width: maxW,
      };
    }
  }

  if (preferPlacement === 'left') {
    const spaceLeft = targetRect.left - margin;
    if (spaceLeft >= maxW + gap) {
      return {
        top: clamp(targetRect.top + 18, margin, viewport.height - cardHeight - margin),
        left: targetRect.left - maxW - gap,
        width: maxW,
      };
    }
    const spaceRight = viewport.width - targetRight - margin;
    if (spaceRight >= maxW + gap) {
      return {
        top: clamp(targetRect.top + 18, margin, viewport.height - cardHeight - margin),
        left: targetRight + gap,
        width: maxW,
      };
    }
  }

  return {
    top: clamp(targetBottom + gap, margin, viewport.height - cardHeight - margin),
    left: clamp(Math.round((viewport.width - maxW) / 2), margin, viewport.width - maxW - margin),
    width: maxW,
  };
}

interface OnboardingTutorialProps {
  isOpen: boolean;
  onClose: () => void;
  onTryScannerDemo: () => void;
  onStepTargetChange?: (target: TutorialTargetId) => void;
}

export function OnboardingTutorial({
  isOpen,
  onClose,
  onTryScannerDemo,
  onStepTargetChange,
}: OnboardingTutorialProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [viewport, setViewport] = useState<ViewportSize>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const [cardHeight, setCardHeight] = useState(320);
  const cardRef = useRef<HTMLDivElement>(null);
  const onStepTargetChangeRef = useRef(onStepTargetChange);
  onStepTargetChangeRef.current = onStepTargetChange;

  const step = TUTORIAL_STEPS[stepIdx];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TUTORIAL_STEPS.length - 1;

  useEffect(() => {
    if (isOpen) {
      setStepIdx(0);
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && step?.target) {
      onStepTargetChangeRef.current?.(step.target);
    }
  }, [isOpen, step]);

  const measureTarget = useCallback(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setViewport({ width: vw, height: vh });

    if (cardRef.current) {
      const h = cardRef.current.offsetHeight;
      if (h > 0) setCardHeight(h);
    }

    if (!isOpen || !step?.target) {
      setTargetRect(null);
      return;
    }

    const el = document.querySelector<HTMLElement>(`[data-tour-id="${step.target}"]`);
    if (!el) {
      setTargetRect(null);
      return;
    }

    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) {
      setTargetRect(null);
      return;
    }

    const edgePad = 4;
    const left = clamp(Math.round(r.left), edgePad, vw - edgePad - 20);
    const top = clamp(Math.round(r.top), edgePad, vh - edgePad - 20);
    const right = clamp(Math.round(r.right), left + 20, vw - edgePad);
    const bottom = clamp(Math.round(r.bottom), top + 20, vh - edgePad);

    setTargetRect({
      top,
      left,
      width: right - left,
      height: bottom - top,
    });
  }, [isOpen, step]);

  useLayoutEffect(() => {
    measureTarget();
    if (!isOpen) return;

    let rafId = 0;
    const start = performance.now();
    const pump = () => {
      measureTarget();
      if (performance.now() - start < 420) {
        rafId = requestAnimationFrame(pump);
      }
    };
    if (typeof requestAnimationFrame !== 'undefined') {
      rafId = requestAnimationFrame(pump);
    }

    const el = step?.target
      ? document.querySelector<HTMLElement>(`[data-tour-id="${step.target}"]`)
      : null;
    let ro: ResizeObserver | undefined;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measureTarget);
      ro.observe(el);
    }
    window.addEventListener('resize', measureTarget);
    return () => {
      if (rafId && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(rafId);
      }
      ro?.disconnect();
      window.removeEventListener('resize', measureTarget);
    };
  }, [isOpen, step, measureTarget]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isLast) onClose();
        else setStepIdx((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStepIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isLast, onClose]);

  const Icon = step.icon;
  const popover = computePopoverStyle(targetRect, viewport, 420, cardHeight, step.preferPlacement);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="onboarding-tutorial-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="First-time user tutorial"
          className="fixed inset-0 z-50"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
        >
          {/* Scrim around the active spotlight without blurring the highlighted block */}
          {targetRect ? (
            <>
              <div
                className="fixed top-0 left-0 right-0 bg-[#050508]/65"
                style={{ height: targetRect.top }}
                onClick={onClose}
                aria-hidden="true"
              />
              <div
                className="fixed left-0 bg-[#050508]/65"
                style={{
                  top: targetRect.top,
                  width: targetRect.left,
                  height: targetRect.height,
                }}
                onClick={onClose}
                aria-hidden="true"
              />
              <div
                className="fixed right-0 bg-[#050508]/65"
                style={{
                  top: targetRect.top,
                  left: targetRect.left + targetRect.width,
                  height: targetRect.height,
                }}
                onClick={onClose}
                aria-hidden="true"
              />
              <div
                className="fixed left-0 right-0 bottom-0 bg-[#050508]/65"
                style={{ top: targetRect.top + targetRect.height }}
                onClick={onClose}
                aria-hidden="true"
              />

              {/* Crisp spotlight outline around clear, sharp highlighted block */}
              <motion.div
                className="fixed rounded-lg border-2 border-brand-bright shadow-[0_0_24px_rgba(139,92,246,0.45)] pointer-events-none z-10"
                initial={false}
                animate={{
                  top: targetRect.top,
                  left: targetRect.left,
                  width: targetRect.width,
                  height: targetRect.height,
                }}
                transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                aria-hidden="true"
              />
            </>
          ) : (
            <div
              className="fixed inset-0 bg-[#050508]/65"
              onClick={onClose}
              aria-hidden="true"
            />
          )}

          {/* Anchored Tutorial Card */}
          <motion.div
            ref={cardRef}
            key={step.id}
            style={
              targetRect
                ? {
                    position: 'fixed',
                    top: popover.top,
                    left: popover.left,
                    width: popover.width,
                  }
                : undefined
            }
            className={`${
              targetRect ? 'z-20' : 'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-[min(420px,calc(100vw-28px))]'
            } rounded-xl bg-panel border border-edge-strong shadow-[0_24px_60px_rgba(0,0,0,0.8),0_0_0_1px_rgba(124,92,255,0.22)] overflow-hidden`}
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Card Header */}
            <div className="flex items-center justify-between gap-3 px-4 py-3 bg-card border-b border-edge-subtle">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg grid place-items-center bg-brand/18 border border-brand-bright/40 text-brand-bright shrink-0">
                  <Icon size={15} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider font-semibold text-brand-bright">
                      Quick Tour
                    </span>
                    <span className="font-mono text-[10px] text-ink-faint" data-testid="tutorial-step-indicator">
                      {stepIdx + 1} / {TUTORIAL_STEPS.length}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-ink-faint truncate">{step.subtitle}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close tutorial"
                className="p-1.5 rounded-md text-ink-faint hover:text-ink hover:bg-panel border border-transparent hover:border-edge-subtle cursor-pointer transition-colors"
                title="Close tutorial (Esc)"
              >
                <X size={14} />
              </button>
            </div>

            {/* Card Body */}
            <div className="p-4 flex flex-col gap-3">
              <div>
                <h2 className="text-[15px] font-semibold text-ink">{step.title}</h2>
                <p className="mt-1 text-[12.5px] leading-relaxed text-ink-muted">{step.description}</p>
              </div>

              <div className="flex flex-col gap-2 rounded-lg bg-surface border border-edge-subtle p-3">
                {step.tips.map((tip, i) => (
                  <div key={i} className="flex items-start gap-2 text-[12px] text-ink-muted leading-snug">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-brand-bright shrink-0" />
                    <span>{tip}</span>
                  </div>
                ))}
              </div>

              {isFirst && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-ink-faint pt-0.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-card border border-edge-subtle">
                    <Keyboard size={11} className="text-brand-bright" />
                    <span>Space: Play/Pause</span>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-card border border-edge-subtle">
                    ← / →: Step
                  </span>
                  <span className="px-2 py-0.5 rounded bg-card border border-edge-subtle">
                    Ctrl+Enter: Run
                  </span>
                </div>
              )}

              {isLast && (
                <button
                  type="button"
                  onClick={() => {
                    onTryScannerDemo();
                    onClose();
                  }}
                  className="inline-flex items-center justify-center gap-2 w-full px-3 py-2 rounded-lg border border-amber-400/40 bg-amber-400/12 text-amber-300 text-xs font-semibold hover:bg-amber-400/20 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Sparkles size={13} className="shrink-0" />
                  <span>Try Scanner Demo</span>
                </button>
              )}
            </div>

            {/* Progress Dots & Actions Footer */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 bg-surface border-t border-edge-subtle">
              <div className="flex items-center gap-1.5 shrink-0">
                {TUTORIAL_STEPS.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`Go to tutorial step ${idx + 1}`}
                    onClick={() => setStepIdx(idx)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      idx === stepIdx
                        ? 'w-5 bg-brand-bright'
                        : 'w-1.5 bg-edge-strong hover:bg-ink-faint'
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!isLast && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-2 py-1.5 rounded-md text-xs font-medium text-ink-faint hover:text-ink cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  >
                    Skip tour
                  </button>
                )}

                {!isFirst && (
                  <button
                    type="button"
                    onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-edge-subtle bg-card text-xs font-medium text-ink hover:bg-card-hover cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <ArrowLeft size={12} className="shrink-0" />
                    <span>Back</span>
                  </button>
                )}

                {isLast ? (
                  <button
                    type="button"
                    onClick={onClose}
                    className="inline-flex items-center justify-center gap-1 px-3.5 py-1.5 rounded-md bg-gradient-to-r from-[#7c5cff] to-[#6366f1] text-white text-xs font-semibold cursor-pointer hover:brightness-110 whitespace-nowrap shrink-0"
                  >
                    <span>Start Exploring</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStepIdx((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-gradient-to-r from-[#7c5cff] to-[#6366f1] text-white text-xs font-semibold cursor-pointer hover:brightness-110 whitespace-nowrap shrink-0"
                  >
                    <span>Next Step</span>
                    <ArrowRight size={12} className="shrink-0" />
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
