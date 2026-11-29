import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  Activity,
  Boxes,
  ChevronDown,
  ChevronUp,
  Cpu,
  History,
  LayoutGrid,
  PanelBottomClose,
  PanelBottomOpen,
  Terminal,
  Variable,
} from 'lucide-react';
import { formatJavaValue, JAVA_PRESETS, visualizeJava, type ExecutionTrace } from './engine';
import { Toolbar } from './components/Toolbar';
import { JavaEditor } from './components/JavaEditor';
import { UserInputPanel } from './components/UserInputPanel';
import { ConsolePanel } from './components/ConsolePanel';
import { MemoryStage } from './components/MemoryStage';
import { ExecutionBlocksPanel } from './components/ExecutionBlocksPanel';
import { ExecutionTimeline } from './components/ExecutionTimeline';
import { OnboardingTutorial } from './components/OnboardingTutorial';
import { AboutModal } from './components/AboutModal';
import { GlobalHoverTooltip } from './components/GlobalHoverTooltip';
import { WhatsNewModal } from './components/WhatsNewModal';
import { APP_VERSION } from './utils/changelog';
import { loadSavedTheme, saveThemePreference, type AppThemeId } from './utils/themes';
import {
  loadLastSeenVersion,
  loadSavedWorkspace,
  loadTutorialSeen,
  saveLastSeenVersion,
  saveTutorialSeen,
  saveWorkspace,
  type BottomDockTab,
  type VizViewMode,
} from './utils/storage';

interface InitialAppBootstrap {
  selectedPresetId: string;
  code: string;
  compiledCode: string;
  stdin: string;
  trace: ExecutionTrace;
  stepIndex: number;
  speed: number;
  breakpoints: number[];
  leftPanePct: number;
  blocksPanePct: number;
  stackPanePct: number;
  viewMode: VizViewMode;
  bottomTab: BottomDockTab;
  consoleExpanded: boolean;
  consoleHeightPx: number;
  consoleHidden: boolean;
  theme: AppThemeId;
  tutorialSeen: boolean;
  lastSeenVersion: string | null;
}

function createInitialAppBootstrap(): InitialAppBootstrap {
  const saved = loadSavedWorkspace();
  const fallbackPreset = JAVA_PRESETS[0];

  if (!saved) {
    const initialTrace = visualizeJava(fallbackPreset.code, {
      stdin: fallbackPreset.defaultStdin ?? '',
    });
    return {
      selectedPresetId: fallbackPreset.id,
      code: fallbackPreset.code,
      compiledCode: fallbackPreset.code,
      stdin: fallbackPreset.defaultStdin ?? '',
      trace: initialTrace,
      stepIndex: 0,
      speed: 1,
      breakpoints: [],
      leftPanePct: 36,
      blocksPanePct: 47,
      stackPanePct: 46,
      viewMode: 'split',
      bottomTab: 'console',
      consoleExpanded: false,
      consoleHeightPx: 126,
      consoleHidden: false,
      theme: loadSavedTheme(),
      tutorialSeen: loadTutorialSeen(),
      lastSeenVersion: loadLastSeenVersion(),
    };
  }

  const compileSource = saved.compiledCode ?? saved.code;
  const restoredTrace = visualizeJava(compileSource, { stdin: saved.stdin });
  const maxIdx = Math.max(0, restoredTrace.snapshots.length - 1);
  const clampedStep = Math.max(0, Math.min(saved.stepIndex, maxIdx));

  return {
    selectedPresetId: saved.selectedPresetId,
    code: saved.code,
    compiledCode: compileSource,
    stdin: saved.stdin,
    trace: restoredTrace,
    stepIndex: clampedStep,
    speed: saved.speed,
    breakpoints: saved.breakpoints,
    leftPanePct: saved.leftPanePct,
    blocksPanePct: saved.blocksPanePct ?? 47,
    stackPanePct: saved.stackPanePct ?? 46,
    viewMode: saved.viewMode,
    bottomTab: saved.bottomTab,
    consoleExpanded: saved.consoleExpanded,
    consoleHeightPx: saved.consoleHeightPx ?? (saved.consoleExpanded ? 220 : 126),
    consoleHidden: saved.consoleHidden ?? false,
    theme: saved.theme ?? loadSavedTheme(),
    tutorialSeen: loadTutorialSeen(),
    lastSeenVersion: loadLastSeenVersion(),
  };
}

export function App() {
  const [initial] = useState<InitialAppBootstrap>(createInitialAppBootstrap);
  const [selectedPresetId, setSelectedPresetId] = useState(initial.selectedPresetId);
  const [code, setCode] = useState(initial.code);
  const [compiledCode, setCompiledCode] = useState(initial.compiledCode);
  const [stdin, setStdin] = useState(initial.stdin);
  const [trace, setTrace] = useState<ExecutionTrace>(initial.trace);
  const [stepIndex, setStepIndex] = useState(initial.stepIndex);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(initial.speed);
  const [breakpoints, setBreakpoints] = useState<number[]>(initial.breakpoints);
  const [leftPanePct, setLeftPanePct] = useState(initial.leftPanePct);
  const [blocksPanePct, setBlocksPanePct] = useState(initial.blocksPanePct);
  const [stackPanePct, setStackPanePct] = useState(initial.stackPanePct);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [isDraggingBlocksSplit, setIsDraggingBlocksSplit] = useState(false);
  const [isDraggingConsoleSplit, setIsDraggingConsoleSplit] = useState(false);
  const [viewMode, setViewMode] = useState<VizViewMode>(initial.viewMode);
  const [bottomTab, setBottomTab] = useState<BottomDockTab>(initial.bottomTab);
  const [consoleExpanded, setConsoleExpanded] = useState(initial.consoleExpanded);
  const [consoleHeightPx, setConsoleHeightPx] = useState(initial.consoleHeightPx);
  const [consoleHidden, setConsoleHidden] = useState(initial.consoleHidden);
  const [theme, setTheme] = useState<AppThemeId>(initial.theme);
  const [isTutorialOpen, setIsTutorialOpen] = useState<boolean>(() => !initial.tutorialSeen);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isWhatsNewOpen, setIsWhatsNewOpen] = useState<boolean>(
    () => initial.tutorialSeen && initial.lastSeenVersion !== APP_VERSION,
  );
  const [isSessionSaved, setIsSessionSaved] = useState(false);
  const workspaceRef = useRef<HTMLElement>(null);
  const rightStageRef = useRef<HTMLDivElement>(null);
  const consoleDragStartRef = useRef<{ startY: number; startHeight: number } | null>(null);

  const handleCloseTutorial = useCallback(() => {
    setIsTutorialOpen(false);
    saveTutorialSeen(true);
  }, []);

  const handleCloseWhatsNew = useCallback(() => {
    setIsWhatsNewOpen(false);
    saveLastSeenVersion(APP_VERSION);
  }, []);

  const isDirty = code !== compiledCode;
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

  const latestWorkspacePayload = useMemo(
    () => ({
      version: 1 as const,
      selectedPresetId,
      code,
      compiledCode,
      stdin,
      breakpoints,
      stepIndex,
      speed,
      leftPanePct,
      blocksPanePct,
      stackPanePct,
      viewMode,
      bottomTab,
      consoleExpanded,
      consoleHeightPx,
      consoleHidden,
      theme,
    }),
    [
      selectedPresetId,
      code,
      compiledCode,
      stdin,
      breakpoints,
      stepIndex,
      speed,
      leftPanePct,
      blocksPanePct,
      stackPanePct,
      viewMode,
      bottomTab,
      consoleExpanded,
      consoleHeightPx,
      consoleHidden,
      theme,
    ],
  );

  const latestPayloadRef = useRef(latestWorkspacePayload);
  latestPayloadRef.current = latestWorkspacePayload;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    saveThemePreference(theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        theme === 'daylight'
          ? '#f4f6fb'
          : theme === 'midnight'
            ? '#08101a'
            : theme === 'monokai'
              ? '#121116'
              : '#0a0a0d',
      );
    }
  }, [theme]);

  useEffect(() => {
    if (isDraggingSplit || isDraggingBlocksSplit || isDraggingConsoleSplit) return;
    setIsSessionSaved(saveWorkspace(latestWorkspacePayload));
  }, [isDraggingSplit, isDraggingBlocksSplit, isDraggingConsoleSplit, latestWorkspacePayload]);

  useEffect(() => {
    const flushWorkspace = () => {
      saveWorkspace(latestPayloadRef.current);
    };
    window.addEventListener('pagehide', flushWorkspace);
    window.addEventListener('beforeunload', flushWorkspace);
    return () => {
      window.removeEventListener('pagehide', flushWorkspace);
      window.removeEventListener('beforeunload', flushWorkspace);
    };
  }, []);

  const runVisualization = useCallback(
    (sourceToRun?: string, stdinOverride?: string, jumpMode: 'start' | 'prompt' | 'end' = 'start') => {
      const targetCode = sourceToRun ?? code;
      const targetStdin = stdinOverride ?? stdin;
      const nextTrace = visualizeJava(targetCode, { stdin: targetStdin });
      setCompiledCode(targetCode);
      setTrace(nextTrace);
      setIsPlaying(false);

      if (jumpMode === 'prompt' && nextTrace.status === 'waiting-input' && nextTrace.pendingInput) {
        setStepIndex(nextTrace.pendingInput.stepIndex);
      } else if (jumpMode === 'end') {
        setStepIndex(Math.max(0, nextTrace.snapshots.length - 1));
      } else if (nextTrace.status === 'waiting-input' && nextTrace.pendingInput && targetStdin.length === 0) {
        setStepIndex(nextTrace.pendingInput.stepIndex);
      } else {
        setStepIndex(0);
      }
    },
    [code, stdin],
  );

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      const preset = JAVA_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      const nextStdin = preset.defaultStdin ?? '';
      setSelectedPresetId(presetId);
      setCode(preset.code);
      setStdin(nextStdin);
      setBreakpoints([]);
      runVisualization(preset.code, nextStdin, 'start');
    },
    [runVisualization],
  );

  const handleChangeStdin = useCallback(
    (nextStdin: string, restartAtZero: boolean) => {
      setStdin(nextStdin);
      runVisualization(code, nextStdin, restartAtZero ? 'start' : 'prompt');
    },
    [code, runVisualization],
  );

  const handleSubmitInteractiveLine = useCallback(
    (lineText: string) => {
      const prefix = stdin.length > 0 && !stdin.endsWith('\n') ? '\n' : '';
      const nextStdin = `${stdin}${prefix}${lineText}\n`;
      setStdin(nextStdin);
      const nextTrace = visualizeJava(code, { stdin: nextStdin });
      setCompiledCode(code);
      setTrace(nextTrace);
      setIsPlaying(false);

      if (nextTrace.status === 'waiting-input' && nextTrace.pendingInput) {
        setStepIndex(nextTrace.pendingInput.stepIndex);
      } else {
        setStepIndex(Math.max(0, nextTrace.snapshots.length - 1));
      }
    },
    [code, stdin],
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
    if (!isDraggingSplit) return;
    const onMove = (e: PointerEvent) => {
      const rect = workspaceRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftPanePct(Math.max(24, Math.min(60, pct)));
    };
    const onUp = () => setIsDraggingSplit(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDraggingSplit]);

  useEffect(() => {
    if (!isDraggingBlocksSplit) return;
    const onMove = (e: PointerEvent) => {
      const rect = rightStageRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setBlocksPanePct(Math.max(22, Math.min(75, pct)));
    };
    const onUp = () => setIsDraggingBlocksSplit(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDraggingBlocksSplit]);

  useEffect(() => {
    if (!isDraggingConsoleSplit) return;
    const onMove = (e: PointerEvent) => {
      const drag = consoleDragStartRef.current;
      if (!drag) return;
      const deltaY = drag.startY - e.clientY;
      const nextH = Math.max(84, Math.min(440, Math.round(drag.startHeight + deltaY)));
      setConsoleHeightPx(nextH);
      setConsoleExpanded(nextH >= 180);
    };
    const onUp = () => {
      consoleDragStartRef.current = null;
      setIsDraggingConsoleSplit(false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDraggingConsoleSplit]);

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
      if (isTutorialOpen || isAboutOpen || isWhatsNewOpen) return;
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
  }, [handleStepTo, stepIndex, isTutorialOpen, isAboutOpen, isWhatsNewOpen]);

  const visibleOutputEntries = useMemo(
    () => currentSnapshot?.outputEntries ?? [],
    [currentSnapshot],
  );

  const flatVariables = useMemo(() => {
    if (!currentSnapshot) return [];
    const rows: Array<{
      id: string;
      scope: string;
      type: string;
      name: string;
      value: string;
      isActiveFrame: boolean;
    }> = [];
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

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={`app-shell bg-canvas flex flex-col h-screen overflow-hidden ${
          isDraggingSplit || isDraggingBlocksSplit
            ? 'select-none cursor-col-resize'
            : isDraggingConsoleSplit
              ? 'select-none cursor-row-resize'
              : ''
        }`}
      >
        <Toolbar
          presets={JAVA_PRESETS}
          selectedPresetId={selectedPresetId}
          onSelectPreset={handleSelectPreset}
          onRun={() => runVisualization()}
          isDirty={isDirty}
          isPlaying={isPlaying}
          onTogglePlay={() => {
            if (stepIndex >= totalSteps - 1) setStepIndex(0);
            setIsPlaying((p) => !p);
          }}
          stepIndex={stepIndex}
          totalSteps={totalSteps}
          onStepTo={handleStepTo}
          onJumpToBreakpoint={handleJumpToBreakpoint}
          hasBreakpoints={breakpoints.length > 0}
          speed={speed}
          onSpeedChange={setSpeed}
          snapshot={currentSnapshot}
          trace={trace}
          onOpenTutorial={() => {
            setIsAboutOpen(false);
            setIsWhatsNewOpen(false);
            setIsTutorialOpen(true);
          }}
          onOpenAbout={() => {
            setIsTutorialOpen(false);
            setIsWhatsNewOpen(false);
            setIsAboutOpen(true);
          }}
          onOpenWhatsNew={() => {
            setIsTutorialOpen(false);
            setIsAboutOpen(false);
            setIsWhatsNewOpen(true);
          }}
          theme={theme}
          onThemeChange={setTheme}
        />

        <main
          ref={workspaceRef}
          className="workspace-grid flex-1 min-h-0 grid overflow-hidden"
          style={{ ['--left-pane-width' as string]: `${leftPanePct}%` }}
        >
          <motion.div
            data-tour-id="editor"
            className="flex flex-col min-h-0 border-b border-edge-subtle lg:border-b-0 lg:border-r bg-surface"
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
          >
            <JavaEditor
              code={code}
              onChange={setCode}
              activeLine={currentSnapshot?.activeLine ?? null}
              activeRange={currentSnapshot?.activeRange ?? null}
              breakpoints={breakpoints}
              onToggleBreakpoint={handleToggleBreakpoint}
              onRunShortcut={() => runVisualization()}
              error={trace.error}
              isDirty={isDirty}
              isPresetCustomized={isPresetCustomized}
              onRevertPreset={() => handleSelectPreset(activePreset.id)}
              theme={theme}
            />
          </motion.div>

          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize editor and visualization panels"
            className={`pane-resizer hidden lg:block w-1.5 cursor-col-resize bg-canvas border-x border-edge-subtle relative transition-colors ${
              isDraggingSplit ? 'is-active bg-brand/20 border-brand/45' : 'hover:bg-brand/15 hover:border-brand/40'
            }`}
            onPointerDown={(e) => {
              e.preventDefault();
              setIsDraggingSplit(true);
            }}
            onDoubleClick={() => setLeftPanePct(36)}
            title="Drag to resize · Double-click to reset"
          />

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
                  <span>Execution</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-emerald-500/12 border border-emerald-500/30 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <span>LIVE</span>
                </span>
                {currentSnapshot && (
                  <span className="hidden xl:inline font-mono text-[11px] text-ink-faint truncate pl-1">
                    L{currentSnapshot.activeLine ?? '—'} · {currentSnapshot.event.detail}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConsoleHidden((v) => !v)}
                  aria-label="Toggle bottom console bar"
                  aria-pressed={!consoleHidden}
                  title={consoleHidden ? 'Show bottom console bar' : 'Hide bottom console bar'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                    consoleHidden
                      ? trace.status === 'waiting-input'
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
                  {consoleHidden && trace.status === 'waiting-input' && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  )}
                </button>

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
                        onClick={() => setViewMode(tab.id)}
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
              </div>
            </div>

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
                    onStepTo={handleStepTo}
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
                      setIsDraggingBlocksSplit(true);
                    }}
                    onDoubleClick={() => setBlocksPanePct(47)}
                    title="Drag to resize Control Flow & Memory · Double-click to reset"
                  />
                )}
                {(viewMode === 'split' || viewMode === 'memory') && (
                  <MemoryStage
                    snapshot={currentSnapshot}
                    layoutKey={viewMode}
                    stackPanePct={stackPanePct}
                    onStackPanePctChange={setStackPanePct}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </motion.div>
        </main>

        {/* Full-Width Bottom Console Dock */}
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
                  consoleDragStartRef.current = {
                    startY: e.clientY,
                    startHeight: consoleHeightPx,
                  };
                  setIsDraggingConsoleSplit(true);
                }}
                onDoubleClick={() => {
                  setConsoleHeightPx(126);
                  setConsoleExpanded(false);
                }}
                title="Drag vertically to resize Console · Double-click to reset"
              />
              <UserInputPanel
                stdin={stdin}
                onChangeStdin={handleChangeStdin}
                onSubmitInteractiveLine={handleSubmitInteractiveLine}
                pendingInput={trace.status === 'waiting-input' ? trace.pendingInput : undefined}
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
                        onClick={() => setBottomTab(tab.id)}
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
                    onClick={() => {
                      const nextExpanded = !consoleExpanded;
                      setConsoleExpanded(nextExpanded);
                      setConsoleHeightPx(nextExpanded ? 220 : 126);
                    }}
                    aria-label={consoleExpanded ? 'Collapse console dock' : 'Expand console dock'}
                    title={consoleExpanded ? 'Collapse dock height' : 'Expand dock height'}
                  >
                    {consoleExpanded ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
                  </button>
                  <button
                    type="button"
                    className="p-1 rounded hover:bg-card text-ink-faint hover:text-ink cursor-pointer"
                    onClick={() => setConsoleHidden(true)}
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
                    onJumpToStep={handleStepTo}
                  />
                ) : bottomTab === 'variables' ? (
                  <div className="flex-1 min-h-0 overflow-auto overscroll-contain px-3.5 py-2 font-mono text-[11.5px]">
                    {flatVariables.length === 0 ? (
                      <div className="text-ink-faint text-xs py-1">No variables in stack frames at step {stepIndex + 1}.</div>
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
                      onStepTo={handleStepTo}
                    />
                    <div className="flex-1 min-h-0 overflow-auto overscroll-contain px-3.5 py-1.5 border-t border-edge-subtle font-mono text-[11px] flex flex-col gap-0.5">
                      {trace.snapshots.map((snap, idx) => {
                        const isCurr = idx === stepIndex;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleStepTo(idx)}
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
                    trace.error
                      ? 'bg-rose-400'
                      : trace.status === 'waiting-input'
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                  }`}
                />
                <span>
                  {trace.error
                    ? 'Execution error'
                    : trace.status === 'waiting-input'
                      ? 'Waiting for Scanner input'
                      : 'Sandbox ready'}
                </span>
              </span>
              <span className="text-edge-strong">|</span>
              <span>Deterministic VM</span>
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
              {consoleHidden && (
                <button
                  type="button"
                  onClick={() => setConsoleHidden(false)}
                  aria-label="Show bottom console bar"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-card border border-edge-subtle text-ink-muted hover:text-ink hover:border-brand/45 cursor-pointer transition-colors"
                >
                  <PanelBottomOpen size={11} className="text-brand-bright" />
                  <span>Show Console</span>
                </button>
              )}
              <span>{totalSteps} steps</span>
              <span>Depth {trace.stats.maxStackDepth}</span>
              <span>Heap {Object.keys(currentSnapshot?.heap ?? {}).length} objs</span>
            </div>
          </footer>
        </div>

        <OnboardingTutorial
          isOpen={isTutorialOpen}
          onClose={handleCloseTutorial}
          onTryScannerDemo={() => {
            setConsoleHidden(false);
            handleSelectPreset('scanner-input');
          }}
          onStepTargetChange={(target) => {
            if ((target === 'blocks' || target === 'memory') && viewMode !== 'split') {
              setViewMode('split');
            }
            if (target === 'console' && consoleHidden) {
              setConsoleHidden(false);
            }
          }}
        />

        <AboutModal
          isOpen={isAboutOpen}
          onClose={() => setIsAboutOpen(false)}
          onOpenTutorial={() => setIsTutorialOpen(true)}
          onOpenWhatsNew={() => setIsWhatsNewOpen(true)}
        />

        <WhatsNewModal
          isOpen={isWhatsNewOpen}
          onClose={handleCloseWhatsNew}
        />

        <GlobalHoverTooltip />
      </div>
    </MotionConfig>
  );
}

export default App;
