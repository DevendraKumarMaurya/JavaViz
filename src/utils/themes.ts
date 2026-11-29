import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';

export type AppThemeId = 'obsidian' | 'daylight' | 'midnight' | 'monokai';

export interface AppThemeOption {
  id: AppThemeId;
  label: string;
  isDark: boolean;
  swatchBg: string;
  swatchAccent: string;
}

export const APP_THEMES: readonly AppThemeOption[] = [
  {
    id: 'obsidian',
    label: 'Obsidian Dark',
    isDark: true,
    swatchBg: '#0a0a0d',
    swatchAccent: '#7c5cff',
  },
  {
    id: 'daylight',
    label: 'Daylight Light',
    isDark: false,
    swatchBg: '#f6f7fb',
    swatchAccent: '#6d4aff',
  },
  {
    id: 'midnight',
    label: 'Arctic Midnight',
    isDark: true,
    swatchBg: '#08101a',
    swatchAccent: '#38bdf8',
  },
  {
    id: 'monokai',
    label: 'Monokai Ember',
    isDark: true,
    swatchBg: '#121116',
    swatchAccent: '#f59e0b',
  },
];

const VALID_THEME_IDS = new Set<AppThemeId>(['obsidian', 'daylight', 'midnight', 'monokai']);
export const THEME_STORAGE_KEY = 'javaviz:theme';

export function isValidAppTheme(value: unknown): value is AppThemeId {
  return typeof value === 'string' && VALID_THEME_IDS.has(value as AppThemeId);
}

export function loadSavedTheme(): AppThemeId {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'obsidian';
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isValidAppTheme(raw) ? raw : 'obsidian';
  } catch {
    return 'obsidian';
  }
}

export function saveThemePreference(theme: AppThemeId): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage access errors
  }
}

const daylightHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#6d28d9', fontWeight: '600' },
  { tag: [tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword], color: '#7c3aed', fontWeight: '600' },
  { tag: tags.modifier, color: '#0369a1' },
  { tag: [tags.typeName, tags.className], color: '#0f766e', fontWeight: '600' },
  { tag: tags.function(tags.variableName), color: '#1d4ed8' },
  { tag: tags.variableName, color: '#1e293b' },
  { tag: tags.string, color: '#15803d' },
  { tag: tags.character, color: '#15803d' },
  { tag: [tags.number, tags.bool, tags.null], color: '#b45309' },
  { tag: tags.operator, color: '#475569' },
  { tag: tags.comment, color: '#64748b', fontStyle: 'italic' },
]);

const daylightEditorTheme = EditorView.theme(
  {
    '&': {
      color: '#181b28',
      backgroundColor: '#ffffff',
    },
    '.cm-content': {
      caretColor: '#6d4aff',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#6d4aff',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'rgba(109, 74, 255, 0.16)',
    },
    '.cm-gutters': {
      backgroundColor: '#f1f3f9',
      color: '#64748b',
      borderRight: '1px solid #d9deeb',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(109, 74, 255, 0.05)',
    },
    '.cm-activeLineGutter': {
      backgroundColor: '#e7ebf6',
      color: '#181b28',
    },
    '.cm-matchingBracket': {
      backgroundColor: 'rgba(109, 74, 255, 0.18)',
      outline: '1px solid rgba(109, 74, 255, 0.45)',
    },
  },
  { dark: false },
);

const midnightHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#38bdf8', fontWeight: '600' },
  { tag: [tags.controlKeyword, tags.definitionKeyword], color: '#7dd3fc', fontWeight: '600' },
  { tag: tags.modifier, color: '#818cf8' },
  { tag: [tags.typeName, tags.className], color: '#2dd4bf' },
  { tag: tags.function(tags.variableName), color: '#93c5fd' },
  { tag: tags.variableName, color: '#e2e8f0' },
  { tag: [tags.string, tags.character], color: '#4ade80' },
  { tag: [tags.number, tags.bool, tags.null], color: '#fbbf24' },
  { tag: tags.operator, color: '#94a3b8' },
  { tag: tags.comment, color: '#64748b', fontStyle: 'italic' },
]);

const midnightEditorTheme = EditorView.theme(
  {
    '&': {
      color: '#e2e8f0',
      backgroundColor: '#0c1522',
    },
    '.cm-content': { caretColor: '#38bdf8' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#38bdf8' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'rgba(56, 189, 248, 0.22)',
    },
    '.cm-gutters': {
      backgroundColor: '#09101a',
      color: '#64748b',
      borderRight: '1px solid #1b2c44',
    },
    '.cm-activeLine': { backgroundColor: 'rgba(56, 189, 248, 0.06)' },
    '.cm-activeLineGutter': { backgroundColor: '#111d2f' },
    '.cm-matchingBracket': {
      backgroundColor: 'rgba(56, 189, 248, 0.2)',
      outline: '1px solid rgba(56, 189, 248, 0.45)',
    },
  },
  { dark: true },
);

const monokaiHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#f92672', fontWeight: '600' },
  { tag: [tags.controlKeyword, tags.definitionKeyword], color: '#f92672', fontWeight: '600' },
  { tag: tags.modifier, color: '#66d9ef', fontStyle: 'italic' },
  { tag: [tags.typeName, tags.className], color: '#66d9ef' },
  { tag: tags.function(tags.variableName), color: '#a6e22e' },
  { tag: tags.variableName, color: '#f8f8f2' },
  { tag: [tags.string, tags.character], color: '#e6db74' },
  { tag: [tags.number, tags.bool, tags.null], color: '#ae81ff' },
  { tag: tags.operator, color: '#f8f8f2' },
  { tag: tags.comment, color: '#75715e', fontStyle: 'italic' },
]);

const monokaiEditorTheme = EditorView.theme(
  {
    '&': {
      color: '#f8f8f2',
      backgroundColor: '#18171e',
    },
    '.cm-content': { caretColor: '#f59e0b' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#f59e0b' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'rgba(245, 158, 11, 0.22)',
    },
    '.cm-gutters': {
      backgroundColor: '#131218',
      color: '#75715e',
      borderRight: '1px solid #2e2b38',
    },
    '.cm-activeLine': { backgroundColor: 'rgba(245, 158, 11, 0.06)' },
    '.cm-activeLineGutter': { backgroundColor: '#211f2a' },
    '.cm-matchingBracket': {
      backgroundColor: 'rgba(245, 158, 11, 0.22)',
      outline: '1px solid rgba(245, 158, 11, 0.5)',
    },
  },
  { dark: true },
);

/**
 * Returns the CodeMirror 6 theme + syntax highlight extension for an AppThemeId.
 */
export function getCodeMirrorThemeExtension(themeId: AppThemeId): Extension {
  switch (themeId) {
    case 'daylight':
      return [daylightEditorTheme, syntaxHighlighting(daylightHighlight)];
    case 'midnight':
      return [midnightEditorTheme, syntaxHighlighting(midnightHighlight)];
    case 'monokai':
      return [monokaiEditorTheme, syntaxHighlighting(monokaiHighlight)];
    case 'obsidian':
    default:
      return oneDark;
  }
}
