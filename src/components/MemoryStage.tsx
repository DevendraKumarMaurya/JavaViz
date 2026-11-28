import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import type { ExecutionSnapshot } from '../engine';
import { CallStackPanel } from './CallStackPanel';
import { HeapMemoryView } from './HeapMemoryView';

interface MemoryStageProps {
  snapshot?: ExecutionSnapshot;
  layoutKey?: string;
}

interface ComputedArrow {
  id: string;
  d: string;
  targetHeapId: string;
  isChanged: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function MemoryStage({ snapshot, layoutKey }: MemoryStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [hoveredHeapId, setHoveredHeapId] = useState<string | null>(null);
  const [pinnedHeapId, setPinnedHeapId] = useState<string | null>(null);
  const [arrows, setArrows] = useState<ComputedArrow[]>([]);
  const [layoutTick, setLayoutTick] = useState(0);

  const activeHeapId = hoveredHeapId ?? pinnedHeapId;

  const triggerLayout = useCallback(() => {
    setLayoutTick((t) => t + 1);
  }, []);

  const handleSelectHeap = useCallback((heapId: string) => {
    setPinnedHeapId((prev) => (prev === heapId ? null : heapId));
    const el = stageRef.current?.querySelector(`[data-heap-card="${CSS.escape(heapId)}"]`);
    if (el && typeof (el as HTMLElement).scrollIntoView === 'function') {
      try {
        (el as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } catch {
        // Ignore in jsdom
      }
    }
  }, []);

  useLayoutEffect(() => {
    const container = stageRef.current;
    if (!container || !snapshot) {
      setArrows([]);
      return;
    }

    const changedVars = new Set(snapshot.changedVarKeys ?? []);
    const changedStatics = new Set(snapshot.changedStaticKeys ?? []);
    const changedHeaps = new Set(snapshot.changedHeapIds ?? []);

    const compute = () => {
      const cRect = container.getBoundingClientRect();
      if (cRect.width === 0 || cRect.height === 0) {
        setArrows([]);
        return;
      }

      const stackRect = container.querySelector('.stack-scroll')?.getBoundingClientRect();
      const heapRect = container.querySelector('.heap-scroll')?.getBoundingClientRect();

      const sources = container.querySelectorAll<HTMLElement>('[data-ptr-source][data-ptr-target]');
      const targets = new Map<string, DOMRect>();
      container.querySelectorAll<HTMLElement>('[data-heap-card]').forEach((el) => {
        const id = el.dataset.heapCard;
        if (id) targets.set(id, el.getBoundingClientRect());
      });

      const nextArrows: ComputedArrow[] = [];
      sources.forEach((srcEl) => {
        const sourceId = srcEl.dataset.ptrSource;
        const targetId = srcEl.dataset.ptrTarget;
        if (!sourceId || !targetId) return;
        const tRect = targets.get(targetId);
        if (!tRect) return;

        const sRect = srcEl.getBoundingClientRect();
        const isFromStack = Boolean(srcEl.closest('.stack-scroll'));
        const ownerScroll = isFromStack ? stackRect : heapRect;
        if (ownerScroll && (sRect.bottom < ownerScroll.top + 4 || sRect.top > ownerScroll.bottom - 4)) {
          return;
        }
        if (heapRect && (tRect.bottom < heapRect.top + 4 || tRect.top > heapRect.bottom - 4)) {
          return;
        }

        let x1: number;
        let y1: number;
        let x2: number;
        let y2: number;
        let d: string;

        if (isFromStack && sRect.bottom < tRect.top - 8) {
          x1 = sRect.left + sRect.width / 2 - cRect.left;
          y1 = sRect.bottom - cRect.top + 1;
          x2 = tRect.left + tRect.width / 2 - cRect.left;
          y2 = tRect.top - cRect.top - 2;
          const dy = Math.max(24, Math.abs(y2 - y1) * 0.45);
          d = `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`;
        } else {
          const targetMidY = tRect.top + Math.min(34, tRect.height / 2) - cRect.top;
          if (sRect.right <= tRect.left + 4) {
            x1 = sRect.right - cRect.left;
            y1 = sRect.top + sRect.height / 2 - cRect.top;
            x2 = tRect.left - cRect.left - 2;
            y2 = targetMidY;
            const dx = Math.max(26, Math.abs(x2 - x1) * 0.45);
            d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
          } else if (tRect.right < sRect.left - 4) {
            x1 = sRect.left - cRect.left;
            y1 = sRect.top + sRect.height / 2 - cRect.top;
            x2 = tRect.right - cRect.left + 2;
            y2 = targetMidY;
            const dx = Math.max(26, Math.abs(x2 - x1) * 0.45);
            d = `M ${x1} ${y1} C ${x1 - dx} ${y1}, ${x2 + dx} ${y2}, ${x2} ${y2}`;
          } else {
            x1 = sRect.right - cRect.left;
            y1 = sRect.top + sRect.height / 2 - cRect.top;
            x2 = tRect.left + tRect.width / 2 - cRect.left;
            y2 = tRect.top - cRect.top - 2;
            d = `M ${x1} ${y1} C ${x1 + 30} ${y1 - 30}, ${x2} ${y2 - 36}, ${x2} ${y2}`;
          }
        }

        const ownerHeapId = sourceId.split('.')[0].split('[')[0];
        const staticKey = sourceId.startsWith('static:') ? sourceId.slice('static:'.length) : '';
        const isChanged =
          changedVars.has(sourceId) ||
          changedStatics.has(staticKey) ||
          changedHeaps.has(ownerHeapId) ||
          changedHeaps.has(targetId);

        nextArrows.push({
          id: `${sourceId}->${targetId}`,
          d,
          targetHeapId: targetId,
          isChanged,
          x1,
          y1,
          x2,
          y2,
        });
      });

      setArrows(nextArrows);
    };

    compute();

    let rafId = 0;
    const start = performance.now();
    const pump = () => {
      compute();
      if (performance.now() - start < 400) {
        rafId = requestAnimationFrame(pump);
      }
    };
    if (typeof requestAnimationFrame !== 'undefined') {
      rafId = requestAnimationFrame(pump);
    }

    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(compute);
      ro.observe(container);
    }
    window.addEventListener('resize', compute);
    return () => {
      if (rafId && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(rafId);
      }
      ro?.disconnect();
      window.removeEventListener('resize', compute);
    };
  }, [snapshot, layoutTick, layoutKey]);

  const stepIndex = snapshot?.stepIndex ?? 0;
  const callStack = snapshot?.callStack ?? [];
  const heap = snapshot?.heap ?? {};
  const heapOrder = snapshot?.heapOrder ?? [];
  const statics = snapshot?.statics ?? {};
  const edges = snapshot?.edges ?? [];

  return (
    <LayoutGroup id="jvm-memory">
      <div data-tour-id="memory" className="flex-1 min-h-0 flex flex-col overflow-hidden bg-surface/40">
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-edge-subtle shrink-0 bg-panel/45">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.07em] font-semibold text-ink-faint">
            Memory
          </span>
          <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.05em] text-ink-faint">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
              <span>Stack</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>Heap</span>
            </span>
          </div>
        </div>

        <div ref={stageRef} className="viz-stage flex-1 min-h-0 relative grid overflow-hidden">
          <CallStackPanel
            stepIndex={stepIndex}
            callStack={callStack}
            statics={statics}
            heap={heap}
            changedVarKeys={snapshot?.changedVarKeys ?? []}
            changedStaticKeys={snapshot?.changedStaticKeys ?? []}
            activeHeapId={activeHeapId}
            pinnedHeapId={pinnedHeapId}
            onHoverHeap={setHoveredHeapId}
            onSelectHeap={handleSelectHeap}
            onScrollLayoutChange={triggerLayout}
          />

          <HeapMemoryView
            stepIndex={stepIndex}
            heap={heap}
            heapOrder={heapOrder}
            edges={edges}
            changedHeapIds={snapshot?.changedHeapIds ?? []}
            activeHeapId={activeHeapId}
            pinnedHeapId={pinnedHeapId}
            onHoverHeap={setHoveredHeapId}
            onPinHeap={setPinnedHeapId}
            onScrollLayoutChange={triggerLayout}
          />

          <svg className="absolute inset-0 w-full h-full pointer-events-none z-15" aria-hidden="true">
            <defs>
              <marker
                id="ptr-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5.5"
                markerHeight="5.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#8b5cf6" />
              </marker>
              <marker
                id="ptr-arrow-changed"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" />
              </marker>
              <marker
                id="ptr-arrow-hot"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6.5"
                markerHeight="6.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
              </marker>
            </defs>
            <AnimatePresence>
              {arrows.map((a) => {
                const isHot =
                  activeHeapId === a.targetHeapId ||
                  a.id.startsWith(`${activeHeapId}.`) ||
                  a.id.startsWith(`${activeHeapId}[`);
                const strokeColor = isHot ? '#38bdf8' : a.isChanged ? '#f59e0b' : '#8b5cf6';
                const marker = isHot
                  ? 'url(#ptr-arrow-hot)'
                  : a.isChanged
                    ? 'url(#ptr-arrow-changed)'
                    : 'url(#ptr-arrow)';
                const opacity = activeHeapId ? (isHot ? 0.96 : 0.08) : a.isChanged ? 0.72 : 0.34;
                return (
                  <g key={a.id}>
                    <motion.path
                      d={a.d}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isHot ? 2.2 : a.isChanged ? 1.8 : 1.35}
                      strokeDasharray={isHot ? '7 4' : undefined}
                      initial={{ pathLength: 0, opacity: 0 }}
                      animate={{
                        pathLength: 1,
                        opacity,
                        strokeDashoffset: isHot ? [0, -22] : 0,
                      }}
                      exit={{ opacity: 0 }}
                      transition={{
                        pathLength: { duration: 0.28, ease: 'easeOut' },
                        opacity: { duration: 0.16 },
                        strokeDashoffset: isHot
                          ? { duration: 0.85, repeat: Infinity, ease: 'linear' }
                          : { duration: 0 },
                      }}
                      markerEnd={marker}
                    />
                    {isHot && (
                      <motion.circle
                        cx={a.x1}
                        cy={a.y1}
                        r={3}
                        fill="#38bdf8"
                        initial={{ scale: 0, opacity: 0 }}
                        animate={{ scale: [1, 1.35, 1], opacity: 0.95 }}
                        exit={{ scale: 0, opacity: 0 }}
                        transition={{ duration: 1.1, repeat: Infinity }}
                      />
                    )}
                  </g>
                );
              })}
            </AnimatePresence>
          </svg>
        </div>
      </div>
    </LayoutGroup>
  );
}
