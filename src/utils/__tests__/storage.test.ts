import { beforeEach, describe, expect, it } from 'vitest';
import { JAVA_PRESETS } from '../../engine';
import {
  clearSavedWorkspace,
  loadSavedWorkspace,
  loadTutorialSeen,
  saveTutorialSeen,
  saveWorkspace,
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
});
