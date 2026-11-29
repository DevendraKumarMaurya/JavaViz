import { JAVA_PRESETS } from '../engine';
import { isValidAppTheme, type AppThemeId } from './themes';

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
  blocksPanePct?: number;
  stackPanePct?: number;
  viewMode: VizViewMode;
  bottomTab: BottomDockTab;
  consoleExpanded: boolean;
  consoleHeightPx?: number;
  consoleHidden?: boolean;
  theme?: AppThemeId;
}

export const WORKSPACE_STORAGE_KEY = 'javaviz:workspace:v1';
export const TUTORIAL_STORAGE_KEY = 'javaviz:tutorial-seen';
export const LAST_SEEN_VERSION_KEY = 'javaviz:last-seen-version';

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

export function loadLastSeenVersion(): string | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    return storage.getItem(LAST_SEEN_VERSION_KEY);
  } catch {
    return null;
  }
}

export function saveLastSeenVersion(version: string): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(LAST_SEEN_VERSION_KEY, version);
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

    const blocksPanePct =
      typeof record.blocksPanePct === 'number' && Number.isFinite(record.blocksPanePct)
        ? Math.max(22, Math.min(75, record.blocksPanePct))
        : 47;

    const stackPanePct =
      typeof record.stackPanePct === 'number' && Number.isFinite(record.stackPanePct)
        ? Math.max(20, Math.min(76, record.stackPanePct))
        : 46;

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

    const consoleHeightPx =
      typeof record.consoleHeightPx === 'number' && Number.isFinite(record.consoleHeightPx)
        ? Math.max(84, Math.min(440, Math.round(record.consoleHeightPx)))
        : consoleExpanded
          ? 220
          : 126;

    const consoleHidden =
      typeof record.consoleHidden === 'boolean' ? record.consoleHidden : false;

    const theme = isValidAppTheme(record.theme) ? record.theme : undefined;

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
      blocksPanePct,
      stackPanePct,
      viewMode,
      bottomTab,
      consoleExpanded,
      consoleHeightPx,
      consoleHidden,
      theme,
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
