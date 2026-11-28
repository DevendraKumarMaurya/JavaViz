import { useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Terminal } from 'lucide-react';
import type { OutputEntry } from '../engine';

interface ConsolePanelProps {
  entries: OutputEntry[];
  currentStepIndex: number;
  onJumpToStep: (stepIndex: number) => void;
  embedded?: boolean;
}

interface ConsoleLine {
  key: string;
  segments: OutputEntry[];
  stream: 'out' | 'err';
  lastStep: number;
  firstLine: number;
}

export function ConsolePanel({ entries, currentStepIndex, onJumpToStep, embedded = false }: ConsolePanelProps) {
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [entries.length]);

  const lines = useMemo(() => {
    const result: ConsoleLine[] = [];
    let current: ConsoleLine | null = null;

    for (const entry of entries) {
      if (!current || current.stream !== entry.stream) {
        current = {
          key: entry.id,
          segments: [],
          stream: entry.stream,
          lastStep: entry.stepIndex,
          firstLine: entry.line,
        };
        result.push(current);
      }
      current.segments.push(entry);
      current.lastStep = entry.stepIndex;
      if (entry.text.endsWith('\n')) {
        current = null;
      }
    }
    return result;
  }, [entries]);

  return (
    <section
      className={
        embedded
          ? 'flex-1 min-h-0 flex flex-col bg-canvas'
          : 'h-[clamp(110px,21vh,170px)] min-h-[100px] flex flex-col border-t border-edge-subtle bg-canvas shrink-0'
      }
      aria-label="Standard Output Console"
    >
      {!embedded && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-surface border-b border-edge-subtle text-xs font-semibold text-ink-muted shrink-0">
          <span className="flex items-center gap-1.5 text-ink">
            <Terminal size={13} />
            <span>Console</span>
          </span>
          <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-card text-ink-muted border border-edge-subtle">
            {entries.length} writes
          </span>
        </div>
      )}

      <div
        ref={bodyRef}
        className="flex-1 overflow-auto px-3.5 py-2 font-mono text-[12px] leading-relaxed"
        data-testid="console-output"
      >
        {lines.length === 0 ? (
          <div className="text-ink-faint text-[11.5px] flex items-center gap-2 py-0.5">
            <span className="text-brand-bright/70">&gt;_</span>
            <span>No console output produced up to step {currentStepIndex + 1}.</span>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {lines.map((ln, idx) => {
              const hasCurrent = ln.segments.some((s) => s.stepIndex === currentStepIndex);
              const lineNum = String(idx + 1).padStart(2, '0');
              return (
                <motion.div
                  key={ln.key}
                  className={`flex items-baseline justify-between gap-3 px-2 py-0.5 rounded-[5px] cursor-pointer transition-colors hover:bg-panel ${
                    ln.stream === 'err' ? 'text-rose-400' : 'text-ink'
                  } ${hasCurrent ? 'bg-brand/15 ring-1 ring-brand/30' : ''}`}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -4 }}
                  transition={{ duration: 0.14, ease: 'easeOut' }}
                  onClick={() => onJumpToStep(ln.lastStep)}
                  title={`Click to jump to step ${ln.lastStep + 1} (line ${ln.firstLine})`}
                >
                  <div className="flex items-baseline gap-2.5 min-w-0">
                    <span className="text-[10.5px] text-ink-faint/80 shrink-0 select-none">
                      &gt;_ {lineNum}
                    </span>
                    <span className="whitespace-pre-wrap break-words">
                      {ln.segments.map((seg) => (
                        <span
                          key={seg.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToStep(seg.stepIndex);
                          }}
                          className={
                            seg.stepIndex === currentStepIndex
                              ? 'underline decoration-dotted decoration-brand-bright'
                              : undefined
                          }
                        >
                          {seg.text.replace(/\n$/, '')}
                        </span>
                      ))}
                    </span>
                  </div>
                  <span className="text-[10.5px] text-ink-faint whitespace-nowrap shrink-0">
                    line {ln.firstLine} · step {ln.lastStep + 1} →
                  </span>
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
      </div>
    </section>
  );
}
