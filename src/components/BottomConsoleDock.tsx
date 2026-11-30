import { motion } from 'framer-motion';
import {
  ChevronDown,
  ChevronUp,
  History,
  PanelBottomClose,
  PanelBottomOpen,
  Terminal,
  Variable,
} from 'lucide-react';
import type {
  EngineErrorInfo,
  ExecutionEngineMode,
  ExecutionSnapshot,
  ExecutionTrace,
  OutputEntry,
  WasmExecutionResult,
} from '../engine';
import type { FlatVariableRow } from '../hooks/useJavaExecution';
import { APP_VERSION } from '../utils/changelog';
import type { BottomDockTab } from '../utils/storage';
import { ConsolePanel } from './ConsolePanel';
import { ExecutionTimeline } from './ExecutionTimeline';
import { UserInputPanel } from './UserInputPanel';
import type { WasmRunStatus } from './WasmExecutionPanel';

interface BottomConsoleDockProps {
  consoleHidden: boolean;
  onSetConsoleHidden: (hidden: boolean) => void;
  consoleExpanded: boolean;
  onToggleConsoleExpanded: () => void;
  consoleHeightPx: number;
  onResetConsoleHeight: () => void;
  isDraggingConsoleSplit: boolean;
  onStartDraggingConsoleSplit: (startY: number, startHeight: number) => void;
  bottomTab: BottomDockTab;
  onBottomTabChange: (tab: BottomDockTab) => void;
  stdin: string;
  onChangeStdin: (nextStdin: string, restartAtZero: boolean) => void;
  onSubmitInteractiveLine: (lineText: string) => void;
  hasScannerInCode: boolean;
  trace: ExecutionTrace;
  currentSnapshot?: ExecutionSnapshot;
  stepIndex: number;
  totalSteps: number;
  onStepTo: (idx: number) => void;
  visibleOutputEntries: OutputEntry[];
  flatVariables: FlatVariableRow[];
  editorError?: EngineErrorInfo;
  engineMode: ExecutionEngineMode;
  isUsingWasm: boolean;
  hasWasmTrace: boolean;
  wasmStatus: WasmRunStatus;
  wasmResult: WasmExecutionResult | null;
  isSessionSaved: boolean;
}

export function BottomConsoleDock({
  consoleHidden,
  onSetConsoleHidden,
  consoleExpanded,
  onToggleConsoleExpanded,
  consoleHeightPx,
  onResetConsoleHeight,
  isDraggingConsoleSplit,
  onStartDraggingConsoleSplit,
  bottomTab,
  onBottomTabChange,
  stdin,
  onChangeStdin,
  onSubmitInteractiveLine,
  hasScannerInCode,
  trace,
  currentSnapshot,
  stepIndex,
  totalSteps,
  onStepTo,
  visibleOutputEntries,
  flatVariables,
  editorError,
  engineMode,
  isUsingWasm,
  hasWasmTrace,
  wasmStatus,
  wasmResult,
  isSessionSaved,
}: BottomConsoleDockProps) {
  return (
    <div
      data-tour-id="console"
      className={`border-t border-edge-subtle bg-surface shrink-0 flex flex-col ${
        isDraggingConsoleSplit ? 'select-none' : ''
      }`}
    >
      {!consoleHidden && (
        <>
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize bottom console height"
            className={`stack-resizer h-[5px] cursor-row-resize bg-canvas border-b border-edge-subtle relative transition-colors ${
              isDraggingConsoleSplit
                ? 'is-active bg-brand/20 border-brand/45'
                : 'hover:bg-brand/15 hover:border-brand/40'
            }`}
            onPointerDown={(e) => {
              e.preventDefault();
              onStartDraggingConsoleSplit(e.clientY, consoleHeightPx);
            }}
            onDoubleClick={onResetConsoleHeight}
            title="Drag vertically to resize Console · Double-click to reset"
          />
          <UserInputPanel
            stdin={stdin}
            onChangeStdin={onChangeStdin}
            onSubmitInteractiveLine={onSubmitInteractiveLine}
            pendingInput={
              !isUsingWasm && trace.status === 'waiting-input'
                ? trace.pendingInput
                : undefined
            }
            hasScannerInCode={hasScannerInCode}
          />

          <div className="flex items-center justify-between px-3 bg-surface border-b border-edge-subtle shrink-0">
            <div className="flex items-center gap-1" role="tablist" aria-label="Bottom dock views">
              {(
                [
                  {
                    id: 'console',
                    label: 'Console',
                    icon: Terminal,
                    badge: visibleOutputEntries.length,
                  },
                  {
                    id: 'variables',
                    label: 'Variables',
                    icon: Variable,
                    badge: flatVariables.length,
                  },
                  {
                    id: 'events',
                    label: 'Events',
                    icon: History,
                    badge: totalSteps,
                  },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = bottomTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] font-medium cursor-pointer transition-colors ${
                      active ? 'text-ink' : 'text-ink-faint hover:text-ink-muted'
                    }`}
                    onClick={() => onBottomTabChange(tab.id)}
                  >
                    <Icon size={12} className={active ? 'text-brand-bright' : ''} />
                    <span>{tab.label}</span>
                    {tab.badge > 0 && (
                      <span className="font-mono text-[10px] px-1.5 py-0 rounded bg-card border border-edge-subtle text-ink-muted">
                        {tab.badge}
                      </span>
                    )}
                    {active && (
                      <motion.span
                        layoutId="bottom-dock-underline"
                        className="absolute bottom-0 left-1 right-1 h-[2px] rounded-full bg-brand-bright"
                        transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-[10.5px] font-mono text-ink-faint">
              <span className="inline-flex items-center gap-1.5 mr-1">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    trace.status === 'waiting-input' ? 'bg-amber-400' : 'bg-emerald-400'
                  }`}
                />
                <span>{trace.status === 'waiting-input' ? 'stdin' : 'stdout'}</span>
              </span>
              <button
                type="button"
                className="p-1 rounded hover:bg-card text-ink-faint hover:text-ink cursor-pointer"
                onClick={onToggleConsoleExpanded}
                aria-label={consoleExpanded ? 'Collapse console dock' : 'Expand console dock'}
                title={consoleExpanded ? 'Collapse dock height' : 'Expand dock height'}
              >
                {consoleExpanded ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
              </button>
              <button
                type="button"
                className="p-1 rounded hover:bg-card text-ink-faint hover:text-ink cursor-pointer"
                onClick={() => onSetConsoleHidden(true)}
                aria-label="Hide bottom console bar"
                title="Hide bottom console bar"
              >
                <PanelBottomClose size={13} />
              </button>
            </div>
          </div>

          <div
            className="flex flex-col min-h-0 bg-canvas"
            style={{ height: `${consoleHeightPx}px` }}
          >
            {bottomTab === 'console' ? (
              <ConsolePanel
                embedded
                entries={visibleOutputEntries}
                currentStepIndex={stepIndex}
                onJumpToStep={onStepTo}
              />
            ) : bottomTab === 'variables' ? (
              <div className="flex-1 min-h-0 overflow-auto overscroll-contain px-3.5 py-2 font-mono text-[11.5px]">
                {flatVariables.length === 0 ? (
                  <div className="text-ink-faint text-xs py-1">
                    No variables in stack frames at step {stepIndex + 1}.
                  </div>
                ) : (
                  <div className="flex flex-col gap-1 shrink-0">
                    {flatVariables.map((row) => (
                      <div
                        key={row.id}
                        className={`flex items-center justify-between gap-3 px-2 py-1 rounded-[5px] border shrink-0 ${
                          row.isActiveFrame
                            ? 'bg-panel border-edge-subtle text-ink'
                            : 'bg-surface/50 border-transparent text-ink-muted'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-[10.5px] text-ink-faint w-28 truncate">{row.scope}</span>
                          <span className="text-[10.5px] text-ink-faint w-20 truncate">{row.type}</span>
                          <span className="font-semibold text-ink truncate">{row.name}</span>
                        </div>
                        <span className="text-brand-bright truncate">{row.value}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <ExecutionTimeline
                  snapshots={trace.snapshots}
                  currentStepIndex={stepIndex}
                  maxDepth={trace.stats.maxStackDepth}
                  onStepTo={onStepTo}
                />
                <div className="flex-1 min-h-0 overflow-auto overscroll-contain px-3.5 py-1.5 border-t border-edge-subtle font-mono text-[11px] flex flex-col gap-0.5">
                  {trace.snapshots.map((snap, idx) => {
                    const isCurr = idx === stepIndex;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => onStepTo(idx)}
                        className={`flex items-center justify-between gap-2 px-2 py-0.5 rounded text-left cursor-pointer transition-colors ${
                          isCurr ? 'bg-brand/18 text-ink' : 'text-ink-muted hover:bg-panel'
                        }`}
                      >
                        <span className="truncate">
                          <span className="text-ink-faint mr-2">#{idx + 1}</span>
                          <span className="text-brand-bright mr-2">{snap.event.title}</span>
                          <span>{snap.event.detail}</span>
                        </span>
                        <span className="text-ink-faint shrink-0">L{snap.activeLine ?? '—'}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Bottom VM Status Strip */}
      <footer className="h-6 px-3.5 bg-canvas border-t border-edge-subtle flex items-center justify-between text-[10.5px] font-mono text-ink-faint shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-ink-muted">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                editorError
                  ? 'bg-rose-400'
                  : isUsingWasm
                    ? wasmStatus === 'running'
                      ? 'bg-sky-400'
                      : 'bg-emerald-400'
                    : trace.status === 'waiting-input'
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
              }`}
            />
            <span>
              {editorError
                ? 'Execution error'
                : isUsingWasm
                  ? wasmStatus === 'running'
                    ? 'Compiling / running Wasm'
                    : 'OpenJDK Wasm ready'
                  : trace.status === 'waiting-input'
                    ? 'Waiting for Scanner input'
                    : 'Sandbox ready'}
            </span>
          </span>
          <span className="text-edge-strong">|</span>
          <span>
            {isUsingWasm
              ? engineMode === 'auto'
                ? 'Auto (OpenJDK 25 Wasm)'
                : 'OpenJDK 25 (TeaVM Wasm)'
              : 'Deterministic VM'}
          </span>
          <span className="text-edge-strong">|</span>
          <span>JavaViz Engine v{APP_VERSION}</span>
          {isSessionSaved && (
            <>
              <span className="text-edge-strong">|</span>
              <span className="text-emerald-400/90">Saved locally</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onSetConsoleHidden(!consoleHidden)}
            aria-label={consoleHidden ? 'Show bottom console bar' : 'Hide console'}
            title={consoleHidden ? 'Show bottom console bar' : 'Hide bottom console bar'}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-card border border-edge-subtle text-ink-muted hover:text-ink hover:border-brand/45 cursor-pointer transition-colors"
          >
            {consoleHidden ? (
              <>
                <PanelBottomOpen size={11} className="text-brand-bright" />
                <span>Show Console</span>
              </>
            ) : (
              <>
                <PanelBottomClose size={11} className="text-ink-muted" />
                <span>Hide Console</span>
              </>
            )}
          </button>
          {isUsingWasm ? (
            <>
              {hasWasmTrace && (
                <>
                  <span>{totalSteps} steps</span>
                  <span>Depth {trace.stats.maxStackDepth}</span>
                  <span>Heap {Object.keys(currentSnapshot?.heap ?? {}).length} objs</span>
                </>
              )}
              <span>
                {typeof wasmResult?.compileMs === 'number'
                  ? `javac ${Math.round(wasmResult.compileMs)}ms`
                  : 'javac idle'}
              </span>
              <span>
                {typeof wasmResult?.runMs === 'number'
                  ? `run ${Math.round(wasmResult.runMs)}ms`
                  : wasmStatus === 'running'
                    ? 'running…'
                    : 'worker ready'}
              </span>
            </>
          ) : (
            <>
              <span>{totalSteps} steps</span>
              <span>Depth {trace.stats.maxStackDepth}</span>
              <span>Heap {Object.keys(currentSnapshot?.heap ?? {}).length} objs</span>
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
