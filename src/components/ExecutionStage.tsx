import type { RefObject } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Boxes,
  Cpu,
  LayoutGrid,
  PanelBottomClose,
  PanelBottomOpen,
} from 'lucide-react';
import type {
  ExecutionEngineMode,
  ExecutionSnapshot,
  ExecutionTrace,
  OutputEntry,
  WasmExecutionResult,
  WasmJavaProgress,
} from '../engine';
import type { StackBlockSize, VizViewMode } from '../utils/storage';
import { ExecutionBlocksPanel } from './ExecutionBlocksPanel';
import { MemoryStage } from './MemoryStage';
import { WasmExecutionPanel, type WasmRunStatus } from './WasmExecutionPanel';

interface ExecutionStageProps {
  engineMode: ExecutionEngineMode;
  isUsingWasm: boolean;
  hasWasmTrace: boolean;
  showWasmVisualStage: boolean;
  wasmStatus: WasmRunStatus;
  wasmProgress: WasmJavaProgress | null;
  wasmResult: WasmExecutionResult | null;
  wasmFatalError: string | null;
  wasmStatusLabel: string;
  wasmRawView: boolean;
  onToggleWasmRawView: () => void;
  onOpenVisualizerFromWasm: () => void;
  isWasmDirty: boolean;
  hasScannerInCode: boolean;
  stdin: string;
  onRunWasm: () => void;
  onSwitchToVisual: () => void;
  selectedPresetId: string;
  trace: ExecutionTrace;
  currentSnapshot?: ExecutionSnapshot;
  stepIndex: number;
  onStepTo: (idx: number) => void;
  consoleHidden: boolean;
  onToggleConsoleHidden: () => void;
  visibleOutputEntries: OutputEntry[];
  viewMode: VizViewMode;
  onViewModeChange: (mode: VizViewMode) => void;
  rightStageRef: RefObject<HTMLDivElement | null>;
  blocksPanePct: number;
  onResetBlocksPanePct: () => void;
  stackPanePct: number;
  onStackPanePctChange: (pct: number) => void;
  stackBlockSizes: Record<string, StackBlockSize>;
  onStackBlockSizesChange: (next: Record<string, StackBlockSize>) => void;
  isDraggingBlocksSplit: boolean;
  onStartDraggingBlocksSplit: () => void;
}

export function ExecutionStage({
  engineMode,
  isUsingWasm,
  hasWasmTrace,
  showWasmVisualStage,
  wasmStatus,
  wasmProgress,
  wasmResult,
  wasmFatalError,
  wasmStatusLabel,
  wasmRawView,
  onToggleWasmRawView,
  onOpenVisualizerFromWasm,
  isWasmDirty,
  hasScannerInCode,
  stdin,
  onRunWasm,
  onSwitchToVisual,
  selectedPresetId,
  trace,
  currentSnapshot,
  stepIndex,
  onStepTo,
  consoleHidden,
  onToggleConsoleHidden,
  visibleOutputEntries,
  viewMode,
  onViewModeChange,
  rightStageRef,
  blocksPanePct,
  onResetBlocksPanePct,
  stackPanePct,
  onStackPanePctChange,
  stackBlockSizes,
  onStackBlockSizesChange,
  isDraggingBlocksSplit,
  onStartDraggingBlocksSplit,
}: ExecutionStageProps) {
  return (
    <motion.div
      className="flex flex-col min-h-0 overflow-hidden bg-canvas"
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.24, ease: 'easeOut', delay: 0.04 }}
    >
      <div className="flex items-center justify-between gap-2.5 px-3 py-1.5 bg-surface border-b border-edge-subtle shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Activity size={13} className="text-ink-muted" />
            <span>{isUsingWasm ? 'OpenJDK Runtime' : 'Execution'}</span>
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded font-mono text-[10px] font-semibold uppercase tracking-wider border ${
              isUsingWasm
                ? 'bg-sky-500/12 border-sky-500/30 text-sky-400'
                : 'bg-emerald-500/12 border-emerald-500/30 text-emerald-400'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isUsingWasm ? 'bg-sky-400' : 'bg-emerald-400'
              }`}
            />
            <span>
              {isUsingWasm
                ? engineMode === 'auto'
                  ? hasWasmTrace
                    ? 'AUTO · WASM TRACE'
                    : 'AUTO · WASM'
                  : hasWasmTrace
                    ? 'WASM TRACE'
                    : 'WASM'
                : 'LIVE'}
            </span>
          </span>
          {isUsingWasm && !showWasmVisualStage ? (
            <span className="hidden xl:inline font-mono text-[11px] text-ink-faint truncate pl-1">
              {wasmStatusLabel}
            </span>
          ) : (
            currentSnapshot && (
              <span className="hidden xl:inline font-mono text-[11px] text-ink-faint truncate pl-1">
                L{currentSnapshot.activeLine ?? '—'} · {currentSnapshot.event.detail}
              </span>
            )
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isUsingWasm && hasWasmTrace && wasmStatus !== 'running' && (
            <button
              type="button"
              onClick={onToggleWasmRawView}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                wasmRawView
                  ? 'bg-brand/18 border-brand-bright/45 text-ink'
                  : 'bg-panel border-edge-subtle text-ink-muted hover:text-ink hover:border-edge-strong'
              }`}
              title={
                wasmRawView
                  ? 'Return to step-by-step Control Flow & Memory visualizer'
                  : 'View OpenJDK 25 javac/run timings and raw console summary'
              }
            >
              <span>{wasmRawView ? 'Visualizer' : 'JDK Output'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleConsoleHidden}
            aria-label="Toggle bottom console bar"
            aria-pressed={!consoleHidden}
            title={consoleHidden ? 'Show bottom console bar' : 'Hide bottom console bar'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
              consoleHidden
                ? trace.status === 'waiting-input' && !isUsingWasm
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/22'
                  : 'bg-panel border-edge-subtle text-ink-muted hover:text-ink hover:border-edge-strong'
                : 'bg-card border-edge-strong text-ink hover:border-brand/50'
            }`}
          >
            {consoleHidden ? <PanelBottomOpen size={12} /> : <PanelBottomClose size={12} />}
            <span className="hidden sm:inline">Console</span>
            {visibleOutputEntries.length > 0 && (
              <span className="font-mono text-[10px] px-1 rounded bg-panel border border-edge-subtle text-ink-muted">
                {visibleOutputEntries.length}
              </span>
            )}
            {consoleHidden && trace.status === 'waiting-input' && !isUsingWasm && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            )}
          </button>

          {(!isUsingWasm || showWasmVisualStage) && (
            <div
              className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-panel border border-edge-subtle shrink-0"
              role="tablist"
              aria-label="Visualizer layout mode"
            >
              {(
                [
                  { id: 'blocks', label: 'Blocks Flow', icon: Boxes },
                  { id: 'split', label: 'Blocks + Memory', icon: LayoutGrid },
                  { id: 'memory', label: 'Stack & Heap', icon: Cpu },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = viewMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`relative inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] text-[11px] font-semibold cursor-pointer transition-colors ${
                      active ? 'text-ink' : 'text-ink-faint hover:text-ink-muted'
                    }`}
                    onClick={() => onViewModeChange(tab.id)}
                  >
                    {active && (
                      <motion.span
                        layoutId="viz-mode-pill"
                        className="absolute inset-0 rounded-[5px] bg-card border border-edge-strong shadow-xs"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      />
                    )}
                    <Icon size={12} className={`relative z-10 ${active ? 'text-brand-bright' : ''}`} />
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {isUsingWasm && !showWasmVisualStage ? (
        <WasmExecutionPanel
          status={wasmStatus}
          progress={wasmProgress}
          result={wasmResult}
          fatalError={wasmFatalError}
          isDirty={isWasmDirty}
          hasScannerInCode={hasScannerInCode}
          stdin={stdin}
          traceSteps={wasmResult?.trace?.snapshots.length ?? 0}
          onRun={onRunWasm}
          onSwitchToVisual={onSwitchToVisual}
          onOpenVisualizer={onOpenVisualizerFromWasm}
        />
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            ref={rightStageRef}
            key={selectedPresetId}
            className={`right-stage-layout mode-${viewMode} flex-1 min-h-0 grid overflow-hidden`}
            style={
              viewMode === 'split'
                ? ({ ['--blocks-pane-width' as string]: `${blocksPanePct}%` } as React.CSSProperties)
                : undefined
            }
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.99 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            {(viewMode === 'split' || viewMode === 'blocks') && (
              <ExecutionBlocksPanel
                program={trace.program}
                snapshots={trace.snapshots}
                currentSnapshot={currentSnapshot}
                stepIndex={stepIndex}
                onStepTo={onStepTo}
                isSplitMode={viewMode === 'split'}
              />
            )}
            {viewMode === 'split' && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize Control Flow and Memory panels"
                className={`right-stage-resizer pane-resizer w-[5px] cursor-col-resize bg-canvas border-x border-edge-subtle relative transition-colors ${
                  isDraggingBlocksSplit
                    ? 'is-active bg-brand/20 border-brand/45'
                    : 'hover:bg-brand/15 hover:border-brand/40'
                }`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  onStartDraggingBlocksSplit();
                }}
                onDoubleClick={onResetBlocksPanePct}
                title="Drag to resize Control Flow & Memory · Double-click to reset"
              />
            )}
            {(viewMode === 'split' || viewMode === 'memory') && (
              <MemoryStage
                snapshot={currentSnapshot}
                layoutKey={viewMode}
                stackPanePct={stackPanePct}
                onStackPanePctChange={onStackPanePctChange}
                stackBlockSizes={stackBlockSizes}
                onStackBlockSizesChange={onStackBlockSizesChange}
              />
            )}
          </motion.div>
        </AnimatePresence>
      )}
    </motion.div>
  );
}
