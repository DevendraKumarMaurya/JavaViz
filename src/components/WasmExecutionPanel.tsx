import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Cpu,
  Loader2,
  Play,
  Terminal,
  Timer,
} from 'lucide-react';
import type { WasmExecutionResult, WasmJavaProgress } from '../engine';

export type WasmRunStatus = 'idle' | 'running' | 'ready' | 'error';

interface WasmExecutionPanelProps {
  status: WasmRunStatus;
  progress: WasmJavaProgress | null;
  result: WasmExecutionResult | null;
  fatalError: string | null;
  isDirty: boolean;
  hasScannerInCode: boolean;
  stdin: string;
  traceSteps?: number;
  onRun: () => void;
  onSwitchToVisual: () => void;
  onOpenVisualizer?: () => void;
}

const STAGE_LABELS: Record<string, string> = {
  init: 'Initializing OpenJDK 25 + TeaVM WasmGC runtime',
  compile: 'Compiling Java source with OpenJDK javac',
  generate: 'Translating bytecode to WebAssembly',
  run: 'Executing WebAssembly module',
};

function formatMs(ms?: number): string | null {
  if (typeof ms !== 'number' || Number.isNaN(ms)) return null;
  return `${Math.round(ms)}ms`;
}

export function WasmExecutionPanel({
  status,
  progress,
  result,
  fatalError,
  isDirty,
  hasScannerInCode,
  stdin,
  traceSteps = 0,
  onRun,
  onSwitchToVisual,
  onOpenVisualizer,
}: WasmExecutionPanelProps) {
  const compileStr = formatMs(result?.compileMs);
  const generateStr = formatMs(result?.generateMs);
  const runStr = formatMs(result?.runMs);
  const stageHeading = progress?.stage
    ? STAGE_LABELS[progress.stage] ?? `Running stage: ${progress.stage}`
    : 'Preparing WebAssembly compiler';

  return (
    <section
      className="flex-1 min-h-0 flex flex-col bg-canvas overflow-auto p-4 gap-3.5"
      aria-label="OpenJDK WebAssembly Execution Output"
    >
      {/* Engine Header Banner */}
      <div className="rounded-xl border border-edge-subtle bg-surface p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-brand/15 border border-brand-bright/30 flex items-center justify-center shrink-0">
            <Cpu size={17} className="text-brand-bright" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[13.5px] font-bold text-ink m-0">
                OpenJDK 25 Compiler &amp; Wasm Runtime
              </h2>
              <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/12 border border-emerald-500/30 text-emerald-400">
                100% CLIENT-SIDE · NO BACKEND
              </span>
            </div>
            <p className="text-[11.5px] text-ink-muted m-0 mt-1 leading-relaxed">
              Compiles and runs standard Java inside an isolated browser Web Worker using OpenJDK{' '}
              <code className="font-mono text-ink">javac</code> and TeaVM WebAssembly — supporting lambdas,
              collections (<code className="font-mono text-ink">PriorityQueue</code>,{' '}
              <code className="font-mono text-ink">HashMap</code>,{' '}
              <code className="font-mono text-ink">ArrayList</code>), streams, generics, and arbitrary helper methods.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {traceSteps > 0 && onOpenVisualizer && status !== 'running' && (
            <button
              type="button"
              onClick={onOpenVisualizer}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/22 text-[11.5px] font-semibold cursor-pointer transition-colors"
              title="Open step-by-step Control Flow and Stack/Heap visualizer for this Wasm run"
            >
              <span>Visualize Steps ({traceSteps})</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSwitchToVisual}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-edge-subtle bg-panel text-ink-muted hover:text-ink hover:border-edge-strong text-[11.5px] font-medium cursor-pointer transition-colors"
            title="Return to deterministic step-by-step Visual VM"
          >
            <ArrowLeftRight size={12} />
            <span>Back to Visual VM</span>
          </button>

          <motion.button
            type="button"
            onClick={onRun}
            disabled={status === 'running'}
            whileHover={{ scale: status === 'running' ? 1 : 1.02 }}
            whileTap={{ scale: status === 'running' ? 1 : 0.96 }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-brand-bright/50 bg-gradient-to-r from-[#7c5cff] to-[#6366f1] text-white text-[11.5px] font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-wait shadow-[0_0_16px_rgba(124,92,255,0.22)]"
          >
            {status === 'running' ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>Compiling &amp; Running…</span>
              </>
            ) : (
              <>
                <Play size={12} fill="currentColor" />
                <span>{isDirty || !result ? 'Compile & Run' : 'Re-run Program'}</span>
              </>
            )}
          </motion.button>
        </div>
      </div>

      {hasScannerInCode && stdin.trim().length === 0 && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-[11.5px] text-amber-200 flex items-center justify-between gap-2">
          <span>
            This program reads from <code className="font-mono font-semibold">System.in</code>. Type input in the{' '}
            <strong>Scanner Input</strong> box at the bottom dock and press <strong>Send</strong> (or{' '}
            <kbd className="font-mono px-1 py-0.5 rounded bg-panel border border-edge-subtle text-[10px]">
              Edit All Input
            </kbd>{' '}
            for multi-line input).
          </span>
        </div>
      )}

      {/* Running State */}
      {status === 'running' && (
        <div
          className="rounded-xl border border-brand-bright/30 bg-surface p-5 flex items-center gap-3.5"
          role="status"
          aria-live="polite"
        >
          <Loader2 size={20} className="text-brand-bright animate-spin shrink-0" />
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-ink">{stageHeading}</div>
            <div className="font-mono text-[11.5px] text-ink-muted mt-0.5">
              {progress?.detail || 'Booting OpenJDK WasmGC toolchain in Web Worker (cached after first load)…'}
            </div>
          </div>
        </div>
      )}

      {/* Fatal Loader / Worker Error */}
      {status === 'error' && fatalError && (
        <div
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 flex items-start gap-3 text-rose-200"
          role="alert"
        >
          <AlertTriangle size={18} className="text-rose-400 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-rose-300">
              OpenJDK WebAssembly Runtime Unavailable
            </div>
            <p className="font-mono text-[11.5px] text-rose-200/90 mt-1 whitespace-pre-wrap break-words m-0">
              {fatalError}
            </p>
          </div>
        </div>
      )}

      {/* Idle State before First Run */}
      {status === 'idle' && !result && !fatalError && (
        <div className="flex-1 min-h-[160px] rounded-xl border border-dashed border-edge-strong bg-surface/60 p-6 flex flex-col items-center justify-center text-center gap-2">
          <Terminal size={24} className="text-brand-bright" />
          <div className="text-[13px] font-semibold text-ink">Ready to Compile with OpenJDK 25</div>
          <p className="text-[11.5px] text-ink-muted max-w-[460px] m-0">
            Click <strong>Compile &amp; Run</strong> (or press <kbd className="font-mono">Ctrl/Cmd + Enter</kbd>) to
            compile and execute your Java code directly in the browser.
          </p>
        </div>
      )}

      {/* Result Card */}
      {result && status !== 'running' && (
        <div className="flex-1 min-h-0 flex flex-col rounded-xl border border-edge-subtle bg-surface overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-edge-subtle bg-panel">
            <div className="flex items-center gap-2">
              {result.ok ? (
                <CheckCircle2 size={14} className="text-emerald-400" />
              ) : (
                <AlertTriangle size={14} className="text-rose-400" />
              )}
              <span
                className={`font-mono text-[11.5px] font-semibold ${
                  result.ok ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {result.ok
                  ? `Program exited cleanly (code ${result.exitCode})`
                  : `${result.error?.type ?? 'Execution Error'} (exit ${result.exitCode})`}
              </span>
              {isDirty && (
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30">
                  Source modified — click Compile &amp; Run
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 font-mono text-[10.5px] text-ink-muted flex-wrap">
              <span className="px-1.5 py-0.5 rounded bg-canvas border border-edge-subtle">
                main: <strong className="text-ink">{result.mainClass}</strong>
              </span>
              {compileStr && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-canvas border border-edge-subtle">
                  <Timer size={10} className="text-brand-bright" />
                  javac {compileStr}
                </span>
              )}
              {generateStr && (
                <span className="px-1.5 py-0.5 rounded bg-canvas border border-edge-subtle">
                  wasm {generateStr}
                </span>
              )}
              {runStr && (
                <span className="px-1.5 py-0.5 rounded bg-canvas border border-edge-subtle text-emerald-400">
                  run {runStr}
                </span>
              )}
            </div>
          </div>

          <div
            className="flex-1 min-h-0 overflow-auto p-3.5 font-mono text-[12.5px] leading-relaxed bg-canvas flex flex-col gap-3"
            data-testid="wasm-stage-output"
          >
            {result.stdout ? (
              <div>
                <div className="text-[10px] uppercase tracking-wider text-ink-faint font-semibold mb-1">
                  Standard Output (stdout)
                </div>
                <pre className="m-0 whitespace-pre-wrap break-words text-ink bg-panel/60 border border-edge-subtle rounded-lg p-3">
                  {result.stdout}
                </pre>
              </div>
            ) : result.ok ? (
              <div className="text-ink-faint text-[11.5px]">
                Program completed with empty stdout.
              </div>
            ) : null}

            {!result.ok && result.rawError && (
              <div>
                <div className="text-[10px] uppercase tracking-wider text-rose-400 font-semibold mb-1">
                  Compiler / Runtime Diagnostics (stderr)
                </div>
                <pre className="m-0 whitespace-pre-wrap break-words text-rose-300 bg-rose-500/8 border border-rose-500/30 rounded-lg p-3">
                  {result.rawError}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
