import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { ExecutionSnapshot, StepEventKind } from '../engine';

interface ExecutionTimelineProps {
  snapshots: ExecutionSnapshot[];
  currentStepIndex: number;
  maxDepth: number;
  onStepTo: (idx: number) => void;
}

function barColorClass(kind: StepEventKind, isCurrent: boolean): string {
  if (isCurrent) return 'bg-brand-bright shadow-[0_0_8px_rgba(139,92,246,0.8)]';
  switch (kind) {
    case 'output':
      return 'bg-violet-700/85';
    case 'return':
      return 'bg-emerald-600/85';
    case 'alloc':
    case 'field-write':
    case 'array-write':
    case 'input':
      return 'bg-amber-600/85';
    case 'error':
    case 'throw':
      return 'bg-rose-600';
    default:
      return 'bg-edge-strong';
  }
}

export function ExecutionTimeline({
  snapshots,
  currentStepIndex,
  maxDepth,
  onStepTo,
}: ExecutionTimelineProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (snapshots.length === 0) return null;
  const denom = Math.max(1, maxDepth);
  const hoveredSnap = hoveredIdx !== null ? snapshots[hoveredIdx] : undefined;

  return (
    <div
      className="px-3.5 py-2 bg-canvas flex flex-col gap-1.5 shrink-0"
      aria-label="Call depth execution timeline"
    >
      <div className="flex items-center justify-between text-[10.5px] font-mono text-ink-faint min-h-[16px]">
        <span className="uppercase tracking-[0.05em]">Execution Flame Strip (Call Depth per Step)</span>
        <AnimatePresence mode="wait">
          {hoveredSnap ? (
            <motion.span
              key={`tip-${hoveredIdx}`}
              className="font-mono text-[10.5px] text-brand-bright"
              initial={{ opacity: 0, y: 2 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
            >
              Step {(hoveredIdx ?? 0) + 1} · L{hoveredSnap.activeLine ?? '?'} · {hoveredSnap.event.title}
            </motion.span>
          ) : (
            <motion.span key="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              Click or hover any bar to time-travel
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <div className="flex items-end gap-0.5 h-[36px] overflow-x-auto py-1">
        {snapshots.map((snap, idx) => {
          const depth = Math.max(1, snap.callStack.length);
          const heightPct = Math.max(18, Math.round((depth / denom) * 100));
          const isCurrent = idx === currentStepIndex;
          return (
            <motion.div
              key={idx}
              role="button"
              tabIndex={-1}
              className={`relative flex-1 min-w-[5px] max-w-[14px] rounded-t-[2px] cursor-pointer origin-bottom hover:bg-brand-bright ${barColorClass(
                snap.event.kind,
                isCurrent,
              )}`}
              initial={false}
              animate={{
                height: `${heightPct}%`,
                scaleY: isCurrent ? 1.08 : 1,
              }}
              whileHover={{ scaleY: 1.18 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              title={`Step ${idx + 1}: ${snap.event.title} (depth ${depth})`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => onStepTo(idx)}
            >
              {isCurrent && (
                <motion.div
                  layoutId="timeline-playhead"
                  className="absolute -bottom-1 left-1/2 w-[5px] h-[3px] -ml-[2.5px] rounded-full bg-brand-bright"
                  transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                />
              )}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
