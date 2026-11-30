import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatJavaValue,
  JAVA_PRESETS,
  runJavaInWasm,
  visualizeJava,
  type ExecutionEngineMode,
  type ExecutionTrace,
  type WasmExecutionResult,
  type WasmJavaProgress,
} from '../engine';
import type { WasmRunStatus } from '../components/WasmExecutionPanel';
import { loadCachedWasmResult, saveCachedWasmResult } from '../utils/storage';

export interface JavaExecutionInitial {
  selectedPresetId: string;
  code: string;
  compiledCode: string;
  stdin: string;
  trace: ExecutionTrace;
  stepIndex: number;
  speed: number;
  breakpoints: number[];
  engineMode: ExecutionEngineMode;
  autoUsingWasm: boolean;
  wasmResult: WasmExecutionResult | null;
  wasmCompiledCode: string | null;
  wasmStatus: WasmRunStatus;
}

export interface FlatVariableRow {
  id: string;
  scope: string;
  type: string;
  name: string;
  value: string;
  isActiveFrame: boolean;
}

interface UseJavaExecutionOptions {
  initial: JavaExecutionInitial;
  shortcutsDisabled: boolean;
  onWasmStart?: () => void;
}

/**
 * Coordinates dual-engine Java execution (`Auto` -> Visual VM / OpenJDK 25 Wasm),
 * localStorage Wasm caching, interactive Scanner input, playback timer, and shortcuts.
 */
export function useJavaExecution({
  initial,
  shortcutsDisabled,
  onWasmStart,
}: UseJavaExecutionOptions) {
  const [selectedPresetId, setSelectedPresetId] = useState(initial.selectedPresetId);
  const [code, setCode] = useState(initial.code);
  const [compiledCode, setCompiledCode] = useState(initial.compiledCode);
  const [stdin, setStdin] = useState(initial.stdin);
  const [trace, setTrace] = useState<ExecutionTrace>(initial.trace);
  const [stepIndex, setStepIndex] = useState(initial.stepIndex);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(initial.speed);
  const [breakpoints, setBreakpoints] = useState<number[]>(initial.breakpoints);
  const [engineMode, setEngineMode] = useState<ExecutionEngineMode>(initial.engineMode);
  const [autoUsingWasm, setAutoUsingWasm] = useState(initial.autoUsingWasm);
  const [wasmStatus, setWasmStatus] = useState<WasmRunStatus>(initial.wasmStatus);
  const [wasmProgress, setWasmProgress] = useState<WasmJavaProgress | null>(null);
  const [wasmResult, setWasmResult] = useState<WasmExecutionResult | null>(initial.wasmResult);
  const [wasmCompiledCode, setWasmCompiledCode] = useState<string | null>(initial.wasmCompiledCode);
  const [wasmFatalError, setWasmFatalError] = useState<string | null>(null);
  const [wasmRawView, setWasmRawView] = useState(false);

  const wasmRunSeqRef = useRef(0);

  const isUsingWasm = engineMode === 'wasm' || (engineMode === 'auto' && autoUsingWasm);
  const hasWasmTrace = Boolean(wasmResult?.trace && wasmResult.trace.snapshots.length > 0);
  const isVisualDirty = code !== compiledCode;
  const isWasmDirty = wasmCompiledCode === null || code !== wasmCompiledCode;
  const isDirty = isUsingWasm ? isWasmDirty : isVisualDirty;
  const totalSteps = trace.snapshots.length;
  const currentSnapshot = trace.snapshots[stepIndex];
  const hasScannerInCode = useMemo(() => /\b(Scanner|System\.in)\b/.test(code), [code]);

  const activePreset = useMemo(
    () => JAVA_PRESETS.find((p) => p.id === selectedPresetId) ?? JAVA_PRESETS[0],
    [selectedPresetId],
  );
  const isPresetCustomized =
    code !== activePreset.code ||
    stdin !== (activePreset.defaultStdin ?? '') ||
    breakpoints.length > 0;

  const applyWasmResult = useCallback(
    (targetCode: string, result: WasmExecutionResult, jumpToEnd: boolean) => {
      setWasmCompiledCode(targetCode);
      setWasmResult(result);
      setWasmStatus('ready');
      setWasmProgress(null);
      setWasmFatalError(null);
      setWasmRawView(false);

      if (result.trace && result.trace.snapshots.length > 0) {
        setCompiledCode(targetCode);
        setTrace(result.trace);
        setStepIndex(
          jumpToEnd ? Math.max(0, result.trace.snapshots.length - 1) : 0,
        );
      }
    },
    [],
  );

  const runWasmExecution = useCallback(
    async (sourceToRun?: string, stdinOverride?: string, jumpToEnd = false) => {
      const targetCode = sourceToRun ?? code;
      const targetStdin = stdinOverride ?? stdin;
      const runId = ++wasmRunSeqRef.current;

      setIsPlaying(false);
      setWasmStatus('running');
      setWasmFatalError(null);
      setWasmRawView(false);
      setWasmProgress({ stage: 'init', detail: 'Starting OpenJDK 25 WebAssembly runtime…' });
      onWasmStart?.();

      try {
        const result = await runJavaInWasm(targetCode, targetStdin, (prog) => {
          if (wasmRunSeqRef.current === runId) {
            setWasmProgress(prog);
          }
        });
        if (wasmRunSeqRef.current !== runId) return;

        saveCachedWasmResult(targetCode, targetStdin, result);
        applyWasmResult(targetCode, result, jumpToEnd);
      } catch (err) {
        if (wasmRunSeqRef.current !== runId) return;
        const message = err instanceof Error ? err.message : String(err);
        setWasmFatalError(message);
        setWasmStatus('error');
        setWasmProgress(null);
      }
    },
    [applyWasmResult, code, onWasmStart, stdin],
  );

  const runVisualization = useCallback(
    (
      sourceToRun?: string,
      stdinOverride?: string,
      jumpMode: 'start' | 'prompt' | 'end' | 'interactive' = 'start',
    ) => {
      const targetCode = sourceToRun ?? code;
      const targetStdin = stdinOverride ?? stdin;
      const nextTrace = visualizeJava(targetCode, { stdin: targetStdin });
      setCompiledCode(targetCode);
      setTrace(nextTrace);
      setIsPlaying(false);

      const visualFailed =
        nextTrace.status === 'compile-error' || nextTrace.status === 'runtime-error';

      if (engineMode === 'auto' && visualFailed) {
        setStepIndex(0);
        setAutoUsingWasm(true);
        void runWasmExecution(
          targetCode,
          targetStdin,
          jumpMode === 'end' || jumpMode === 'interactive',
        );
        return;
      }

      wasmRunSeqRef.current += 1;
      setAutoUsingWasm(false);
      setWasmStatus('idle');
      setWasmProgress(null);
      setWasmResult(null);
      setWasmFatalError(null);
      setWasmRawView(false);

      if (jumpMode === 'interactive') {
        if (nextTrace.status === 'waiting-input' && nextTrace.pendingInput) {
          setStepIndex(nextTrace.pendingInput.stepIndex);
        } else {
          setStepIndex(Math.max(0, nextTrace.snapshots.length - 1));
        }
      } else if (jumpMode === 'prompt' && nextTrace.status === 'waiting-input' && nextTrace.pendingInput) {
        setStepIndex(nextTrace.pendingInput.stepIndex);
      } else if (jumpMode === 'end') {
        setStepIndex(Math.max(0, nextTrace.snapshots.length - 1));
      } else if (nextTrace.status === 'waiting-input' && nextTrace.pendingInput && targetStdin.length === 0) {
        setStepIndex(nextTrace.pendingInput.stepIndex);
      } else {
        setStepIndex(0);
      }
    },
    [code, engineMode, runWasmExecution, stdin],
  );

  const handleEngineModeChange = useCallback(
    (nextMode: ExecutionEngineMode) => {
      if (nextMode === engineMode) return;
      wasmRunSeqRef.current += 1;
      setEngineMode(nextMode);
      setIsPlaying(false);
      setWasmRawView(false);

      if (nextMode === 'wasm') {
        setAutoUsingWasm(false);
        const cached = loadCachedWasmResult(code, stdin);
        if (cached) {
          applyWasmResult(code, cached, false);
        } else {
          void runWasmExecution(code, stdin, false);
        }
      } else if (nextMode === 'visual') {
        setAutoUsingWasm(false);
        setWasmStatus((prev) => (prev === 'running' ? 'idle' : prev));
        setWasmProgress(null);
        runVisualization(code, stdin, 'start');
      } else {
        // Switching to 'auto': try Visual VM first and reuse cached Wasm result if code/stdin unchanged
        const nextTrace = visualizeJava(code, { stdin });
        setCompiledCode(code);
        setTrace(nextTrace);
        if (nextTrace.status === 'compile-error' || nextTrace.status === 'runtime-error') {
          setAutoUsingWasm(true);
          const cached = loadCachedWasmResult(code, stdin);
          if (cached) {
            applyWasmResult(code, cached, false);
          } else {
            setStepIndex(0);
            void runWasmExecution(code, stdin, false);
          }
        } else {
          setAutoUsingWasm(false);
          setWasmStatus('idle');
          setWasmProgress(null);
          setWasmResult(null);
          setStepIndex(
            nextTrace.status === 'waiting-input' && nextTrace.pendingInput && stdin.length === 0
              ? nextTrace.pendingInput.stepIndex
              : 0,
          );
        }
      }
    },
    [applyWasmResult, code, engineMode, runVisualization, runWasmExecution, stdin],
  );

  const handleRunActiveEngine = useCallback(() => {
    if (engineMode === 'wasm') {
      void runWasmExecution(code, stdin, false);
    } else {
      runVisualization(code, stdin, 'start');
    }
  }, [code, engineMode, runVisualization, runWasmExecution, stdin]);

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      const preset = JAVA_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      const nextStdin = preset.defaultStdin ?? '';
      wasmRunSeqRef.current += 1;
      setSelectedPresetId(presetId);
      setCode(preset.code);
      setStdin(nextStdin);
      setBreakpoints([]);
      setWasmResult(null);
      setWasmRawView(false);

      if (engineMode === 'wasm') {
        setCompiledCode(preset.code);
        setTrace(visualizeJava(preset.code, { stdin: nextStdin }));
        setStepIndex(0);
        void runWasmExecution(preset.code, nextStdin, false);
      } else {
        runVisualization(preset.code, nextStdin, 'start');
      }
    },
    [engineMode, runVisualization, runWasmExecution],
  );

  const handleChangeStdin = useCallback(
    (nextStdin: string, restartAtZero: boolean) => {
      setStdin(nextStdin);
      if (engineMode === 'wasm') {
        void runWasmExecution(code, nextStdin, !restartAtZero);
      } else {
        runVisualization(code, nextStdin, restartAtZero ? 'start' : 'prompt');
      }
    },
    [code, engineMode, runVisualization, runWasmExecution],
  );

  const handleSubmitInteractiveLine = useCallback(
    (lineText: string) => {
      const prefix = stdin.length > 0 && !stdin.endsWith('\n') ? '\n' : '';
      const nextStdin = `${stdin}${prefix}${lineText}\n`;
      setStdin(nextStdin);

      if (engineMode === 'wasm') {
        void runWasmExecution(code, nextStdin, true);
        return;
      }

      runVisualization(code, nextStdin, 'interactive');
    },
    [code, engineMode, runVisualization, runWasmExecution, stdin],
  );

  const handleStepTo = useCallback(
    (nextIdx: number) => {
      if (totalSteps === 0) return;
      const clamped = Math.max(0, Math.min(totalSteps - 1, nextIdx));
      setIsPlaying(false);
      setStepIndex(clamped);
    },
    [totalSteps],
  );

  const handleTogglePlay = useCallback(() => {
    if (stepIndex >= totalSteps - 1) setStepIndex(0);
    setIsPlaying((p) => !p);
  }, [stepIndex, totalSteps]);

  const handleToggleBreakpoint = useCallback((line: number) => {
    setBreakpoints((prev) =>
      prev.includes(line) ? prev.filter((l) => l !== line) : [...prev, line],
    );
  }, []);

  const handleJumpToBreakpoint = useCallback(() => {
    if (totalSteps === 0 || breakpoints.length === 0) return;
    const bpSet = new Set(breakpoints);
    setIsPlaying(false);
    for (let i = stepIndex + 1; i < totalSteps; i++) {
      const line = trace.snapshots[i].activeLine;
      if (line !== null && bpSet.has(line)) {
        setStepIndex(i);
        return;
      }
    }
    setStepIndex(totalSteps - 1);
  }, [breakpoints, stepIndex, totalSteps, trace.snapshots]);

  useEffect(() => {
    if (!isPlaying || totalSteps <= 1) return;
    if (stepIndex >= totalSteps - 1) {
      setIsPlaying(false);
      return;
    }

    const bpSet = new Set(breakpoints);
    const intervalMs = Math.max(90, Math.round(620 / speed));
    const timer = window.setTimeout(() => {
      const next = stepIndex + 1;
      setStepIndex(next);
      const nextLine = trace.snapshots[next]?.activeLine;
      if (next >= totalSteps - 1 || (nextLine !== null && bpSet.has(nextLine))) {
        setIsPlaying(false);
      }
    }, intervalMs);

    return () => window.clearTimeout(timer);
  }, [isPlaying, stepIndex, totalSteps, speed, breakpoints, trace.snapshots]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shortcutsDisabled || (isUsingWasm && !hasWasmTrace)) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const inEditor = Boolean(
        target?.closest('.cm-editor') ||
          target?.tagName === 'INPUT' ||
          target?.tagName === 'TEXTAREA' ||
          target?.tagName === 'SELECT',
      );
      if (inEditor) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepTo(stepIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepTo(stepIndex - 1);
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isUsingWasm, handleStepTo, hasWasmTrace, stepIndex, shortcutsDisabled]);

  const showWasmVisualStage =
    isUsingWasm &&
    wasmStatus !== 'running' &&
    wasmStatus !== 'error' &&
    hasWasmTrace &&
    !wasmRawView;

  const visibleOutputEntries = useMemo(
    () =>
      isUsingWasm && !hasWasmTrace
        ? (wasmResult?.outputEntries ?? [])
        : (currentSnapshot?.outputEntries ?? []),
    [isUsingWasm, hasWasmTrace, wasmResult, currentSnapshot],
  );

  const editorActiveLine =
    isUsingWasm && !hasWasmTrace
      ? (wasmResult?.error?.line ?? null)
      : (currentSnapshot?.activeLine ?? wasmResult?.error?.line ?? null);
  const editorActiveRange =
    isUsingWasm && !hasWasmTrace ? null : (currentSnapshot?.activeRange ?? null);
  const editorError = isUsingWasm
    ? (wasmResult?.error ??
      (wasmFatalError ? { type: 'WasmError', message: wasmFatalError } : undefined))
    : trace.error;

  const wasmStatusLabel = useMemo(() => {
    if (wasmStatus === 'running') {
      return wasmProgress?.stage ? `${wasmProgress.stage}…` : 'Compiling…';
    }
    if (wasmStatus === 'error') return 'Runtime Error';
    if (wasmResult) {
      return wasmResult.ok
        ? `exit 0${typeof wasmResult.runMs === 'number' ? ` · ${Math.round(wasmResult.runMs)}ms` : ''}`
        : `exit ${wasmResult.exitCode}`;
    }
    return 'Wasm Ready';
  }, [wasmProgress, wasmResult, wasmStatus]);

  const flatVariables = useMemo<FlatVariableRow[]>(() => {
    if (!currentSnapshot) return [];
    const rows: FlatVariableRow[] = [];
    const stack = currentSnapshot.callStack;
    for (let i = stack.length - 1; i >= 0; i--) {
      const frame = stack[i];
      const isTop = i === stack.length - 1;
      for (const sc of frame.scopes) {
        for (const v of sc.variables) {
          rows.push({
            id: `${frame.id}:${v.name}`,
            scope: `${frame.methodName}()`,
            type: v.declaredType,
            name: v.name,
            value: formatJavaValue(v.value, currentSnapshot.heap),
            isActiveFrame: isTop,
          });
        }
      }
    }
    return rows;
  }, [currentSnapshot]);

  return {
    selectedPresetId,
    code,
    setCode,
    compiledCode,
    stdin,
    trace,
    stepIndex,
    isPlaying,
    setIsPlaying,
    speed,
    setSpeed,
    breakpoints,
    engineMode,
    autoUsingWasm,
    wasmStatus,
    wasmProgress,
    wasmResult,
    wasmFatalError,
    wasmRawView,
    setWasmRawView,
    isUsingWasm,
    hasWasmTrace,
    isDirty,
    isWasmDirty,
    totalSteps,
    currentSnapshot,
    hasScannerInCode,
    activePreset,
    isPresetCustomized,
    showWasmVisualStage,
    visibleOutputEntries,
    editorActiveLine,
    editorActiveRange,
    editorError,
    wasmStatusLabel,
    flatVariables,
    runVisualization,
    runWasmExecution,
    handleEngineModeChange,
    handleRunActiveEngine,
    handleSelectPreset,
    handleChangeStdin,
    handleSubmitInteractiveLine,
    handleStepTo,
    handleTogglePlay,
    handleToggleBreakpoint,
    handleJumpToBreakpoint,
  };
}
