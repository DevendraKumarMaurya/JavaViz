import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronRight, Layers } from 'lucide-react';
import type { FieldSnapshot, HeapObject, StackFrameSnapshot } from '../engine';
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
}: CallStackPanelProps) {
  const [collapsedFrames, setCollapsedFrames] = useState<Record<string, boolean>>({});
  const changedVarSet = new Set(changedVarKeys);
  const changedStaticSet = new Set(changedStaticKeys);
  const framesTopDown = [...callStack].reverse();
  const staticClasses = Object.entries(statics).filter(([, fields]) => Object.keys(fields).length > 0);

  const toggleCollapse = (frameId: string) => {
    setCollapsedFrames((prev) => ({ ...prev, [frameId]: !prev[frameId] }));
    setTimeout(onScrollLayoutChange, 180);
  };

  return (
    <section
      className="flex flex-col h-full min-h-0 overflow-hidden bg-transparent"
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
      </div>

      <div className="stack-scroll flex-1 min-h-0 overflow-auto overscroll-contain px-3 pb-3 pt-0.5 flex flex-col gap-2" onScroll={onScrollLayoutChange}>
        {framesTopDown.length === 0 ? (
          <div className="p-4 text-center text-ink-faint text-[12px] border border-dashed border-edge-subtle rounded-lg">
            Run a Java program to inspect stack frames and local variables.
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {framesTopDown.map((frame, revIdx) => {
              const isActive = revIdx === 0;
              const frameDepthNumber = callStack.length - revIdx;
              const isCollapsed = !isActive && Boolean(collapsedFrames[frame.id]);
              const allVars = frame.scopes.flatMap((scope, sIdx) =>
                scope.variables.map((v) => ({
                  scopeIdx: sIdx,
                  scopeLabel: scope.kind === 'loop' ? 'loop' : scope.kind === 'catch' ? 'catch' : undefined,
                  v,
                })),
              );

              return (
                <motion.div
                  key={frame.id}
                  layout
                  className={`relative shrink-0 rounded-[8px] border overflow-hidden transition-[border-color,box-shadow] duration-150 ${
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
                    className={`flex items-center justify-between gap-2 px-3 py-1.5 border-b border-edge-subtle/80 ${
                      !isActive ? 'cursor-pointer bg-panel/60' : 'cursor-default bg-card/70'
                    }`}
                    onClick={() => {
                      if (!isActive) toggleCollapse(frame.id);
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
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
                        className="px-3 py-1.5 bg-emerald-500/10 border-b border-emerald-500/20 text-emerald-300 font-mono text-[11px] flex items-center justify-between"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.16 }}
                      >
                        <span className="uppercase text-[10px] tracking-wider font-semibold">return</span>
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
                        className="p-2 flex flex-col gap-1"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.16 }}
                      >
                        {frame.thisRef && (
                          <div
                            className={`relative shrink-0 overflow-hidden flex items-center justify-between gap-2 px-2 py-1 rounded-[6px] font-mono text-[11.5px] border transition-[background-color,border-color] duration-150 ${
                              activeHeapId === frame.thisRef
                                ? 'border-violet-400/60 bg-violet-500/12'
                                : 'bg-surface/50 border-transparent'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[10.5px] text-ink-faint w-14 truncate shrink-0">this</span>
                              <span className="text-ink font-medium truncate">{frame.className}</span>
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
                                layout
                                className={`relative shrink-0 overflow-hidden flex items-center justify-between gap-2 px-2 py-1 rounded-[6px] font-mono text-[11.5px] border transition-[background-color,border-color] duration-150 ${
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
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className="text-[10.5px] text-ink-faint w-14 truncate shrink-0"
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
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}

        {staticClasses.length > 0 && (
          <motion.div layout className="relative shrink-0 rounded-[8px] bg-panel border border-edge-subtle overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-card/70 border-b border-edge-subtle/80">
              <span className="font-mono text-[11px] font-semibold text-ink-muted uppercase tracking-[0.05em]">
                Static Class Area
              </span>
              <span className="font-mono text-[10px] text-ink-faint">{staticClasses.length}</span>
            </div>
            <div className="p-2 flex flex-col gap-1">
              {staticClasses.map(([clsName, fields]) =>
                Object.values(fields).map((field) => {
                  const skey = `${clsName}:${field.name}`;
                  const isChanged = changedStaticSet.has(skey);
                  return (
                    <div
                      key={skey}
                      className={`relative shrink-0 overflow-hidden flex items-center justify-between gap-2 px-2 py-1 rounded-[6px] font-mono text-[11.5px] border ${
                        isChanged ? 'bg-card/90 border-edge-subtle' : 'bg-surface/40 border-transparent'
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
                      <div className="flex items-center gap-2 min-w-0">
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
                        <span className="text-[10px] font-mono text-amber-300/85 shrink-0">changed</span>
                      )}
                    </div>
                  );
                }),
              )}
            </div>
          </motion.div>
        )}
      </div>
    </section>
  );
}
