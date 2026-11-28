import { JAVA_PRESETS } from '../engine';

export type VizViewMode = 'split' | 'blocks' | 'memory';
export type BottomDockTab = 'console' | 'variables' | 'events';

export interface SavedWorkspaceState {
  version: 1;
  selectedPresetId: string;
  code: string;
  compiledCode?: string;
  stdin: string;
  breakpoints: number[];
  stepIndex: number;
  speed: number;
  leftPanePct: number;
  viewMode: VizViewMode;
  bottomTab: BottomDockTab;
  consoleExpanded: boolean;
}

export const WORKSPACE_STORAGE_KEY = 'javaviz:workspace:v1';
export const TUTORIAL_STORAGE_KEY = 'javaviz:tutorial-seen';

const VALID_SPEEDS = new Set([0.5, 1, 2, 4]);
const VALID_VIEW_MODES = new Set<VizViewMode>(['split', 'blocks', 'memory']);
const VALID_BOTTOM_TABS = new Set<BottomDockTab>(['console', 'variables', 'events']);

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadTutorialSeen(): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    return storage.getItem(TUTORIAL_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveTutorialSeen(seen: boolean): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    if (seen) {
      storage.setItem(TUTORIAL_STORAGE_KEY, '1');
    } else {
      storage.removeItem(TUTORIAL_STORAGE_KEY);
    }
    return true;
  } catch {
    return false;
  }
}

export function loadSavedWorkspace(): SavedWorkspaceState | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const rawText = storage.getItem(WORKSPACE_STORAGE_KEY);
    if (!rawText) return null;
    const parsed: unknown = JSON.parse(rawText);
    if (typeof parsed !== 'object' || parsed === null) return null;

    const record = parsed as Record<string, unknown>;
    if (record.version !== 1) return null;
    if (typeof record.code !== 'string' || record.code.trim().length === 0) return null;

    const presetIds = new Set(JAVA_PRESETS.map((p) => p.id));
    const selectedPresetId =
      typeof record.selectedPresetId === 'string' && presetIds.has(record.selectedPresetId)
        ? record.selectedPresetId
        : JAVA_PRESETS[0].id;

    const compiledCode =
      typeof record.compiledCode === 'string' && record.compiledCode.trim().length > 0
        ? record.compiledCode
        : record.code;

    const stdin = typeof record.stdin === 'string' ? record.stdin : '';

    const breakpoints = Array.isArray(record.breakpoints)
      ? Array.from(
          new Set(
            record.breakpoints.filter(
              (n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1,
            ),
          ),
        ).sort((a, b) => a - b)
      : [];

    const stepIndex =
      typeof record.stepIndex === 'number' &&
      Number.isInteger(record.stepIndex) &&
      record.stepIndex >= 0
        ? record.stepIndex
        : 0;

    const speed =
      typeof record.speed === 'number' && VALID_SPEEDS.has(record.speed) ? record.speed : 1;

    const leftPanePct =
      typeof record.leftPanePct === 'number' && Number.isFinite(record.leftPanePct)
        ? Math.max(24, Math.min(60, record.leftPanePct))
        : 36;

    const viewMode =
      typeof record.viewMode === 'string' && VALID_VIEW_MODES.has(record.viewMode as VizViewMode)
        ? (record.viewMode as VizViewMode)
        : 'split';

    const bottomTab =
      typeof record.bottomTab === 'string' &&
      VALID_BOTTOM_TABS.has(record.bottomTab as BottomDockTab)
        ? (record.bottomTab as BottomDockTab)
        : 'console';

    const consoleExpanded =
      typeof record.consoleExpanded === 'boolean' ? record.consoleExpanded : false;

    return {
      version: 1,
      selectedPresetId,
      code: record.code,
      compiledCode,
      stdin,
      breakpoints,
      stepIndex,
      speed,
      leftPanePct,
      viewMode,
      bottomTab,
      consoleExpanded,
    };
  } catch {
    return null;
  }
}

export function saveWorkspace(state: SavedWorkspaceState): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedWorkspace(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(WORKSPACE_STORAGE_KEY);
  } catch {
    // Ignore storage restriction errors
  }
}
