# Changelog

All notable changes to JavaViz are documented in this file.

## [1.3.0] - 2026-11-30

### Added
- **Auto Dual-Engine Execution (`Auto` / `Visual VM` / `OpenJDK Wasm`)**: Made `Auto` the default engine mode—trying fast deterministic **Visual VM** first on every run and automatically falling back to **OpenJDK 25 Wasm** whenever unsupported Java syntax or library calls fail, then seamlessly returning to Visual VM on supported programs.
- **OpenJDK 25 WebAssembly Compiler & TeaVM WasmGC Worker (`@live-codes/java-wasm`)**: Lazy-loaded browser Web Worker (`public/java-wasm/`) running real OpenJDK 25 `javac` and TeaVM WasmGC with zero backend server, normalizing non-`Main` `public class` names, `package` headers, and compact snippets.
- **AST-Instrumented Wasm Visual Tracer (`javaWasmTracer.ts` + `__JavaVizTracer`)**: Instruments Java CST statements, methods, loops, branches, and `__JavaVizInspectable` user classes/records/enums so OpenJDK Wasm runs still stream live Call Stack frames, Heap object graphs, SVG pointer arrows, Control Flow highlights, and Console output.

### Changed
- **Smart `localStorage` Engine Cache**: Switching between `Auto`, `Visual VM`, and `OpenJDK Wasm` (or reloading the page) reuses the cached OpenJDK Wasm result and visual trace whenever editor source code and `stdin` input have not changed.
- **Footer `Hide Console` Toggle**: Added a direct `Hide Console` / `Show Console` toggle button inside the bottom VM status bar whenever the console dock is open or collapsed, alongside the console header toggle.
- **Fixed-Size Resizable Call Stack Blocks**: Changed Call Stack frame and Static Class Area blocks from full-width rows into compact fixed-width wrapping cards (`310px` default), with right-edge width and corner resize handles, double-click reset, header **Reset Sizes**, and `localStorage` persistence.
- **Modular Workbench Refactor**: Split `App.tsx` orchestration into dedicated hooks (`useJavaExecution`, `useSplitLayout`), components (`ExecutionStage`, `BottomConsoleDock`), and `bootstrap.ts`.
- Unified interactive timeline scrubber, Play/Pause, step transport, breakpoints, Variables, and Events across both Visual VM and Wasm Trace executions, added a **JDK Output** summary card toggle (`WasmExecutionPanel`), and refreshed the **What's New** and **About** dialogs for v1.3.0.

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
