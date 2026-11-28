import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Box, GripHorizontal, PinOff, RotateCcw } from 'lucide-react';
import type { HeapObject, MemoryEdge } from '../engine';
import { ValueBadge } from './ValueBadge';

interface HeapMemoryViewProps {
  stepIndex: number;
  heap: Record<string, HeapObject>;
  heapOrder: string[];
  edges: MemoryEdge[];
  changedHeapIds: string[];
  activeHeapId: string | null;
  pinnedHeapId: string | null;
  onHoverHeap: (heapId: string | null) => void;
  onPinHeap: (heapId: string | null) => void;
  onScrollLayoutChange: () => void;
}

export function HeapMemoryView({
  stepIndex,
  heap,
  heapOrder,
  edges,
  changedHeapIds,
  activeHeapId,
  pinnedHeapId,
  onHoverHeap,
  onPinHeap,
  onScrollLayoutChange,
}: HeapMemoryViewProps) {
  const [showAllStrings, setShowAllStrings] = useState(false);
  const [dragResetKey, setDragResetKey] = useState(0);
  const [hasDraggedCards, setHasDraggedCards] = useState(false);
  const heapScrollRef = useRef<HTMLDivElement>(null);
  const changedSet = useMemo(() => new Set(changedHeapIds), [changedHeapIds]);

  const refCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of edges) {
      counts.set(e.toHeapId, (counts.get(e.toHeapId) ?? 0) + 1);
    }
    return counts;
  }, [edges]);

  const visibleHeapObjects = useMemo(() => {
    const list: HeapObject[] = [];
    for (const id of heapOrder) {
      const obj = heap[id];
      if (!obj) continue;
      if (obj.kind === 'array' && obj.className === 'String[]' && (obj.elements?.length ?? 0) === 0 && id === '#1') {
        const refs = refCounts.get(id) ?? 0;
        if (refs <= 1 && !showAllStrings) continue;
      }
      if (obj.kind === 'string') {
        const refs = refCounts.get(id) ?? 0;
        if (showAllStrings || refs >= 1) {
          list.push(obj);
        }
        continue;
      }
      list.push(obj);
    }
    return list;
  }, [heap, heapOrder, refCounts, showAllStrings]);

  const connectedIds = useMemo(() => {
    if (!activeHeapId) return null;
    const set = new Set<string>([activeHeapId]);
    for (const e of edges) {
      if (e.toHeapId === activeHeapId) {
        const ownerHeap = e.fromId.split('.')[0].split('[')[0];
        if (ownerHeap.startsWith('#')) set.add(ownerHeap);
      }
      const ownerHeap = e.fromId.split('.')[0].split('[')[0];
      if (ownerHeap === activeHeapId) set.add(e.toHeapId);
    }
    return set;
  }, [activeHeapId, edges]);

  const handleResetLayout = () => {
    setDragResetKey((k) => k + 1);
    setHasDraggedCards(false);
    setTimeout(onScrollLayoutChange, 60);
  };

  return (
    <section
      className="flex flex-col h-full min-h-0 overflow-hidden bg-transparent"
      aria-label="JVM Heap Memory"
      onClick={() => {
        if (pinnedHeapId) onPinHeap(null);
      }}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-[11px] font-semibold text-ink-muted shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex items-center gap-1.5 text-ink-muted uppercase tracking-[0.06em] font-mono text-[10.5px]">
            <Box size={12} className="text-emerald-400/80" />
            <span>Heap</span>
            <span className="font-normal lowercase tracking-normal text-ink-faint ml-1">
              {visibleHeapObjects.length} {visibleHeapObjects.length === 1 ? 'object' : 'objects'}
            </span>
          </span>
          {pinnedHeapId && (
            <motion.button
              type="button"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] border border-sky-400/50 bg-sky-400/12 text-sky-300 text-[10px] font-mono font-semibold cursor-pointer"
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              onClick={(e) => {
                e.stopPropagation();
                onPinHeap(null);
              }}
              title="Clear pinned object focus"
            >
              <PinOff size={10} />
              <span>Focused {pinnedHeapId}</span>
            </motion.button>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {hasDraggedCards && (
            <motion.button
              type="button"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] border border-edge-subtle bg-panel text-ink-muted hover:text-ink hover:border-edge-strong text-[10.5px] font-medium cursor-pointer"
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              onClick={(e) => {
                e.stopPropagation();
                handleResetLayout();
              }}
              title="Snap dragged cards back to grid"
            >
              <RotateCcw size={10} />
              <span>Reset Layout</span>
            </motion.button>
          )}
          <label
            className="inline-flex items-center gap-1.5 text-[10.5px] text-ink-faint hover:text-ink-muted cursor-pointer"
            onClick={(e) => e.stopPropagation()}
            title="Show interned and unreferenced temporary strings (such as print formatting)"
          >
            <input
              type="checkbox"
              checked={showAllStrings}
              onChange={(e) => setShowAllStrings(e.target.checked)}
              className="accent-violet-500 rounded"
            />
            String Pool
          </label>
        </div>
      </div>

      <div ref={heapScrollRef} className="heap-scroll flex-1 min-h-0 overflow-auto overscroll-contain px-3 pb-2.5 pt-0.5 flex flex-col justify-between gap-3" onScroll={onScrollLayoutChange}>
        {visibleHeapObjects.length === 0 ? (
          <div className="p-4 text-center text-ink-faint text-[12px] border border-dashed border-edge-subtle rounded-lg shrink-0">
            No objects allocated on the JVM heap yet. Objects, arrays, lists, and maps appear here when created with <code>new</code> or literals.
          </div>
        ) : (
          <div className="flex flex-wrap items-start content-start gap-4 shrink-0">
            <AnimatePresence initial={false}>
              {visibleHeapObjects.map((obj) => {
                const isChanged = changedSet.has(obj.id);
                const isHighlighted = connectedIds ? connectedIds.has(obj.id) : false;
                const isDimmed = connectedIds ? !connectedIds.has(obj.id) : false;
                const isPinned = pinnedHeapId === obj.id;

                return (
                  <motion.div
                    key={`${obj.id}-${dragResetKey}`}
                    layout
                    drag
                    dragConstraints={heapScrollRef}
                    dragElastic={0.08}
                    dragMomentum={false}
                    whileDrag={{
                      scale: 1.03,
                      zIndex: 30,
                      boxShadow: '0 16px 36px rgba(0, 0, 0, 0.55)',
                      cursor: 'grabbing',
                    }}
                    initial={{ opacity: 0, scale: 0.86, y: 12 }}
                    animate={{
                      opacity: isDimmed ? 0.42 : 1,
                      scale: 1,
                      y: 0,
                    }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 25 }}
                    onDrag={() => {
                      if (!hasDraggedCards) setHasDraggedCards(true);
                      onScrollLayoutChange();
                    }}
                    onDragEnd={() => {
                      setTimeout(onScrollLayoutChange, 40);
                    }}
                    onLayoutAnimationComplete={onScrollLayoutChange}
                    data-heap-card={obj.id}
                    className={`relative shrink-0 min-w-[175px] max-w-[320px] rounded-[9px] bg-panel border overflow-hidden transition-[border-color,box-shadow] duration-150 ${
                      isPinned
                        ? 'border-sky-400 shadow-[0_0_0_2px_rgba(56,189,248,0.28),0_12px_28px_rgba(56,189,248,0.14)]'
                        : isHighlighted
                          ? 'border-violet-400 shadow-[0_0_0_2px_rgba(139,92,246,0.28),0_10px_24px_rgba(139,92,246,0.14)]'
                          : isChanged
                            ? 'border-amber-400/70 shadow-[0_0_0_1px_rgba(251,191,36,0.2),0_8px_20px_rgba(251,191,36,0.08)]'
                            : 'border-edge-subtle'
                    }`}
                    onMouseEnter={() => onHoverHeap(obj.id)}
                    onMouseLeave={() => onHoverHeap(null)}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPinHeap(isPinned ? null : obj.id);
                    }}
                    title="Drag card to arrange · Click to focus/pin references"
                  >
                    {isChanged && (
                      <motion.div
                        key={`hflash-${stepIndex}-${obj.id}`}
                        className="absolute inset-0 rounded-[9px] border-2 border-amber-400/80 shadow-[inset_0_0_16px_rgba(251,191,36,0.14)] pointer-events-none z-[4]"
                        initial={{ opacity: 0.95 }}
                        animate={{ opacity: 0 }}
                        transition={{ duration: 0.72, ease: 'easeOut' }}
                      />
                    )}

                    <div
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 border-b cursor-grab ${
                        isChanged ? 'bg-amber-500/8 border-amber-500/25' : 'bg-card/80 border-edge-subtle'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <GripHorizontal size={11} className="text-ink-faint/70 shrink-0" />
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            isChanged ? 'bg-amber-400' : isHighlighted ? 'bg-violet-400' : 'bg-emerald-400'
                          }`}
                        />
                        <span className="font-mono text-[11.5px] font-semibold text-ink truncate">
                          {obj.className}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-violet-300 shrink-0">
                          {obj.id}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {obj.kind === 'string' && (
                          <span className="font-mono text-[9.5px] px-1.5 py-0.5 rounded bg-surface text-ink-faint border border-edge-subtle">
                            {obj.isInternedString ? 'pool' : 'heap'}
                          </span>
                        )}
                        {isChanged && (
                          <motion.span
                            key={`badge-${stepIndex}-${obj.id}`}
                            className="text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/35"
                            initial={{ scale: 0.7, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ type: 'spring', stiffness: 500, damping: 22 }}
                          >
                            {obj.createdAtStep === stepIndex ? 'NEW' : 'CHANGED'}
                          </motion.span>
                        )}
                      </div>
                    </div>

                    <div className="p-2 px-2.5">
                      {obj.kind === 'string' || obj.kind === 'builder' ? (
                        <div className="font-mono text-[12px] text-emerald-300 break-words">
                          "{obj.stringValue ?? ''}"
                        </div>
                      ) : obj.kind === 'lambda' ? (
                        <div className="font-mono text-[11.5px] text-sky-300">{obj.lambdaSignature}</div>
                      ) : obj.kind === 'enum' ? (
                        <div className="font-mono text-[11.5px] text-amber-300">
                          {obj.className}.{obj.enumConstant}
                        </div>
                      ) : obj.kind === 'scanner' ? (
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-3 font-mono text-[11px]">
                            <span className="text-ink-faint">source</span>
                            <span className="inline-flex px-1.5 py-0.5 rounded-[5px] font-mono text-[11px] font-medium bg-[#181822] border border-edge-subtle text-sky-300">
                              {obj.scannerState?.source ?? 'System.in'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3 font-mono text-[11px]">
                            <span className="text-ink-faint">cursor</span>
                            <span className="inline-flex px-1.5 py-0.5 rounded-[5px] font-mono text-[11px] font-medium bg-[#181822] border border-edge-subtle text-sky-300">
                              pos {obj.scannerState?.position ?? 0}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3 font-mono text-[11px]">
                            <span className="text-ink-faint">buffer</span>
                            <span
                              className="inline-flex px-1.5 py-0.5 rounded-[5px] font-mono text-[11px] font-medium bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 max-w-[160px] truncate"
                              title={obj.scannerState?.remainingPreview ?? ''}
                            >
                              {obj.scannerState?.closed
                                ? '<closed>'
                                : obj.scannerState?.remainingPreview
                                  ? JSON.stringify(obj.scannerState.remainingPreview)
                                  : '<empty>'}
                            </span>
                          </div>
                        </div>
                      ) : obj.kind === 'array' ||
                        obj.kind === 'list' ||
                        obj.kind === 'stack' ||
                        obj.kind === 'queue' ||
                        obj.kind === 'set' ? (
                        <div className="flex flex-wrap gap-1.5">
                          {(obj.elements ?? []).length === 0 ? (
                            <span className="text-[11px] text-ink-faint font-mono">[empty]</span>
                          ) : (
                            <AnimatePresence initial={false}>
                              {(obj.elements ?? []).map((el, idx) => (
                                <motion.div
                                  key={idx}
                                  layout
                                  className="min-w-[44px] rounded-[6px] bg-surface border border-edge-subtle px-1.5 py-1 flex flex-col items-center gap-0.5"
                                  initial={{ opacity: 0, scale: 0.8 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  exit={{ opacity: 0, scale: 0.8 }}
                                  transition={{ duration: 0.16 }}
                                >
                                  <span className="font-mono text-[9.5px] text-ink-faint">
                                    {obj.kind === 'stack' && idx === (obj.elements?.length ?? 0) - 1
                                      ? `[${idx}] top`
                                      : `[${idx}]`}
                                  </span>
                                  <ValueBadge
                                    value={el}
                                    heap={heap}
                                    sourceId={`${obj.id}[${idx}]`}
                                    activeHeapId={activeHeapId}
                                    pinnedHeapId={pinnedHeapId}
                                    onHoverHeap={onHoverHeap}
                                    onSelectHeap={(id) => onPinHeap(pinnedHeapId === id ? null : id)}
                                  />
                                </motion.div>
                              ))}
                            </AnimatePresence>
                          )}
                        </div>
                      ) : obj.kind === 'map' ? (
                        <div className="flex flex-col gap-1.5">
                          {(obj.entries ?? []).length === 0 ? (
                            <span className="text-[11px] text-ink-faint font-mono">{'{}'} (empty)</span>
                          ) : (
                            (obj.entries ?? []).map((entry, idx) => (
                              <div key={idx} className="flex items-center justify-between gap-2 font-mono text-[11px]">
                                <ValueBadge
                                  value={entry.key}
                                  heap={heap}
                                  sourceId={`${obj.id}.key[${idx}]`}
                                  activeHeapId={activeHeapId}
                                  pinnedHeapId={pinnedHeapId}
                                  onHoverHeap={onHoverHeap}
                                  onSelectHeap={(id) => onPinHeap(pinnedHeapId === id ? null : id)}
                                />
                                <span className="text-ink-faint">→</span>
                                <ValueBadge
                                  value={entry.value}
                                  heap={heap}
                                  sourceId={`${obj.id}.val[${idx}]`}
                                  activeHeapId={activeHeapId}
                                  pinnedHeapId={pinnedHeapId}
                                  onHoverHeap={onHoverHeap}
                                  onSelectHeap={(id) => onPinHeap(pinnedHeapId === id ? null : id)}
                                />
                              </div>
                            ))
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col divide-y divide-edge-subtle/60">
                          {(obj.fieldOrder ?? Object.keys(obj.fields ?? {})).length === 0 ? (
                            <span className="text-[11px] text-ink-faint font-mono">no instance fields</span>
                          ) : (
                            (obj.fieldOrder ?? Object.keys(obj.fields ?? {})).map((fName) => {
                              const field = obj.fields?.[fName];
                              if (!field) return null;
                              return (
                                <div key={fName} className="flex items-center justify-between gap-3 py-1 first:pt-0 last:pb-0 font-mono text-[11px]">
                                  <span className="text-ink-faint truncate">
                                    {field.name}
                                  </span>
                                  <ValueBadge
                                    value={field.value}
                                    heap={heap}
                                    sourceId={`${obj.id}.${fName}`}
                                    activeHeapId={activeHeapId}
                                    pinnedHeapId={pinnedHeapId}
                                    onHoverHeap={onHoverHeap}
                                    onSelectHeap={(id) => onPinHeap(pinnedHeapId === id ? null : id)}
                                  />
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}

        {visibleHeapObjects.length > 0 && (
          <div className="flex items-center justify-center gap-5 pt-1 text-[10.5px] font-mono text-ink-faint shrink-0">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-3 h-[1.5px] bg-violet-400/80" />
              <span>object reference</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-3 h-[1.5px] bg-amber-400/90" />
              <span>newly updated reference</span>
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
