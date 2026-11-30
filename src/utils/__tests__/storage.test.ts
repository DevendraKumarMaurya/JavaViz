import { beforeEach, describe, expect, it } from 'vitest';
import { JAVA_PRESETS } from '../../engine';
import {
  clearCachedWasmResult,
  clearSavedWorkspace,
  loadCachedWasmResult,
  loadSavedWorkspace,
  loadTutorialSeen,
  saveCachedWasmResult,
  saveTutorialSeen,
  saveWorkspace,
  WASM_RESULT_CACHE_KEY,
  WORKSPACE_STORAGE_KEY,
} from '../storage';

describe('localStorage workspace persistence utilities', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('saves and loads a full workspace instance cleanly', () => {
    const ok = saveWorkspace({
      version: 1,
      selectedPresetId: 'recursion-fib',
      code: 'public class Main { public static void main(String[] args) {} }',
      compiledCode: 'public class Main { public static void main(String[] args) {} }',
      stdin: '42\n',
      breakpoints: [1, 4],
      stepIndex: 3,
      speed: 2,
      leftPanePct: 44,
      blocksPanePct: 52,
      stackPanePct: 38,
      viewMode: 'memory',
      bottomTab: 'variables',
      consoleExpanded: true,
      consoleHeightPx: 240,
      consoleHidden: true,
    });
    expect(ok).toBe(true);

    const loaded = loadSavedWorkspace();
    expect(loaded).toEqual({
      version: 1,
      selectedPresetId: 'recursion-fib',
      code: 'public class Main { public static void main(String[] args) {} }',
      compiledCode: 'public class Main { public static void main(String[] args) {} }',
      stdin: '42\n',
      breakpoints: [1, 4],
      stepIndex: 3,
      speed: 2,
      leftPanePct: 44,
      blocksPanePct: 52,
      stackPanePct: 38,
      viewMode: 'memory',
      bottomTab: 'variables',
      consoleExpanded: true,
      consoleHeightPx: 240,
      consoleHidden: true,
    });
  });

  it('gracefully handles corrupted JSON or invalid schema versions', () => {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, '{not-valid-json');
    expect(loadSavedWorkspace()).toBeNull();

    window.localStorage.setItem(
      WORKSPACE_STORAGE_KEY,
      JSON.stringify({ version: 99, code: 'class A {}' }),
    );
    expect(loadSavedWorkspace()).toBeNull();
  });

  it('sanitizes and clamps invalid field values while preserving valid code', () => {
    window.localStorage.setItem(
      WORKSPACE_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        selectedPresetId: 'non-existent-preset',
        code: 'class Test { public static void main(String[] args) {} }',
        compiledCode: '   ',
        stdin: 12345,
        breakpoints: [5, -1, 2, 2, 'bad', 3.5],
        stepIndex: -4,
        speed: 999,
        leftPanePct: 95,
        viewMode: 'invalid-mode',
        bottomTab: 'unknown',
        consoleExpanded: 'yes',
      }),
    );

    const loaded = loadSavedWorkspace();
    expect(loaded).toEqual({
      version: 1,
      selectedPresetId: JAVA_PRESETS[0].id,
      code: 'class Test { public static void main(String[] args) {} }',
      compiledCode: 'class Test { public static void main(String[] args) {} }',
      stdin: '',
      breakpoints: [2, 5],
      stepIndex: 0,
      speed: 1,
      leftPanePct: 60,
      blocksPanePct: 47,
      stackPanePct: 46,
      viewMode: 'split',
      bottomTab: 'console',
      consoleExpanded: false,
      consoleHeightPx: 126,
      consoleHidden: false,
    });
  });

  it('clears saved workspace and stores tutorial seen flag', () => {
    saveTutorialSeen(true);
    expect(loadTutorialSeen()).toBe(true);
    saveTutorialSeen(false);
    expect(loadTutorialSeen()).toBe(false);

    saveWorkspace({
      version: 1,
      selectedPresetId: JAVA_PRESETS[0].id,
      code: JAVA_PRESETS[0].code,
      compiledCode: JAVA_PRESETS[0].code,
      stdin: '',
      breakpoints: [],
      stepIndex: 1,
      speed: 1,
      leftPanePct: 36,
      viewMode: 'split',
      bottomTab: 'console',
      consoleExpanded: false,
      consoleHidden: false,
    });
    expect(loadSavedWorkspace()).not.toBeNull();
    clearSavedWorkspace();
    expect(loadSavedWorkspace()).toBeNull();
  });

  it('caches and restores Wasm results strictly by exact (code, stdin) and persists engine mode', () => {
    const code = 'public class Main { public static void main(String[] args) { System.out.println(1); } }';
    const ok = saveCachedWasmResult(code, 'inputA\n', {
      ok: true,
      mainClass: 'Main',
      wrappedCompactCode: false,
      stdout: '1\n',
      stderr: '',
      output: '1\n',
      error: null,
      rawError: '',
      exitCode: 0,
      compileMs: 50,
      generateMs: 20,
      runMs: 5,
      outputEntries: [{ id: 'w1', text: '1\n', stream: 'out', stepIndex: 0, line: 1 }],
      trace: {
        code,
        status: 'completed',
        snapshots: [],
        classes: ['Main'],
        entryPoint: 'Main.main',
        stats: {
          totalSteps: 0,
          maxStackDepth: 1,
          objectsAllocated: 0,
          methodsCalled: 1,
          executionTimeMs: 75,
        },
      },
    });
    expect(ok).toBe(true);
    expect(window.localStorage.getItem(WASM_RESULT_CACHE_KEY)).toBeTruthy();

    const hit = loadCachedWasmResult(code, 'inputA\n');
    expect(hit).not.toBeNull();
    expect(hit!.stdout).toBe('1\n');
    expect(hit!.trace?.program?.classes.some((c) => c.name === 'Main')).toBe(true);

    // Changing code or stdin misses cache
    expect(loadCachedWasmResult(code + ' ', 'inputA\n')).toBeNull();
    expect(loadCachedWasmResult(code, 'inputB\n')).toBeNull();

    // Workspace persists engineMode & autoUsingWasm
    saveWorkspace({
      version: 1,
      selectedPresetId: JAVA_PRESETS[0].id,
      code,
      compiledCode: code,
      stdin: 'inputA\n',
      breakpoints: [],
      stepIndex: 0,
      speed: 1,
      leftPanePct: 36,
      viewMode: 'split',
      bottomTab: 'console',
      consoleExpanded: false,
      engineMode: 'wasm',
      autoUsingWasm: false,
    });
    const ws = loadSavedWorkspace();
    expect(ws?.engineMode).toBe('wasm');
    expect(ws?.autoUsingWasm).toBe(false);

    clearCachedWasmResult();
    expect(loadCachedWasmResult(code, 'inputA\n')).toBeNull();
  });

  it('persists and clamps custom Call Stack block sizes cleanly', () => {
    const code = JAVA_PRESETS[0].code;
    saveWorkspace({
      version: 1,
      selectedPresetId: JAVA_PRESETS[0].id,
      code,
      compiledCode: code,
      stdin: '',
      breakpoints: [],
      stepIndex: 0,
      speed: 1,
      leftPanePct: 36,
      stackBlockSizes: {
        'frame-1': { width: 265 },
        'frame-2': { width: 420, height: 190 },
      },
      viewMode: 'split',
      bottomTab: 'console',
      consoleExpanded: false,
    });

    const loaded = loadSavedWorkspace();
    expect(loaded?.stackBlockSizes).toEqual({
      'frame-1': { width: 265 },
      'frame-2': { width: 420, height: 190 },
    });

    window.localStorage.setItem(
      WORKSPACE_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        selectedPresetId: JAVA_PRESETS[0].id,
        code,
        stackBlockSizes: {
          'frame-1': { width: 50, height: 10 },
          'frame-2': { width: 9999, height: 9999 },
          bad: 'invalid',
        },
      }),
    );
    const clamped = loadSavedWorkspace();
    expect(clamped?.stackBlockSizes).toEqual({
      'frame-1': { width: 210, height: 82 },
      'frame-2': { width: 760, height: 480 },
    });
  });
});
