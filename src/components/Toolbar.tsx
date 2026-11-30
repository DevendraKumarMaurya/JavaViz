import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Cpu,
  HelpCircle,
  Info,
  Loader2,
  Moon,
  Palette,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  StepForward,
  Sun,
  Zap,
} from 'lucide-react';
import type { CodePreset, ExecutionEngineMode, ExecutionSnapshot, ExecutionTrace } from '../engine';
import { APP_VERSION } from '../utils/changelog';
import { APP_THEMES, type AppThemeId } from '../utils/themes';
import { CustomSelect } from './CustomSelect';
import javavizLogo from '../assets/javaviz-logo.png';

interface ToolbarProps {
  presets: CodePreset[];
  selectedPresetId: string;
  onSelectPreset: (id: string) => void;
  onRun: () => void;
  isDirty: boolean;
  isPlaying: boolean;
  onTogglePlay: () => void;
  stepIndex: number;
  totalSteps: number;
  onStepTo: (idx: number) => void;
  onJumpToBreakpoint: () => void;
  hasBreakpoints: boolean;
  speed: number;
  onSpeedChange: (speed: number) => void;
  snapshot?: ExecutionSnapshot;
  trace: ExecutionTrace;
  onOpenTutorial: () => void;
  onOpenAbout: () => void;
  onOpenWhatsNew: () => void;
  theme: AppThemeId;
  onThemeChange: (theme: AppThemeId) => void;
  engineMode?: ExecutionEngineMode;
  onEngineModeChange?: (mode: ExecutionEngineMode) => void;
  usingWasm?: boolean;
  isWasmRunning?: boolean;
  wasmStatusLabel?: string;
  hasWasmTrace?: boolean;
}

const iconBtnClass =
  'inline-flex items-center justify-center p-1.5 rounded-md border border-edge-subtle bg-card/70 text-ink-muted cursor-pointer transition-colors select-none enabled:hover:text-ink enabled:hover:bg-card-hover enabled:hover:border-edge-strong disabled:opacity-35 disabled:cursor-not-allowed';

export function Toolbar({
  presets,
  selectedPresetId,
  onSelectPreset,
  onRun,
  isDirty,
  isPlaying,
  onTogglePlay,
  stepIndex,
  totalSteps,
  onStepTo,
  onJumpToBreakpoint,
  hasBreakpoints,
  speed,
  onSpeedChange,
  snapshot,
  trace,
  onOpenTutorial,
  onOpenAbout,
  onOpenWhatsNew,
  theme,
  onThemeChange,
  engineMode = 'auto',
  onEngineModeChange,
  usingWasm = false,
  isWasmRunning = false,
  wasmStatusLabel,
  hasWasmTrace = false,
}: ToolbarProps) {
  const isWasmMode = engineMode === 'wasm' || usingWasm;
  const hasInteractiveTrace = !isWasmMode || (hasWasmTrace && !isWasmRunning && totalSteps > 0);
  const canBack = hasInteractiveTrace && stepIndex > 0;
  const canForward = hasInteractiveTrace && stepIndex < totalSteps - 1;
  const progressPct = totalSteps > 1 ? Math.round((stepIndex / (totalSteps - 1)) * 100) : 0;

  const activeFrame = snapshot?.callStack[snapshot.callStack.length - 1];
  const milestoneIndices =
    totalSteps <= 16
      ? Array.from({ length: totalSteps }, (_, i) => i)
      : Array.from({ length: 12 }, (_, i) => Math.round((i / 11) * (totalSteps - 1)));

  return (
    <motion.div
      className="bg-surface border-b border-edge-subtle shrink-0 z-20"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: 'easeOut' }}
    >
      {/* Top Identity Bar */}
      <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-edge-subtle bg-canvas">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2">
            <motion.img
              src={javavizLogo}
              alt="JavaViz logo"
              width={28}
              height={28}
              decoding="async"
              whileHover={{ scale: 1.08 }}
              className="w-7 h-7 rounded-full object-cover bg-white ring-1 ring-edge-strong shadow-xs shrink-0"
            />
            <h1 className="text-[13.5px] font-bold tracking-tight text-ink m-0 leading-none">
              javaviz
            </h1>
            <span className="text-[9.5px] font-bold tracking-wider uppercase px-1.5 py-0.5 rounded bg-card border border-edge-subtle text-ink-faint">
              BETA
            </span>
            <button
              type="button"
              onClick={onOpenWhatsNew}
              aria-label="Open version and changelog"
              title="View version info and what's new"
              className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-brand/12 border border-brand-bright/30 text-brand-bright hover:bg-brand/22 cursor-pointer transition-colors"
            >
              v{APP_VERSION}
            </button>
          </div>

          <span className="text-edge-strong text-xs select-none">/</span>
          <span className="font-mono text-xs text-ink-muted">
            Main.java <span className="text-ink-faint">/ src</span>
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-mono text-ink-faint">
          {onEngineModeChange ? (
            <CustomSelect<ExecutionEngineMode>
              ariaLabel="Select execution engine"
              title="Auto tries Visual VM first and automatically switches to OpenJDK 25 Wasm if needed; or pin either engine explicitly"
              value={engineMode}
              onChange={onEngineModeChange}
              align="right"
              leadingIcon={
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isWasmMode ? 'bg-sky-400' : 'bg-emerald-400'
                  }`}
                />
              }
              options={[
                {
                  value: 'auto',
                  badge: 'AUTO',
                  label: 'Auto (Visual VM -> OpenJDK Wasm)',
                  triggerLabel: usingWasm ? 'Auto (Wasm)' : 'Auto (VM)',
                },
                {
                  value: 'visual',
                  badge: 'STEP',
                  label: 'Visual VM (Step Debugger)',
                  triggerLabel: 'Visual VM',
                },
                {
                  value: 'wasm',
                  badge: 'WASM',
                  label: 'OpenJDK 25 (Full Wasm)',
                  triggerLabel: 'OpenJDK Wasm',
                },
              ]}
              buttonClassName="px-2 py-1 rounded-md bg-panel border border-edge-subtle text-ink-muted hover:text-ink hover:border-edge-strong text-[11px] font-sans font-medium"
              menuClassName="w-[272px]"
              optionTextClassName="text-[11.5px] font-sans font-medium"
            />
          ) : (
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-panel border border-edge-subtle">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>JDK 21 Sandbox</span>
            </span>
          )}
          <CustomSelect
            ariaLabel="Select application theme"
            title="Switch application & editor theme"
            value={theme}
            onChange={onThemeChange}
            align="right"
            leadingIcon={
              theme === 'daylight' ? (
                <Sun size={12} className="text-amber-400" />
              ) : theme === 'obsidian' ? (
                <Moon size={12} className="text-brand-bright" />
              ) : (
                <Palette size={12} className="text-brand-bright" />
              )
            }
            options={APP_THEMES.map((t) => ({
              value: t.id,
              label: t.label,
              swatch: { bg: t.swatchBg, accent: t.swatchAccent },
            }))}
            buttonClassName="px-2 py-1 rounded-md bg-panel border border-edge-subtle text-ink-muted hover:text-ink hover:border-edge-strong text-[11px] font-sans font-medium"
            menuClassName="w-[186px]"
            optionTextClassName="text-[11.5px] font-sans font-medium"
          />
          <motion.button
            type="button"
            onClick={onOpenTutorial}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-panel border border-edge-subtle text-ink-muted hover:text-ink hover:border-edge-strong cursor-pointer transition-colors"
            title="Show interactive tutorial"
            aria-label="Open tutorial"
          >
            <HelpCircle size={13} className="text-brand-bright" />
            <span className="hidden sm:inline text-[11px] font-sans font-medium">Tutorial</span>
          </motion.button>
          <motion.button
            type="button"
            onClick={onOpenAbout}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-panel border border-edge-subtle text-ink-muted hover:text-ink hover:border-edge-strong cursor-pointer transition-colors"
            title="About JavaViz and usage guide"
            aria-label="Open about guide"
          >
            <Info size={13} className="text-sky-400" />
            <span className="hidden sm:inline text-[11px] font-sans font-medium">About</span>
          </motion.button>
        </div>
      </div>

      {/* Execution Control Bar */}
      <div data-tour-id="controls">
      <header className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-edge-subtle bg-surface">
        <div className="flex items-center gap-2 flex-wrap">
          <CustomSelect
            ariaLabel="Select Java preset"
            title="Choose an example Java program"
            value={selectedPresetId}
            onChange={onSelectPreset}
            leadingIcon={<span className="w-2 h-2 rounded-full bg-brand-bright inline-block" />}
            options={presets.map((p) => ({
              value: p.id,
              badge: p.category,
              label: p.title,
              triggerLabel: `${p.category}: ${p.title}`,
            }))}
            buttonClassName="bg-panel text-ink border border-edge-subtle rounded-lg px-2.5 py-1.5 text-xs font-medium max-w-[250px] hover:border-edge-strong"
            menuClassName="w-[300px]"
            optionTextClassName="text-xs font-medium"
          />

          <motion.button
            type="button"
            className={iconBtnClass}
            onClick={() => onRun()}
            disabled={isWasmMode && isWasmRunning}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            title="Reset & Re-run (Ctrl/Cmd + Enter)"
            aria-label="Reset trace"
          >
            <RotateCcw size={14} />
          </motion.button>

          {isWasmMode && (isWasmRunning || isDirty || !hasWasmTrace || totalSteps <= 1) ? (
            <motion.button
              type="button"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-brand-bright/50 bg-gradient-to-r from-[#7c5cff] to-[#6366f1] text-white text-xs font-semibold cursor-pointer shadow-[0_0_16px_rgba(124,92,255,0.28)] hover:from-[#8b6fff] hover:to-[#7477ff] disabled:opacity-60 disabled:cursor-wait select-none"
              onClick={onRun}
              disabled={isWasmRunning}
              whileHover={{ scale: isWasmRunning ? 1 : 1.03 }}
              whileTap={{ scale: isWasmRunning ? 1 : 0.96 }}
              title="Compile, Run & Visualize with OpenJDK 25 Wasm (Ctrl/Cmd + Enter)"
              aria-label={isWasmRunning ? 'Compiling' : 'Compile and Run'}
            >
              {isWasmRunning ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  <span>Running…</span>
                </>
              ) : (
                <>
                  <Cpu size={13} />
                  <span>{isDirty || !hasWasmTrace ? 'Compile & Run' : 'Run JDK'}</span>
                </>
              )}
            </motion.button>
          ) : (
            <motion.button
              type="button"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-brand-bright/50 bg-gradient-to-r from-[#7c5cff] to-[#6366f1] text-white text-xs font-semibold cursor-pointer shadow-[0_0_16px_rgba(124,92,255,0.28)] hover:from-[#8b6fff] hover:to-[#7477ff] select-none"
              onClick={isDirty ? onRun : onTogglePlay}
              disabled={!isDirty && totalSteps <= 1}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              title={isDirty ? 'Re-compile & Run (Ctrl/Cmd + Enter)' : 'Play / Pause (Space)'}
              aria-label={isDirty ? 'Re-Visualize' : isPlaying ? 'Pause' : 'Play'}
            >
              {isDirty ? (
                <>
                  <Play size={13} fill="currentColor" />
                  <span>Run</span>
                </>
              ) : isPlaying ? (
                <>
                  <Pause size={13} fill="currentColor" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play size={13} fill="currentColor" />
                  <span>Run</span>
                </>
              )}
            </motion.button>
          )}

          <div className="flex items-center gap-1 ml-1" role="group" aria-label="Execution controls">
            <motion.button
              type="button"
              className={iconBtnClass}
              onClick={() => onStepTo(0)}
              disabled={!canBack}
              whileTap={canBack ? { scale: 0.92 } : undefined}
              title="Jump to Start"
              aria-label="Jump to Start"
            >
              <SkipBack size={13} />
            </motion.button>
            <motion.button
              type="button"
              className={iconBtnClass}
              onClick={() => onStepTo(stepIndex - 1)}
              disabled={!canBack}
              whileTap={canBack ? { scale: 0.92 } : undefined}
              title="Step Back (Left Arrow)"
              aria-label="Step Back"
            >
              <ChevronLeft size={14} />
            </motion.button>
            <motion.button
              type="button"
              className={iconBtnClass}
              onClick={() => onStepTo(stepIndex + 1)}
              disabled={!canForward}
              whileTap={canForward ? { scale: 0.92 } : undefined}
              title="Step Forward (Right Arrow)"
              aria-label="Step Forward"
            >
              <ChevronRight size={14} />
            </motion.button>
            <motion.button
              type="button"
              className={iconBtnClass}
              onClick={() => onStepTo(totalSteps - 1)}
              disabled={!canForward}
              whileTap={canForward ? { scale: 0.92 } : undefined}
              title="Jump to End"
              aria-label="Jump to End"
            >
              <SkipForward size={13} />
            </motion.button>
            {hasBreakpoints && (
              <motion.button
                type="button"
                className={iconBtnClass}
                onClick={onJumpToBreakpoint}
                disabled={!canForward}
                whileTap={canForward ? { scale: 0.92 } : undefined}
                title="Continue to Next Breakpoint"
                aria-label="Continue to Next Breakpoint"
              >
                <StepForward size={13} />
              </motion.button>
            )}
          </div>

          {!hasInteractiveTrace ? (
            <span
              className="font-mono text-xs text-ink-muted pl-1.5 whitespace-nowrap"
              data-testid="step-counter"
            >
              OpenJDK 25 ·{' '}
              <span className="text-brand-bright font-semibold">
                {wasmStatusLabel ?? (isWasmRunning ? 'Compiling…' : 'Wasm Ready')}
              </span>
            </span>
          ) : (
            <span className="font-mono text-xs text-ink-muted pl-1.5 whitespace-nowrap" data-testid="step-counter">
              Step <span className="text-ink font-semibold">{totalSteps > 0 ? stepIndex + 1 : 0}</span>{' '}
              <span className="text-ink-faint">/ {totalSteps}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <CustomSelect
            ariaLabel="Playback speed"
            title="Select step playback speed"
            value={speed}
            onChange={onSpeedChange}
            align="right"
            leadingIcon={<Zap size={12} className="text-amber-400" />}
            options={[
              { value: 0.5, label: '0.5x' },
              { value: 1, label: '1x' },
              { value: 2, label: '2x' },
              { value: 4, label: '4x' },
            ]}
            buttonClassName="px-2.5 py-1 rounded-md bg-panel border border-edge-subtle text-ink-muted hover:text-ink hover:border-edge-strong text-xs font-mono"
            menuClassName="w-[108px]"
            optionTextClassName="text-xs font-mono"
          />
        </div>
      </header>

      {/* Execution Timeline Track */}
      {!hasInteractiveTrace ? (
        <div className="px-3.5 py-2 bg-canvas/85 flex items-center justify-between gap-2 text-[10.5px] font-mono">
          <div className="flex items-center gap-2 min-w-0">
            <span className="uppercase tracking-wider text-ink-faint font-semibold">
              FULL JDK COMPILER MODE
            </span>
            <span className="text-ink-muted truncate">
              OpenJDK 25 javac + TeaVM WasmGC · In-browser Web Worker ·{' '}
              <span className="text-brand-bright">{wasmStatusLabel ?? 'Ready'}</span>
            </span>
          </div>
          <span className="text-ink-faint whitespace-nowrap">
            Switch to Visual VM for step-by-step memory graph
          </span>
        </div>
      ) : (
        <div className="px-3.5 py-2 bg-canvas/85 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10.5px] font-mono">
            <div className="flex items-center gap-2 min-w-0">
              <span className="uppercase tracking-wider text-ink-faint font-semibold">
                EXECUTION TIMELINE
              </span>
              <AnimatePresence mode="popLayout" initial={false}>
                {snapshot && (
                  <motion.span
                    key={`${snapshot.stepIndex}-${snapshot.event.kind}`}
                    className="text-ink-muted truncate max-w-[420px]"
                    initial={{ opacity: 0, y: -3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 3 }}
                    transition={{ duration: 0.14 }}
                  >
                    {activeFrame ? `${activeFrame.className}.${activeFrame.methodName}()` : 'program'}{' '}
                    <span className="text-ink-faint">·</span>{' '}
                    <span className="text-brand-bright">{snapshot.event.title}</span>
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
            <span className="text-ink-faint whitespace-nowrap">
              {trace.stats.executionTimeMs}ms · {totalSteps} steps
            </span>
          </div>

          <div className="relative flex items-center h-5">
            <div className="absolute inset-x-0 flex items-center justify-between pointer-events-none px-1">
              {milestoneIndices.map((mIdx) => (
                <span
                  key={mIdx}
                  className={`w-1.5 h-1.5 rounded-full ${
                    mIdx <= stepIndex ? 'bg-brand-bright' : 'bg-edge-strong'
                  }`}
                />
              ))}
            </div>
            <motion.div
              className="absolute left-0 h-[3px] rounded-full bg-gradient-to-r from-brand to-brand-bright pointer-events-none"
              initial={false}
              animate={{ width: `${progressPct}%` }}
              transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            />
            <input
              type="range"
              aria-label="Timeline step scrubber"
              className="scrubber-range relative w-full m-0 cursor-pointer z-10"
              min={0}
              max={Math.max(0, totalSteps - 1)}
              value={stepIndex}
              disabled={totalSteps <= 1}
              onChange={(e) => onStepTo(Number(e.target.value))}
            />
          </div>
        </div>
      )}
      </div>
    </motion.div>
  );
}
