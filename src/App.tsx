import { useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import { JAVA_PRESETS } from './engine';
import { useJavaExecution } from './hooks/useJavaExecution';
import { useSplitLayout } from './hooks/useSplitLayout';
import { AboutModal } from './components/AboutModal';
import { BottomConsoleDock } from './components/BottomConsoleDock';
import { ExecutionStage } from './components/ExecutionStage';
import { GlobalHoverTooltip } from './components/GlobalHoverTooltip';
import { JavaEditor } from './components/JavaEditor';
import { OnboardingTutorial } from './components/OnboardingTutorial';
import { Toolbar } from './components/Toolbar';
import { WhatsNewModal } from './components/WhatsNewModal';
import { createInitialAppBootstrap, type InitialAppBootstrap } from './utils/bootstrap';
import { APP_VERSION } from './utils/changelog';
import { saveLastSeenVersion, saveTutorialSeen, saveWorkspace } from './utils/storage';
import { saveThemePreference, type AppThemeId } from './utils/themes';

export function App() {
  const [initial] = useState<InitialAppBootstrap>(createInitialAppBootstrap);
  const [theme, setTheme] = useState<AppThemeId>(initial.theme);
  const [isTutorialOpen, setIsTutorialOpen] = useState<boolean>(() => !initial.tutorialSeen);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isWhatsNewOpen, setIsWhatsNewOpen] = useState<boolean>(
    () => initial.tutorialSeen && initial.lastSeenVersion !== APP_VERSION,
  );
  const [isSessionSaved, setIsSessionSaved] = useState(false);

  const layout = useSplitLayout(initial.layout);
  const { setBottomTab, setConsoleHidden, setViewMode } = layout;

  const handleWasmStart = useCallback(() => {
    setBottomTab('console');
  }, [setBottomTab]);

  const exec = useJavaExecution({
    initial: initial.execution,
    shortcutsDisabled: isTutorialOpen || isAboutOpen || isWhatsNewOpen,
    onWasmStart: handleWasmStart,
  });

  const handleCloseTutorial = useCallback(() => {
    setIsTutorialOpen(false);
    saveTutorialSeen(true);
  }, []);

  const handleCloseWhatsNew = useCallback(() => {
    setIsWhatsNewOpen(false);
    saveLastSeenVersion(APP_VERSION);
  }, []);

  const latestWorkspacePayload = {
    version: 1 as const,
    selectedPresetId: exec.selectedPresetId,
    code: exec.code,
    compiledCode: exec.compiledCode,
    stdin: exec.stdin,
    breakpoints: exec.breakpoints,
    stepIndex: exec.stepIndex,
    speed: exec.speed,
    leftPanePct: layout.leftPanePct,
    blocksPanePct: layout.blocksPanePct,
    stackPanePct: layout.stackPanePct,
    stackBlockSizes: layout.stackBlockSizes,
    viewMode: layout.viewMode,
    bottomTab: layout.bottomTab,
    consoleExpanded: layout.consoleExpanded,
    consoleHeightPx: layout.consoleHeightPx,
    consoleHidden: layout.consoleHidden,
    theme,
    engineMode: exec.engineMode,
    autoUsingWasm: exec.autoUsingWasm,
  };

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
    if (
      layout.isDraggingSplit ||
      layout.isDraggingBlocksSplit ||
      layout.isDraggingConsoleSplit
    ) {
      return;
    }
    setIsSessionSaved(saveWorkspace(latestPayloadRef.current));
  }, [
    layout.isDraggingSplit,
    layout.isDraggingBlocksSplit,
    layout.isDraggingConsoleSplit,
    exec.selectedPresetId,
    exec.code,
    exec.compiledCode,
    exec.stdin,
    exec.breakpoints,
    exec.stepIndex,
    exec.speed,
    layout.leftPanePct,
    layout.blocksPanePct,
    layout.stackPanePct,
    layout.stackBlockSizes,
    layout.viewMode,
    layout.bottomTab,
    layout.consoleExpanded,
    layout.consoleHeightPx,
    layout.consoleHidden,
    theme,
    exec.engineMode,
    exec.autoUsingWasm,
  ]);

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

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={`app-shell bg-canvas flex flex-col h-screen overflow-hidden ${
          layout.isDraggingSplit || layout.isDraggingBlocksSplit
            ? 'select-none cursor-col-resize'
            : layout.isDraggingConsoleSplit
              ? 'select-none cursor-row-resize'
              : ''
        }`}
      >
        <Toolbar
          presets={JAVA_PRESETS}
          selectedPresetId={exec.selectedPresetId}
          onSelectPreset={exec.handleSelectPreset}
          onRun={exec.handleRunActiveEngine}
          isDirty={exec.isDirty}
          isPlaying={exec.isPlaying}
          onTogglePlay={exec.handleTogglePlay}
          stepIndex={exec.stepIndex}
          totalSteps={exec.totalSteps}
          onStepTo={exec.handleStepTo}
          onJumpToBreakpoint={exec.handleJumpToBreakpoint}
          hasBreakpoints={exec.breakpoints.length > 0}
          speed={exec.speed}
          onSpeedChange={exec.setSpeed}
          snapshot={exec.currentSnapshot}
          trace={exec.trace}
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
          engineMode={exec.engineMode}
          onEngineModeChange={exec.handleEngineModeChange}
          usingWasm={exec.isUsingWasm}
          isWasmRunning={exec.wasmStatus === 'running'}
          wasmStatusLabel={exec.wasmStatusLabel}
          hasWasmTrace={exec.hasWasmTrace}
        />

        <main
          ref={layout.workspaceRef}
          className="workspace-grid flex-1 min-h-0 grid overflow-hidden"
          style={{ ['--left-pane-width' as string]: `${layout.leftPanePct}%` }}
        >
          <motion.div
            data-tour-id="editor"
            className="flex flex-col min-h-0 border-b border-edge-subtle lg:border-b-0 lg:border-r bg-surface"
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
          >
            <JavaEditor
              code={exec.code}
              onChange={exec.setCode}
              activeLine={exec.editorActiveLine}
              activeRange={exec.editorActiveRange}
              breakpoints={exec.breakpoints}
              onToggleBreakpoint={exec.handleToggleBreakpoint}
              onRunShortcut={exec.handleRunActiveEngine}
              error={exec.editorError}
              isDirty={exec.isDirty}
              isPresetCustomized={exec.isPresetCustomized}
              onRevertPreset={() => exec.handleSelectPreset(exec.activePreset.id)}
              theme={theme}
              engineMode={exec.engineMode}
              usingWasm={exec.isUsingWasm}
              onRunWithWasm={() => exec.handleEngineModeChange('wasm')}
            />
          </motion.div>

          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize editor and visualization panels"
            className={`pane-resizer hidden lg:block w-1.5 cursor-col-resize bg-canvas border-x border-edge-subtle relative transition-colors ${
              layout.isDraggingSplit
                ? 'is-active bg-brand/20 border-brand/45'
                : 'hover:bg-brand/15 hover:border-brand/40'
            }`}
            onPointerDown={(e) => {
              e.preventDefault();
              layout.setIsDraggingSplit(true);
            }}
            onDoubleClick={() => layout.setLeftPanePct(36)}
            title="Drag to resize · Double-click to reset"
          />

          <ExecutionStage
            engineMode={exec.engineMode}
            isUsingWasm={exec.isUsingWasm}
            hasWasmTrace={exec.hasWasmTrace}
            showWasmVisualStage={exec.showWasmVisualStage}
            wasmStatus={exec.wasmStatus}
            wasmProgress={exec.wasmProgress}
            wasmResult={exec.wasmResult}
            wasmFatalError={exec.wasmFatalError}
            wasmStatusLabel={exec.wasmStatusLabel}
            wasmRawView={exec.wasmRawView}
            onToggleWasmRawView={() => exec.setWasmRawView((v) => !v)}
            onOpenVisualizerFromWasm={() => exec.setWasmRawView(false)}
            isWasmDirty={exec.isWasmDirty}
            hasScannerInCode={exec.hasScannerInCode}
            stdin={exec.stdin}
            onRunWasm={() => void exec.runWasmExecution()}
            onSwitchToVisual={() => exec.handleEngineModeChange('visual')}
            selectedPresetId={exec.selectedPresetId}
            trace={exec.trace}
            currentSnapshot={exec.currentSnapshot}
            stepIndex={exec.stepIndex}
            onStepTo={exec.handleStepTo}
            consoleHidden={layout.consoleHidden}
            onToggleConsoleHidden={() => layout.setConsoleHidden((h) => !h)}
            visibleOutputEntries={exec.visibleOutputEntries}
            viewMode={layout.viewMode}
            onViewModeChange={layout.setViewMode}
            rightStageRef={layout.rightStageRef}
            blocksPanePct={layout.blocksPanePct}
            onResetBlocksPanePct={() => layout.setBlocksPanePct(47)}
            stackPanePct={layout.stackPanePct}
            onStackPanePctChange={layout.setStackPanePct}
            stackBlockSizes={layout.stackBlockSizes}
            onStackBlockSizesChange={layout.setStackBlockSizes}
            isDraggingBlocksSplit={layout.isDraggingBlocksSplit}
            onStartDraggingBlocksSplit={() => layout.setIsDraggingBlocksSplit(true)}
          />
        </main>

        <BottomConsoleDock
          consoleHidden={layout.consoleHidden}
          onSetConsoleHidden={layout.setConsoleHidden}
          consoleExpanded={layout.consoleExpanded}
          onToggleConsoleExpanded={() => {
            const next = !layout.consoleExpanded;
            layout.setConsoleExpanded(next);
            layout.setConsoleHeightPx(next ? 220 : 126);
          }}
          consoleHeightPx={layout.consoleHeightPx}
          onResetConsoleHeight={() => {
            layout.setConsoleHeightPx(126);
            layout.setConsoleExpanded(false);
          }}
          isDraggingConsoleSplit={layout.isDraggingConsoleSplit}
          onStartDraggingConsoleSplit={(startY, startHeight) => {
            layout.consoleDragStartRef.current = { startY, startHeight };
            layout.setIsDraggingConsoleSplit(true);
          }}
          bottomTab={layout.bottomTab}
          onBottomTabChange={layout.setBottomTab}
          stdin={exec.stdin}
          onChangeStdin={exec.handleChangeStdin}
          onSubmitInteractiveLine={exec.handleSubmitInteractiveLine}
          hasScannerInCode={exec.hasScannerInCode}
          trace={exec.trace}
          currentSnapshot={exec.currentSnapshot}
          stepIndex={exec.stepIndex}
          totalSteps={exec.totalSteps}
          onStepTo={exec.handleStepTo}
          visibleOutputEntries={exec.visibleOutputEntries}
          flatVariables={exec.flatVariables}
          editorError={exec.editorError}
          engineMode={exec.engineMode}
          isUsingWasm={exec.isUsingWasm}
          hasWasmTrace={exec.hasWasmTrace}
          wasmStatus={exec.wasmStatus}
          wasmResult={exec.wasmResult}
          isSessionSaved={isSessionSaved}
        />

        <OnboardingTutorial
          isOpen={isTutorialOpen}
          onClose={handleCloseTutorial}
          onTryScannerDemo={() => {
            setConsoleHidden(false);
            exec.handleSelectPreset('scanner-input');
          }}
          onStepTargetChange={(target) => {
            if ((target === 'blocks' || target === 'memory') && layout.viewMode !== 'split') {
              setViewMode('split');
            }
            if (target === 'console' && layout.consoleHidden) {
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
