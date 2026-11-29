# Changelog

All notable changes to JavaViz are documented in this file.

## [1.2.2] - 2026-11-29

### Added
- **Java Syntax Autocomplete (`@codemirror/autocomplete`)**: Context-aware dropdown completion that appears automatically while typing (e.g. typing `cla` suggests `class`) and manually via `Ctrl + Space`, covering Java keywords, built-in classes, snippets (`sout`, `psvm`, `fori`, `scanner`, `ifelse`, `trycatch`), in-file variables/methods/classes, and `.` member lookup (`System.out`, `Scanner`, collections, custom classes).
- **Java Code Beautifier**: Built-in Lezer AST/token formatter (`Beautify` button in editor header and `Shift + Alt + F`) with 4-space indentation, clean spacing around operators and control structures, preserved strings/comments/generics/array initializers, and resilience on partial code.
- **Auto-Closing Brackets & Quotes**: Enabled CodeMirror `closeBrackets()` and `bracketMatching()` for automatic pairing of `()`, `[]`, `{}`, `""`, and `''` plus paired deletion on `Backspace`.
- **Multi-Theme Workbench & Editor**: Added persistent switching across 4 color themes (**Obsidian Dark**, **Daylight Light**, **Arctic Midnight**, and **Monokai Ember**), dynamically reconfiguring both UI CSS variables and CodeMirror syntax highlighting.

### Changed
- Replaced native OS `<select>` menus and browser hover `title` popups with custom themed dropdown menus (`CustomSelect`) and styled floating hover tooltips (`GlobalHoverTooltip`) displaying secondary hints and shortcut badges.
- Redesigned `WhatsNewModal` with featured release cards, change-category filters (`All`, `New`, `Improved`, `Fixed`), quick shortcut chips, and an expandable **Full Changelog** version browser.
- Refreshed `README.md`, updated `AboutModal` shortcuts, and added theme-aware contrast styling for badges and tooltips in light and dark modes.

### Fixed
- Added `addAll`, `containsAll`, `removeAll`, and `retainAll` for `PriorityQueue`, `List`, `Set`, `Stack`, and `Queue` (preserving comparator sorting), plus `Map.putAll` and `new HashMap<>(map)` copy construction.
- Fixed `RuntimeError` stack traces showing `(line ?)` so exact failing method line numbers are reported.

## [1.2.1] - 2026-11-29

### Added
- **Custom JavaViz Logo & Favicon**: Added official circular branding across `public/javaviz-logo.png`, `src/assets/javaviz-logo.png`, toolbar header, `AboutModal`, and `WhatsNewModal`.

### Fixed
- **MemoryStage Resizer Cleanup**: Removed duplicate divider/state logic in `MemoryStage.tsx` so Stack/Heap resizing and pointer SVG coordinates remain crisp.

## [1.2.0] - 2026-11-29

### Added
- **About Guide & Automatic What's New Popup**: Added usage guide modal beside Tutorial, clickable version pill, and automatic once-per-version release notes popup.
- **5-Step Interactive Quick Tour**: Spotlight onboarding tour highlighting Controls, Source Editor, Control Flow, Memory, and Scanner Console.
- **Full Resizable Multi-Pane Layout**: Drag handles across Editor/Visualization, Control Flow/Memory, Call Stack/Heap, and Bottom Console Dock height (double-click to reset).
- **Hide / Show Console Bar & Session Persistence**: Collapsible/hideable bottom console dock with Scanner wait indicator, plus validated `localStorage` session persistence and **Revert** button.

### Fixed
- Omitted `System.out` / `System.err` print statements from Control Flow blocks and unreferenced formatting strings from Heap view by default, plus fixed Call Stack horizontal/vertical scroll clipping.

## [1.1.0] - 2026-11-28

### Changed
- Migrated UI styling to Tailwind CSS v4 with high-contrast dark surfaces, execution arrow pulse markers, milestone timeline dots, vertical Stack-over-Heap cards, and unified bottom dock tabs (`Console`, `Variables`, `Events`).

## [1.0.0] - 2026-11-28

### Added
- Initial release with in-browser deterministic Java interpreter, AST control-flow blocks, draggable heap object cards, animated SVG pointer arrows, clickable breakpoints, and interactive `Scanner(System.in)` execution.
