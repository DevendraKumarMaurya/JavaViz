import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LayoutGroup, motion } from 'framer-motion';
import type { ExecutionSnapshot } from '../engine';
import type { StackBlockSize } from '../utils/storage';
import { CallStackPanel } from './CallStackPanel';
import { HeapMemoryView } from './HeapMemoryView';

interface MemoryStageProps {
  snapshot?: ExecutionSnapshot;
  layoutKey?: string;
  stackPanePct?: number;
  onStackPanePctChange?: (pct: number) => void;
  stackBlockSizes?: Record<string, StackBlockSize>;
  onStackBlockSizesChange?: (next: Record<string, StackBlockSize>) => void;
}

interface ComputedArrow {
  id: string;
  d: string;
  targetHeapId: string;
  isChanged: boolean;
  isFromStack: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface ClipBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ArrowOverlayState {
  arrows: ComputedArrow[];
  heapClip: ClipBox | null;
  stageClip: ClipBox | null;
}

const EMPTY_OVERLAY: ArrowOverlayState = {
  arrows: [],
  heapClip: null,
  stageClip: null,
};

export function MemoryStage({
  snapshot,
  layoutKey,
  stackPanePct: controlledStackPct,
  onStackPanePctChange,
  stackBlockSizes,
  onStackBlockSizesChange,
}: MemoryStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [hoveredHeapId, setHoveredHeapId] = useState<string | null>(null);
  const [pinnedHeapId, setPinnedHeapId] = useState<string | null>(null);
  const [internalStackPct, setInternalStackPct] = useState(46);
  const [isDraggingDivider, setIsDraggingDivider] = useState(false);
  const [overlay, setOverlay] = useState<ArrowOverlayState>(EMPTY_OVERLAY);
  const scrollRafRef = useRef<number>(0);

  const stackPanePct = controlledStackPct ?? internalStackPct;
  const updateStackPanePct = useCallback(
    (nextPct: number) => {
      if (onStackPanePctChange) {
        onStackPanePctChange(nextPct);
      } else {
        setInternalStackPct(nextPct);
      }
    },
    [onStackPanePctChange],
  );

  const activeHeapId = hoveredHeapId ?? pinnedHeapId;

  const computeArrows = useCallback(() => {
    const container = stageRef.current;
    if (!container || !snapshot) {
      setOverlay((prev) => (prev.arrows.length === 0 ? prev : EMPTY_OVERLAY));
      return;
    }

    const cRect = container.getBoundingClientRect();
    if (cRect.width === 0 || cRect.height === 0) {
      setOverlay((prev) => (prev.arrows.length === 0 ? prev : EMPTY_OVERLAY));
      return;
    }

    const changedVars = new Set(snapshot.changedVarKeys ?? []);
    const changedStatics = new Set(snapshot.changedStaticKeys ?? []);
    const changedHeaps = new Set(snapshot.changedHeapIds ?? []);

    const stackRect = container.querySelector('.stack-scroll')?.getBoundingClientRect();
    const heapRect = container.querySelector('.heap-scroll')?.getBoundingClientRect();

    const stackClipTop = stackRect ? Math.max(0, stackRect.top - cRect.top) : 0;
    const heapClip = heapRect
      ? {
          x: Math.max(0, heapRect.left - cRect.left),
          y: Math.max(0, heapRect.top - cRect.top),
          width: Math.max(0, heapRect.width),
          height: Math.max(0, heapRect.height),
        }
      : null;
    const stageClip = {
      x: 0,
      y: stackClipTop,
      width: Math.max(0, cRect.width),
      height: Math.max(0, cRect.height - stackClipTop),
    };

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

      if (
        ownerScroll &&
        (sRect.bottom <= ownerScroll.top + 4 ||
          sRect.top >= ownerScroll.bottom - 4 ||
          sRect.right <= ownerScroll.left + 4 ||
          sRect.left >= ownerScroll.right - 4)
      ) {
        return;
      }
      if (
        heapRect &&
        (tRect.bottom <= heapRect.top + 6 ||
          tRect.top >= heapRect.bottom - 6 ||
          tRect.right <= heapRect.left + 4 ||
          tRect.left >= heapRect.right - 4)
      ) {
        return;
      }

      let x1: number;
      let y1: number;
      let x2: number;
      let y2: number;
      let d: string;

      if (isFromStack && sRect.bottom < tRect.top - 8) {
        const heapLeft = heapRect ? heapRect.left - cRect.left : 0;
        const heapRight = heapRect ? heapRect.right - cRect.left : cRect.width;
        const heapTop = heapRect ? heapRect.top - cRect.top : 0;
        const heapBottom = heapRect ? heapRect.bottom - cRect.top : cRect.height;

        x1 = sRect.left + sRect.width / 2 - cRect.left;
        y1 = sRect.bottom - cRect.top + 1;

        const targetCenterX = tRect.left + tRect.width / 2 - cRect.left;
        x2 = Math.max(heapLeft + 10, Math.min(heapRight - 10, targetCenterX));
        y2 = Math.max(heapTop + 2, Math.min(heapBottom - 6, tRect.top - cRect.top - 2));

        const dy = Math.max(24, Math.abs(y2 - y1) * 0.45);
        d = `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`;
      } else {
        const heapTop = heapRect ? heapRect.top - cRect.top : 0;
        const heapBottom = heapRect ? heapRect.bottom - cRect.top : cRect.height;
        const rawMidY = tRect.top + Math.min(34, tRect.height / 2) - cRect.top;
        const targetMidY = Math.max(heapTop + 6, Math.min(heapBottom - 6, rawMidY));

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
          y2 = Math.max(heapTop + 2, tRect.top - cRect.top - 2);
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
        isFromStack,
        x1,
        y1,
        x2,
        y2,
      });
    });

    setOverlay({ arrows: nextArrows, heapClip, stageClip });
  }, [snapshot]);

  const triggerLayout = useCallback(() => {
    if (typeof requestAnimationFrame === 'undefined') {
      computeArrows();
      return;
    }
    if (scrollRafRef.current) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = 0;
      computeArrows();
    });
  }, [computeArrows]);

  const handleSelectHeap = useCallback((heapId: string) => {
    setPinnedHeapId((prev) => (prev === heapId ? null : heapId));
    const el = stageRef.current?.querySelector(`[data-heap-card="${CSS.escape(heapId)}"]`);
    if (el && typeof (el as HTMLElement).scrollIntoView === 'function') {
      try {
        (el as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      } catch {
        // Ignore in jsdom
      }
    }
  }, []);

  useLayoutEffect(() => {
    const container = stageRef.current;
    if (!container || !snapshot) {
      setOverlay(EMPTY_OVERLAY);
      return;
    }

    computeArrows();

    let rafId = 0;
    const start = performance.now();
    const pump = () => {
      computeArrows();
      if (performance.now() - start < 360) {
        rafId = requestAnimationFrame(pump);
      }
    };
    if (typeof requestAnimationFrame !== 'undefined') {
      rafId = requestAnimationFrame(pump);
    }

    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(triggerLayout);
      ro.observe(container);
      const stackScrollEl = container.querySelector('.stack-scroll');
      const heapScrollEl = container.querySelector('.heap-scroll');
      if (stackScrollEl) ro.observe(stackScrollEl);
      if (heapScrollEl) ro.observe(heapScrollEl);
    }
    window.addEventListener('resize', triggerLayout);
    return () => {
      if (rafId && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(rafId);
      }
      if (scrollRafRef.current && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = 0;
      }
      ro?.disconnect();
      window.removeEventListener('resize', triggerLayout);
    };
  }, [snapshot, layoutKey, stackBlockSizes, computeArrows, triggerLayout]);

  useEffect(() => {
    if (!isDraggingDivider) return;
    const onMove = (e: PointerEvent) => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect || rect.height <= 0) return;
      const pct = ((e.clientY - rect.top) / rect.height) * 100;
      updateStackPanePct(Math.max(20, Math.min(76, pct)));
      triggerLayout();
    };
    const onUp = () => setIsDraggingDivider(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDraggingDivider, triggerLayout, updateStackPanePct]);

  const stepIndex = snapshot?.stepIndex ?? 0;
  const callStack = snapshot?.callStack ?? [];
  const heap = snapshot?.heap ?? {};
  const heapOrder = snapshot?.heapOrder ?? [];
  const statics = snapshot?.statics ?? {};
  const edges = snapshot?.edges ?? [];

  return (
    <LayoutGroup id="jvm-memory">
      <div
        data-tour-id="memory"
        className={`h-full flex-1 min-h-0 flex flex-col overflow-hidden bg-surface/40 ${
          isDraggingDivider ? 'select-none cursor-row-resize' : ''
        }`}
      >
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

        <div
          ref={stageRef}
          className="viz-stage flex-1 min-h-0 relative grid overflow-hidden"
          style={{ ['--stack-pane-height' as string]: `${stackPanePct}%` }}
        >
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
            blockSizes={stackBlockSizes}
            onBlockSizesChange={onStackBlockSizesChange}
          />

          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize Call Stack and Heap panels"
            className={`stack-resizer h-[5px] cursor-row-resize bg-canvas border-y border-edge-subtle relative transition-colors ${
              isDraggingDivider ? 'is-active bg-brand/20 border-brand/45' : 'hover:bg-brand/15 hover:border-brand/40'
            }`}
            onPointerDown={(e) => {
              e.preventDefault();
              setIsDraggingDivider(true);
            }}
            onDoubleClick={() => updateStackPanePct(46)}
            title="Drag vertically to resize Stack & Heap · Double-click to reset"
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
              {overlay.heapClip && (
                <clipPath id="heap-scroll-clip">
                  <rect
                    x={overlay.heapClip.x}
                    y={overlay.heapClip.y}
                    width={overlay.heapClip.width}
                    height={overlay.heapClip.height}
                  />
                </clipPath>
              )}
              {overlay.stageClip && (
                <clipPath id="stack-stage-clip">
                  <rect
                    x={overlay.stageClip.x}
                    y={overlay.stageClip.y}
                    width={overlay.stageClip.width}
                    height={overlay.stageClip.height}
                  />
                </clipPath>
              )}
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
            {overlay.arrows.map((a) => {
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
              const clipAttr = a.isFromStack
                ? overlay.stageClip
                  ? 'url(#stack-stage-clip)'
                  : undefined
                : overlay.heapClip
                  ? 'url(#heap-scroll-clip)'
                  : undefined;

              return (
                <g key={a.id} clipPath={clipAttr}>
                  <motion.path
                    d={a.d}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={isHot ? 2.2 : a.isChanged ? 1.8 : 1.35}
                    strokeDasharray={isHot ? '7 4' : undefined}
                    initial={false}
                    animate={{
                      opacity,
                      strokeDashoffset: isHot ? [0, -22] : 0,
                    }}
                    transition={{
                      opacity: { duration: 0.14 },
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
                      transition={{ duration: 1.1, repeat: Infinity }}
                    />
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </LayoutGroup>
  );
}
