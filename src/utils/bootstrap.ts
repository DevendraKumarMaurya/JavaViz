import { JAVA_PRESETS, visualizeJava } from '../engine';
import type { JavaExecutionInitial } from '../hooks/useJavaExecution';
import type { SplitLayoutInitial } from '../hooks/useSplitLayout';
import {
  loadCachedWasmResult,
  loadLastSeenVersion,
  loadSavedWorkspace,
  loadTutorialSeen,
} from './storage';
import { loadSavedTheme, type AppThemeId } from './themes';

export interface InitialAppBootstrap {
  execution: JavaExecutionInitial;
  layout: SplitLayoutInitial;
  theme: AppThemeId;
  tutorialSeen: boolean;
  lastSeenVersion: string | null;
}

/**
 * Hydrates initial execution trace, cached Wasm results, layout panes, theme,
 * and onboarding state synchronously from localStorage on app boot.
 */
export function createInitialAppBootstrap(): InitialAppBootstrap {
  const saved = loadSavedWorkspace();
  const fallbackPreset = JAVA_PRESETS[0];

  if (!saved) {
    const defaultStdin = fallbackPreset.defaultStdin ?? '';
    const initialTrace = visualizeJava(fallbackPreset.code, { stdin: defaultStdin });
    return {
      execution: {
        selectedPresetId: fallbackPreset.id,
        code: fallbackPreset.code,
        compiledCode: fallbackPreset.code,
        stdin: defaultStdin,
        trace: initialTrace,
        stepIndex: 0,
        speed: 1,
        breakpoints: [],
        engineMode: 'auto',
        autoUsingWasm: false,
        wasmResult: null,
        wasmCompiledCode: null,
        wasmStatus: 'idle',
      },
      layout: {
        leftPanePct: 36,
        blocksPanePct: 47,
        stackPanePct: 46,
        stackBlockSizes: {},
        viewMode: 'split',
        bottomTab: 'console',
        consoleExpanded: false,
        consoleHeightPx: 126,
        consoleHidden: false,
      },
      theme: loadSavedTheme(),
      tutorialSeen: loadTutorialSeen(),
      lastSeenVersion: loadLastSeenVersion(),
    };
  }

  const compileSource = saved.compiledCode ?? saved.code;
  const engineMode = saved.engineMode ?? 'auto';
  const autoUsingWasm = saved.autoUsingWasm ?? false;
  const shouldRestoreWasm =
    engineMode === 'wasm' || (engineMode === 'auto' && autoUsingWasm);
  const cachedWasm = shouldRestoreWasm
    ? loadCachedWasmResult(compileSource, saved.stdin)
    : null;

  const restoredTrace =
    cachedWasm?.trace && cachedWasm.trace.snapshots.length > 0
      ? cachedWasm.trace
      : visualizeJava(compileSource, { stdin: saved.stdin });
  const maxIdx = Math.max(0, restoredTrace.snapshots.length - 1);
  const clampedStep = Math.max(0, Math.min(saved.stepIndex, maxIdx));

  return {
    execution: {
      selectedPresetId: saved.selectedPresetId,
      code: saved.code,
      compiledCode: compileSource,
      stdin: saved.stdin,
      trace: restoredTrace,
      stepIndex: clampedStep,
      speed: saved.speed,
      breakpoints: saved.breakpoints,
      engineMode,
      autoUsingWasm: Boolean(autoUsingWasm && cachedWasm),
      wasmResult: cachedWasm,
      wasmCompiledCode: cachedWasm ? compileSource : null,
      wasmStatus: cachedWasm ? 'ready' : 'idle',
    },
    layout: {
      leftPanePct: saved.leftPanePct,
      blocksPanePct: saved.blocksPanePct ?? 47,
      stackPanePct: saved.stackPanePct ?? 46,
      stackBlockSizes: saved.stackBlockSizes ?? {},
      viewMode: saved.viewMode,
      bottomTab: saved.bottomTab,
      consoleExpanded: saved.consoleExpanded,
      consoleHeightPx: saved.consoleHeightPx ?? (saved.consoleExpanded ? 220 : 126),
      consoleHidden: saved.consoleHidden ?? false,
    },
    theme: saved.theme ?? loadSavedTheme(),
    tutorialSeen: loadTutorialSeen(),
    lastSeenVersion: loadLastSeenVersion(),
  };
}
