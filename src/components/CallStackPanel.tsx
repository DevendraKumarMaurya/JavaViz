import { useCallback, useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronRight, Layers, RotateCcw } from 'lucide-react';
import type { FieldSnapshot, HeapObject, StackFrameSnapshot } from '../engine';
import { STACK_BLOCK_LIMITS, type StackBlockSize } from '../utils/storage';
import { ValueBadge } from './ValueBadge';

interface CallStackPanelProps {
  stepIndex: number;
  callStack: StackFrameSnapshot[];
  statics: Record<string, Record<string, FieldSnapshot>>;
  heap: Record<string, HeapObject>;
  changedVarKeys: string[];
  changedStaticKeys: string[];
  activeHeapId: string | null;
  pinnedHeapId: string | null;
  onHoverHeap: (heapId: string | null) => void;
  onSelectHeap: (heapId: string) => void;
  onScrollLayoutChange: () => void;
  blockSizes?: Record<string, StackBlockSize>;
  onBlockSizesChange?: (next: Record<string, StackBlockSize>) => void;
}

interface ActiveBlockDrag {
  key: string;
  mode: 'width' | 'both';
  startX: number;
  startY: number;
  startWidth: number;
  startHeight: number;
}

function clampBlockDimension(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

interface StackBlockResizeHandlesProps {
  blockKey: string;
  blockLabel: string;
  allowHeight: boolean;
  isResizing: boolean;
  currentSize?: StackBlockSize;
  onStartDrag: (
    e: ReactPointerEvent<HTMLElement>,
    blockKey: string,
    mode: 'width' | 'both',
  ) => void;
  onResetBlock: (blockKey: string) => void;
}

function StackBlockResizeHandles({
  blockKey,
  blockLabel,
  allowHeight,
  isResizing,
  currentSize,
  onStartDrag,
  onResetBlock,
}: StackBlockResizeHandlesProps) {
  return (
    <>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${blockLabel} block width`}
        data-stack-resize="width"
        data-stack-block-handle={blockKey}
        className={`absolute top-1.5 bottom-2.5 right-0 w-2 cursor-ew-resize z-15 group/wresize flex items-center justify-center touch-none`}
        onPointerDown={(e) => onStartDrag(e, blockKey, 'width')}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onResetBlock(blockKey);
        }}
        title="Drag horizontally to resize block width · Double-click to reset"
      >
        <span
          className={`w-[2px] h-5 rounded-full transition-colors ${
            isResizing
              ? 'bg-violet-400'
              : 'bg-edge-strong/35 group-hover/wresize:bg-violet-400/90'
          }`}
        />
      </div>

      {allowHeight && (
        <div
          aria-label={`Resize ${blockLabel} block size`}
          data-stack-resize="both"
          data-stack-block-corner={blockKey}
          className={`absolute bottom-0 right-0 w-3.5 h-3.5 cursor-nwse-resize z-20 flex items-end justify-end p-[2px] touch-none transition-opacity ${
            isResizing ? 'opacity-100 text-violet-400' : 'opacity-45 hover:opacity-100 text-ink-faint hover:text-violet-400'
          }`}
          onPointerDown={(e) => onStartDrag(e, blockKey, 'both')}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onResetBlock(blockKey);
          }}
          title="Drag corner to resize width & height · Double-click to reset"
        >
          <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true">
            <path d="M7 2.5L2.5 7M7 5.5L5.5 7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {isResizing && currentSize && (
        <span className="pointer-events-none absolute bottom-1 right-4 z-25 rounded px-1.5 py-0.5 bg-panel/95 border border-violet-400/45 text-violet-300 font-mono text-[9.5px] shadow-sm">
          {currentSize.height !== undefined
            ? `${currentSize.width}×${currentSize.height}px`
            : `${currentSize.width}px`}
        </span>
      )}
    </>
  );
}

export function CallStackPanel({
  stepIndex,
  callStack,
  statics,
  heap,
  changedVarKeys,
  changedStaticKeys,
  activeHeapId,
  pinnedHeapId,
  onHoverHeap,
  onSelectHeap,
  onScrollLayoutChange,
  blockSizes: controlledBlockSizes,
  onBlockSizesChange,
}: CallStackPanelProps) {
  const [collapsedFrames, setCollapsedFrames] = useState<Record<string, boolean>>({});
  const [internalBlockSizes, setInternalBlockSizes] = useState<Record<string, StackBlockSize>>({});
  const [activeDrag, setActiveDrag] = useState<ActiveBlockDrag | null>(null);

  const resolvedBlockSizes = controlledBlockSizes ?? internalBlockSizes;
  const updateBlockSizes = useCallback(
    (
      updater:
        | Record<string, StackBlockSize>
        | ((prev: Record<string, StackBlockSize>) => Record<string, StackBlockSize>),
    ) => {
      if (onBlockSizesChange) {
        const next = typeof updater === 'function' ? updater(resolvedBlockSizes) : updater;
        onBlockSizesChange(next);
      } else {
        setInternalBlockSizes((prev) =>
          typeof updater === 'function' ? updater(prev) : updater,
        );
      }
    },
    [onBlockSizesChange, resolvedBlockSizes],
  );

  const changedVarSet = new Set(changedVarKeys);
  const changedStaticSet = new Set(changedStaticKeys);
  const framesTopDown = [...callStack].reverse();
  const staticClasses = Object.entries(statics).filter(
    ([, fields]) => Object.keys(fields).length > 0,
  );
  const hasCustomSizes = Object.keys(resolvedBlockSizes).length > 0;

  const toggleCollapse = (frameId: string) => {
    setCollapsedFrames((prev) => ({ ...prev, [frameId]: !prev[frameId] }));
    setTimeout(onScrollLayoutChange, 180);
  };

  const handleResetBlock = useCallback(
    (blockKey: string) => {
      updateBlockSizes((prev) => {
        if (!(blockKey in prev)) return prev;
        const next = { ...prev };
        delete next[blockKey];
        return next;
      });
      setTimeout(onScrollLayoutChange, 40);
    },
    [onScrollLayoutChange, updateBlockSizes],
  );

  const handleResetAllSizes = useCallback(() => {
    updateBlockSizes({});
    setTimeout(onScrollLayoutChange, 40);
  }, [onScrollLayoutChange, updateBlockSizes]);

  const handleStartDrag = useCallback(
    (
      e: ReactPointerEvent<HTMLElement>,
      blockKey: string,
      mode: 'width' | 'both',
    ) => {
      e.preventDefault();
      e.stopPropagation();

      const blockEl = (e.currentTarget as HTMLElement).closest(
        '[data-stack-block]',
      ) as HTMLElement | null;
      const rect = blockEl?.getBoundingClientRect();
      const saved = resolvedBlockSizes[blockKey];
      const startWidth =
        rect && rect.width > 0
          ? Math.round(rect.width)
          : saved?.width ?? STACK_BLOCK_LIMITS.defaultWidth;
      const startHeight =
        rect && rect.height > 0
          ? Math.round(rect.height)
          : saved?.height ?? 140;

      setActiveDrag({
        key: blockKey,
        mode,
        startX: e.clientX,
        startY: e.clientY,
        startWidth,
        startHeight,
      });
    },
    [resolvedBlockSizes],
  );

  useEffect(() => {
    if (!activeDrag) return;
    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - activeDrag.startX;
      const dy = e.clientY - activeDrag.startY;
      const nextWidth = clampBlockDimension(
        activeDrag.startWidth + dx,
        STACK_BLOCK_LIMITS.minWidth,
        STACK_BLOCK_LIMITS.maxWidth,
      );

      updateBlockSizes((prev) => {
        const current = prev[activeDrag.key];
        if (activeDrag.mode === 'both') {
          const nextHeight = clampBlockDimension(
            activeDrag.startHeight + dy,
            STACK_BLOCK_LIMITS.minHeight,
            STACK_BLOCK_LIMITS.maxHeight,
          );
          return {
            ...prev,
            [activeDrag.key]: { width: nextWidth, height: nextHeight },
          };
        }
        return {
          ...prev,
          [activeDrag.key]:
            current?.height !== undefined
              ? { width: nextWidth, height: current.height }
              : { width: nextWidth },
        };
      });
      onScrollLayoutChange();
    };
    const onUp = () => {
      setActiveDrag(null);
      onScrollLayoutChange();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [activeDrag, onScrollLayoutChange, updateBlockSizes]);

  const getBlockStyle = (blockKey: string, allowHeight: boolean) => {
    const custom = resolvedBlockSizes[blockKey];
    const width = custom?.width ?? STACK_BLOCK_LIMITS.defaultWidth;
    const height = allowHeight ? custom?.height : undefined;
    return {
      width: `${width}px`,
      maxWidth: '100%',
      ...(height !== undefined ? { height: `${height}px` } : {}),
    };
  };

  return (
    <section
      className={`flex flex-col h-full min-h-0 overflow-hidden bg-transparent ${
        activeDrag
          ? activeDrag.mode === 'both'
            ? 'select-none cursor-nwse-resize'
            : 'select-none cursor-ew-resize'
          : ''
      }`}
      aria-label="Call Stack and Variables"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-[11px] font-semibold text-ink-muted shrink-0">
        <span className="flex items-center gap-1.5 text-ink-muted uppercase tracking-[0.06em] font-mono text-[10.5px]">
          <Layers size={12} className="text-sky-400/80" />
          <span>Call Stack</span>
          <span className="font-normal lowercase tracking-normal text-ink-faint ml-1">
            {callStack.length} {callStack.length === 1 ? 'frame' : 'frames'}
          </span>
        </span>

        {hasCustomSizes && (
          <motion.button
            type="button"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] border border-edge-subtle bg-panel text-ink-muted hover:text-ink hover:border-edge-strong text-[10.5px] font-medium cursor-pointer"
            initial={{ scale: 0.88, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            onClick={handleResetAllSizes}
            title="Restore default fixed widths for all Call Stack blocks"
          >
            <RotateCcw size={10} />
            <span>Reset Sizes</span>
          </motion.button>
        )}
      </div>

      <div
        className="stack-scroll flex-1 min-h-0 overflow-auto overscroll-contain px-3 pb-3 pt-0.5 flex flex-wrap items-start content-start gap-2.5"
        onScroll={onScrollLayoutChange}
      >
        {framesTopDown.length === 0 ? (
          <div className="w-full p-4 text-center text-ink-faint text-[12px] border border-dashed border-edge-subtle rounded-lg">
            Run a Java program to inspect stack frames and local variables.
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {framesTopDown.map((frame, revIdx) => {
              const isActive = revIdx === 0;
              const frameDepthNumber = callStack.length - revIdx;
              const isCollapsed = !isActive && Boolean(collapsedFrames[frame.id]);
              const isResizing = activeDrag?.key === frame.id;
              const customSize = resolvedBlockSizes[frame.id];
              const hasCustomHeight = !isCollapsed && customSize?.height !== undefined;
              const allVars = frame.scopes.flatMap((scope, sIdx) =>
                scope.variables.map((v) => ({
                  scopeIdx: sIdx,
                  scopeLabel:
                    scope.kind === 'loop'
                      ? 'loop'
                      : scope.kind === 'catch'
                        ? 'catch'
                        : undefined,
                  v,
                })),
              );

              return (
                <motion.div
                  key={frame.id}
                  layout={activeDrag === null}
                  data-stack-block={frame.id}
                  style={getBlockStyle(frame.id, !isCollapsed)}
                  className={`relative shrink-0 rounded-[8px] border overflow-hidden flex flex-col transition-[border-color,box-shadow] duration-150 ${
                    isResizing ? 'ring-1 ring-violet-400/50 ' : ''
                  }${
                    isActive
                      ? 'bg-panel border-violet-500/35 shadow-[0_6px_20px_rgba(0,0,0,0.3)]'
                      : 'bg-surface border-edge-subtle opacity-85 hover:opacity-100'
                  }`}
                  initial={{ opacity: 0, y: -12, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.96 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                  onLayoutAnimationComplete={onScrollLayoutChange}
                >
                  <div
                    className={`flex items-center justify-between gap-2 px-3 pr-4 py-1.5 border-b border-edge-subtle/80 shrink-0 ${
                      !isActive ? 'cursor-pointer bg-panel/60' : 'cursor-default bg-card/70'
                    }`}
                    onClick={() => {
                      if (!isActive) toggleCollapse(frame.id);
                    }}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-[2px] h-3.5 rounded-full shrink-0 ${
                          isActive ? 'bg-violet-400' : 'bg-edge-strong'
                        }`}
                      />
                      {!isActive && (
                        <span className="text-ink-faint inline-flex shrink-0">
                          {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                        </span>
                      )}
                      <span
                        className="font-mono text-[11.5px] font-semibold text-ink truncate"
                        title={`${frame.className}.${frame.signature}`}
                      >
                        {frame.signature}
                      </span>
                      <span className="font-mono text-[10px] text-ink-faint truncate hidden sm:inline">
                        {frame.className}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {frame.callSite && (
                        <span className="font-mono text-[10px] text-ink-faint">
                          L{frame.callSite.startLine}
                        </span>
                      )}
                      <span
                        className={`font-mono text-[10.5px] ${
                          isActive ? 'text-ink-muted font-semibold' : 'text-ink-faint'
                        }`}
                      >
                        #{frameDepthNumber}
                      </span>
                    </div>
                  </div>

                  <AnimatePresence initial={false}>
                    {frame.returnValue && (
                      <motion.div
                        key="ret-banner"
                        className="px-3 pr-4 py-1.5 bg-emerald-500/10 border-b border-emerald-500/20 text-emerald-300 font-mono text-[11px] flex items-center justify-between shrink-0"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.16 }}
                      >
                        <span className="uppercase text-[10px] tracking-wider font-semibold">
                          return
                        </span>
                        <ValueBadge
                          value={frame.returnValue}
                          heap={heap}
                          activeHeapId={activeHeapId}
                          pinnedHeapId={pinnedHeapId}
                          onHoverHeap={onHoverHeap}
                          onSelectHeap={onSelectHeap}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <AnimatePresence initial={false}>
                    {!isCollapsed && (
                      <motion.div
                        key="vars"
                        className={`p-2 pr-3 flex flex-col gap-1 ${
                          hasCustomHeight ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain' : ''
                        }`}
                        onScroll={hasCustomHeight ? onScrollLayoutChange : undefined}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.16 }}
                      >
                        {frame.thisRef && (
                          <div
                            className={`relative shrink-0 overflow-hidden flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 py-1 rounded-[6px] font-mono text-[11.5px] border transition-[background-color,border-color] duration-150 ${
                              activeHeapId === frame.thisRef
                                ? 'border-violet-400/60 bg-violet-500/12'
                                : 'bg-surface/50 border-transparent'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[10.5px] text-ink-faint w-11 truncate shrink-0">
                                this
                              </span>
                              <span className="text-ink font-medium truncate">
                                {frame.className}
                              </span>
                            </div>
                            <ValueBadge
                              value={{ kind: 'ref', heapId: frame.thisRef }}
                              heap={heap}
                              sourceId={`${frame.id}:this`}
                              activeHeapId={activeHeapId}
                              pinnedHeapId={pinnedHeapId}
                              onHoverHeap={onHoverHeap}
                              onSelectHeap={onSelectHeap}
                            />
                          </div>
                        )}

                        {allVars.length === 0 && !frame.thisRef ? (
                          <div className="text-[11px] text-ink-faint px-2 py-0.5 italic">
                            No local variables in scope
                          </div>
                        ) : (
                          allVars.map(({ scopeIdx, scopeLabel, v }) => {
                            const varKey = `${frame.id}:${scopeIdx}:${v.name}`;
                            const isChanged = changedVarSet.has(varKey);
                            const isHighlighted =
                              v.value.kind === 'ref' && activeHeapId === v.value.heapId;

                            return (
                              <motion.div
                                key={varKey}
                                layout={activeDrag === null}
                                className={`relative shrink-0 overflow-hidden flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 py-1 rounded-[6px] font-mono text-[11.5px] border transition-[background-color,border-color] duration-150 ${
                                  isHighlighted
                                    ? 'border-violet-400/60 bg-violet-500/12'
                                    : isChanged
                                      ? 'bg-card/90 border-edge-subtle'
                                      : 'bg-surface/40 border-transparent'
                                }`}
                                initial={{ opacity: 0, x: -8 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ duration: 0.16 }}
                              >
                                {isChanged && (
                                  <motion.div
                                    key={`vflash-${stepIndex}-${varKey}`}
                                    className="absolute inset-0 rounded-[6px] bg-gradient-to-r from-amber-400/18 to-violet-400/10 pointer-events-none"
                                    initial={{ opacity: 0.9, scaleX: 0.94 }}
                                    animate={{ opacity: 0, scaleX: 1 }}
                                    transition={{ duration: 0.65, ease: 'easeOut' }}
                                  />
                                )}
                                <div className="flex items-center flex-wrap gap-x-2 gap-y-1 min-w-0">
                                  <span
                                    className="text-[10.5px] text-ink-faint max-w-[74px] truncate shrink-0"
                                    title={v.declaredType}
                                  >
                                    {v.declaredType}
                                  </span>
                                  <span className="text-ink font-medium truncate">{v.name}</span>
                                  {scopeLabel && (
                                    <span className="text-[9.5px] text-ink-faint border border-edge-subtle rounded px-1">
                                      {scopeLabel}
                                    </span>
                                  )}
                                  <ValueBadge
                                    value={v.value}
                                    heap={heap}
                                    sourceId={varKey}
                                    activeHeapId={activeHeapId}
                                    pinnedHeapId={pinnedHeapId}
                                    onHoverHeap={onHoverHeap}
                                    onSelectHeap={onSelectHeap}
                                  />
                                </div>

                                {isChanged && (
                                  <span className="text-[10px] font-mono text-amber-300/85 shrink-0">
                                    changed
                                  </span>
                                )}
                              </motion.div>
                            );
                          })
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <StackBlockResizeHandles
                    blockKey={frame.id}
                    blockLabel={frame.signature}
                    allowHeight={!isCollapsed}
                    isResizing={isResizing}
                    currentSize={customSize}
                    onStartDrag={handleStartDrag}
                    onResetBlock={handleResetBlock}
                  />
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}

        {staticClasses.length > 0 && (
          <motion.div
            layout={activeDrag === null}
            data-stack-block="static-class-area"
            style={getBlockStyle('static-class-area', true)}
            className={`relative shrink-0 rounded-[8px] bg-panel border overflow-hidden flex flex-col transition-[border-color,box-shadow] duration-150 ${
              activeDrag?.key === 'static-class-area'
                ? 'border-violet-400/60 ring-1 ring-violet-400/50'
                : 'border-edge-subtle'
            }`}
          >
            <div className="flex items-center justify-between gap-2 px-3 pr-4 py-1.5 bg-card/70 border-b border-edge-subtle/80 shrink-0">
              <span className="font-mono text-[11px] font-semibold text-ink-muted uppercase tracking-[0.05em]">
                Static Class Area
              </span>
              <span className="font-mono text-[10px] text-ink-faint">
                {staticClasses.length}
              </span>
            </div>
            <div
              className={`p-2 pr-3 flex flex-col gap-1 ${
                resolvedBlockSizes['static-class-area']?.height !== undefined
                  ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain'
                  : ''
              }`}
              onScroll={
                resolvedBlockSizes['static-class-area']?.height !== undefined
                  ? onScrollLayoutChange
                  : undefined
              }
            >
              {staticClasses.map(([clsName, fields]) =>
                Object.values(fields).map((field) => {
                  const skey = `${clsName}:${field.name}`;
                  const isChanged = changedStaticSet.has(skey);
                  return (
                    <div
                      key={skey}
                      className={`relative shrink-0 overflow-hidden flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 py-1 rounded-[6px] font-mono text-[11.5px] border ${
                        isChanged
                          ? 'bg-card/90 border-edge-subtle'
                          : 'bg-surface/40 border-transparent'
                      }`}
                    >
                      {isChanged && (
                        <motion.div
                          key={`sflash-${stepIndex}-${skey}`}
                          className="absolute inset-0 rounded-[6px] bg-gradient-to-r from-amber-400/18 to-violet-400/10 pointer-events-none"
                          initial={{ opacity: 0.9 }}
                          animate={{ opacity: 0 }}
                          transition={{ duration: 0.65 }}
                        />
                      )}
                      <div className="flex items-center flex-wrap gap-x-2 gap-y-1 min-w-0">
                        <span className="text-[10.5px] text-ink-faint max-w-[96px] truncate shrink-0">
                          static {field.declaredType}
                        </span>
                        <span className="text-ink font-medium truncate">
                          {clsName}.{field.name}
                        </span>
                        <ValueBadge
                          value={field.value}
                          heap={heap}
                          sourceId={`static:${skey}`}
                          activeHeapId={activeHeapId}
                          pinnedHeapId={pinnedHeapId}
                          onHoverHeap={onHoverHeap}
                          onSelectHeap={onSelectHeap}
                        />
                      </div>
                      {isChanged && (
                        <span className="text-[10px] font-mono text-amber-300/85 shrink-0">
                          changed
                        </span>
                      )}
                    </div>
                  );
                }),
              )}
            </div>

            <StackBlockResizeHandles
              blockKey="static-class-area"
              blockLabel="Static Class Area"
              allowHeight
              isResizing={activeDrag?.key === 'static-class-area'}
              currentSize={resolvedBlockSizes['static-class-area']}
              onStartDrag={handleStartDrag}
              onResetBlock={handleResetBlock}
            />
          </motion.div>
        )}
      </div>
    </section>
  );
}
