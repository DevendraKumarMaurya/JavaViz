# JavaViz (v1.3.0)

JavaViz is an interactive Java code execution visualizer and browser-based JVM inspection workbench. It pairs a deterministic step-by-step TypeScript VM (`Visual VM`) for control-flow, stack, and heap memory visualization with an integrated 100% client-side OpenJDK 25 WebAssembly compiler (`OpenJDK Wasm`) powered by `@live-codes/java-wasm` (TeaVM WasmGC in a Web Worker) — compiling and running full Java programs directly in your browser with zero backend required.

See [CHANGELOG.md](./CHANGELOG.md) for full release history and version updates.

## Product Overview

Understanding how Java code behaves at runtime requires connecting source syntax to concrete changes in memory. JavaViz pairs a smart CodeMirror 6 Java editor with synchronized execution views:

- **Smart Java Editor, Autocomplete, Bracket Pairing & Beautifier**:
  - **Java Syntax Dropdown (`@codemirror/autocomplete`)**: Suggests Java keywords (`class`, `public`, `private`, `void`, `extends`, `implements`, etc.), built-in classes, snippets (`sout`, `psvm`, `fori`, `scanner`, `ifelse`, `trycatch`), local variables, custom class members, and `.` APIs (`System.out`, `Scanner`, `List`, `Map`, `Arrays`, `Math`) automatically while typing or on demand via `Ctrl + Space`.
  - **Auto-Closing Brackets & Quotes**: Automatically pairs `(`, `[`, `{`, `'`, and `"` as you type, highlights matching brackets, skips existing closing tokens, and deletes empty pairs with a single `Backspace`.
  - **AST-Aware Java Code Beautifier**: Formats messy or unindented code with one click on **Beautify** (or `Shift + Alt + F`) using `@codemirror/lang-java` while preserving comments, strings, generics, imports, and array initializers.
  - **Debugging & Editing Controls**: Active execution gutter arrows, clickable line-number breakpoints, inline compile/runtime error banners, and a **Revert** button for customized presets.
- **Auto Dual-Engine Execution (`Visual VM` -> `OpenJDK 25 Wasm`)**:
  - **Auto Mode (Default)**: Tries deterministic **Visual VM** first for instant step-by-step tracing, static fields, and interactive `Scanner` pauses—and automatically falls back to **OpenJDK 25 Wasm** if Visual VM hits unsupported syntax/APIs, seamlessly returning to Visual VM whenever code runs there cleanly. You can also pin either engine from the header selector.
  - **OpenJDK 25 Wasm (`@live-codes/java-wasm`)**: Lazy-loaded browser Web Worker running real OpenJDK 25 `javac` + TeaVM WasmGC with AST-instrumented execution tracing for arbitrary Java libraries, streams, lambdas, records, `PriorityQueue`, `HashMap`, custom entry classes, and compact snippets — compiling in real OpenJDK while streaming full step-by-step snapshots into JavaViz's Control Flow, Call Stack, Heap, Pointer Graph, and Timeline workbench (with automatic raw stdout/stderr fallback for exotic syntax).
- **Interactive Control Flow Blocks (`Blocks Flow` and `Blocks + Memory`)**: Converts parsed Java classes, methods, constructors, loops (`for`, `while`, `do-while`, enhanced `for`), conditionals (`if/else`, `switch`), and `try/catch/finally` blocks into nested, color-coded visual blocks under `CONTROL FLOW` with live runtime values, branch decisions (`TRUE` / `FALSE`), and loop counters while omitting `System.out.*` / `System.err.*` print rows by default. Clicking any block jumps directly to that execution step.
- **JVM Call Stack and Scope Frames**: Displays active method and constructor frames, `this` references, return values, local variables with `changed` badges, block/loop scopes, and static class fields as compact fixed-width blocks with per-block resize handles (`Reset Sizes` in header).
- **JVM Heap Memory and Reference Graph**: Renders allocated objects, 1D/2D arrays, referenced `String` instances (with an optional **String Pool** toggle), `StringBuilder`, `ArrayList`, `LinkedList`, `Stack`, `ArrayDeque`, `PriorityQueue`, `HashMap`, `HashSet`, `Scanner`, enums, and lambdas. Live SVG pointer arrows connect variables and fields to heap objects; cards can be dragged to untangle structures and clicked to focus or pin pointer paths.
- **Multi-Theme Workbench & Editor**: Switch cleanly between **Obsidian Dark**, **Daylight Light**, **Arctic Midnight**, and **Monokai Ember** from the header bar. Theme changes apply immediately across UI panels, badges, timeline tracks, and CodeMirror syntax highlighting and persist across browser reloads.
- **Resizable Multi-Pane Workspace & Hideable Console Dock**: Drag dividers to resize the Editor/Execution split, Control Flow/Memory split, Stack/Heap split, and Bottom Console Dock height (double-click any divider to reset), or toggle visibility of the bottom console bar from the Execution header or the bottom status strip.
- **Interactive `Scanner(System.in)` Support**: Programs reading `System.in` pause cleanly at `next()`, `nextLine()`, `nextInt()`, `nextDouble()`, or `hasNext*()` calls with an interactive prompt bar or pre-filled `stdin` buffer.
- **Onboarding Quick Tour, About Guide & What's New Changelog**: Includes a 5-step interactive tutorial on first visit, an **About** usage guide beside Tutorial, and an automatic **What's New** popup on new releases (reopenable via the header `v1.3.0` badge).
- **Automatic Local Session & Engine Cache Persistence**: Saves preset selection, edited code, `stdin` buffer, breakpoints, step position, playback speed, active theme, console dock state, split proportions, active engine mode, and unchanged `(code, stdin)` OpenJDK Wasm execution results in `localStorage`.

## Keyboard Shortcuts

- `Ctrl + Space` — Open Java syntax completion dropdown anywhere in the editor
- `Tab` / `Enter` — Accept the selected syntax suggestion (also steps through snippet fields)
- `Shift + Alt + F` — Beautify / format Java code in the editor
- `Ctrl/Cmd + Enter` — Compile and run the current Java source
- `Space` — Play or pause execution playback
- `ArrowLeft` / `ArrowRight` — Step backward or forward one trace snapshot

## Supported Java Features

### Language Constructs
- Multiple classes per file, nested classes, inheritance (`extends`), `super(...)` and `this(...)` constructor chaining, method overloading, dynamic dispatch, and `static` fields/initializers
- `enum` declarations and Java `record` types (synthesized fields, canonical constructors, accessors)
- Primitives (`byte`, `short`, `char`, `int`, `long`, `float`, `double`, `boolean`), `var` type inference, casts, `instanceof` (including pattern variables), and Java integer division/numeric promotion rules
- Control flow: `if`/`else`, `for`, enhanced `for-each`, `while`, `do-while`, labeled `break`/`continue`, classic and arrow `switch` statements/expressions, `try`/`catch`/`finally`, multi-catch, try-with-resources, and `throw`
- Single- and multi-dimensional arrays, array initializers, lambdas, and method references

### Built-in Standard Library Support
- `System.out` / `System.err` (`println`, `print`, `printf`) and `System.in`
- `java.util.Scanner` (`next`, `nextLine`, `nextInt`, `nextLong`, `nextDouble`, `nextFloat`, `nextShort`, `nextByte`, `nextBoolean`, `hasNext*`, `useDelimiter`, `close`)
- `String` and `StringBuilder` / `StringBuffer`
- `Math`, `Integer`, `Double`, `Long`, `Character`, `Boolean`, `Objects`
- `Arrays` (`toString`, `deepToString`, `sort` with optional comparator, `fill`, `copyOf`, `copyOfRange`, `binarySearch`, `equals`, `asList`)
- `Collections` (`sort`, `reverse`, `swap`, `max`, `min`, `fill`)
- Collections: `ArrayList`, `LinkedList`, `List`, `Stack`, `ArrayDeque`, `PriorityQueue`, `HashMap`, `LinkedHashMap`, `TreeMap`, `Map`, `HashSet`, `LinkedHashSet`, `TreeSet`, `Set`
- Standard runtime exceptions (`NullPointerException`, `ArithmeticException`, `ArrayIndexOutOfBoundsException`, `IndexOutOfBoundsException`, `InputMismatchException`, `NoSuchElementException`, `IllegalArgumentException`, `IllegalStateException`, `NumberFormatException`)

## Included Presets

- **Reverse Linked List**: Heap node allocation and pointer rewiring (`prev`, `curr`, `next`)
- **Scanner User Input**: Interactive `Scanner(System.in)` prompts for strings and integers
- **Recursive Fibonacci**: Call stack growth, recursion depth, and return value propagation
- **Binary Search**: Array indexing and pointer convergence (`low`, `mid`, `high`)
- **OOP and Polymorphism**: Inheritance, `super(...)`, overridden methods, and `static` counters
- **Two Sum (HashMap)**: `HashMap`, `ArrayList`, and enhanced `for` iteration
- **Strings and Try/Catch**: String pool equality (`==` vs `.equals`), `StringBuilder`, and `try/catch/finally` unwinding

## Architecture

The codebase separates the headless Java execution engine from the React visualization workbench:

```text
public/
  java-wasm/                      Lazy-loaded OpenJDK 25 javac + TeaVM WasmGC worker & classlib assets
  javaviz-logo.png                Browser favicon and static logo asset
src/
  assets/
    javaviz-logo.png              Bundled application logo used in modals & header
  engine/
    ast.ts                        Typed Java AST node definitions
    parser.ts                     java-parser CST-to-AST lowering and syntax error extraction
    values.ts                     Primitive coercions, formatting, and Java equality semantics
    builtins.ts                   Standard library types, collections, Scanner, and System I/O
    interpreter.ts                Step-by-step Java VM interpreter and snapshot recorder
    snapshotUtils.ts              Shared memory pointer-edge and snapshot diff utilities
    javaWasmRunner.ts             OpenJDK 25 WebAssembly worker wrapper, source normalizer & error parser
    javaWasmTracer.ts             CST Java source instrumenter and __VIZ__ execution trace decoder
    presets.ts                    Curated Java example programs
    types.ts                      Public execution trace, snapshot, stack, heap, and event types
    index.ts                      Public headless engine API
  components/
    Toolbar.tsx                   Brand/version pill, engine switcher, theme switcher, presets, transport, scrubber
    JavaEditor.tsx                CodeMirror 6 editor with autocomplete, brackets, beautifier, breakpoints
    ExecutionStage.tsx            Right-stage header controls and Visual/Wasm Control Flow + Memory stage
    BottomConsoleDock.tsx         Resizable bottom Input, Console, Variables, Events dock & VM status strip
    UserInputPanel.tsx            Interactive System.in prompt and multi-line stdin buffer
    ConsolePanel.tsx              Step-synchronized stdout/stderr output viewer
    WasmExecutionPanel.tsx        OpenJDK 25 WebAssembly compile/run status, telemetry, and stdout/stderr card
    ExecutionBlocksPanel.tsx      Nested AST-driven execution blocks with live values
    MemoryStage.tsx               Resizable stack/heap stage and animated SVG pointer arrows
    CallStackPanel.tsx            Stack frames, scoped variables, and static fields
    HeapMemoryView.tsx            Draggable heap object, array, collection, and Scanner cards
    CustomSelect.tsx              Theme-aware accessible dropdown component
    GlobalHoverTooltip.tsx        Styled custom hover tooltip with shortcut badge parsing
    ValueBadge.tsx                Theme-aware value and heap-reference pill renderer
    ExecutionTimeline.tsx         Clickable call-depth flame strip
    OnboardingTutorial.tsx        Spotlight first-time user tour overlay
    AboutModal.tsx                Product overview, step-by-step usage guide, and shortcuts
    WhatsNewModal.tsx             Latest release highlights and interactive version changelog
  hooks/
    useJavaExecution.ts           Dual-engine orchestration, Wasm cache reuse, playback & shortcuts
    useSplitLayout.ts             Resizable split-pane ratios, dock height & pointer drag listeners
  utils/
    bootstrap.ts                  Initial workspace, Wasm cache, theme & tutorial hydration
    changelog.ts                  App version constant (1.3.0) and structured release history
    javaFormatter.ts              Lezer AST-aware Java code beautifier
    javaSuggestions.ts            Java syntax, snippet, symbol, and dot-member completion source
    storage.ts                    Validated localStorage persistence for workspace & Wasm cache
    themes.ts                     App & CodeMirror theme definitions (Obsidian, Daylight, Midnight, Monokai)
  App.tsx                         Slim root workbench wiring layout, execution hooks, and modals
CHANGELOG.md                      Human-readable release history across all versions
```

## Headless Engine API

The engine module can be used independently of React:

```ts
import { visualizeJava } from './src/engine';

const trace = visualizeJava(javaSource, {
  stdin: 'Alice\n42\n',
  maxSteps: 2500,
  maxCallDepth: 64,
});
```

`visualizeJava` returns an `ExecutionTrace` containing `status` (`completed`, `waiting-input`, `compile-error`, `runtime-error`, or `step-limit`), the parsed `program` AST, ordered `snapshots`, `pendingInput` metadata when awaiting `System.in`, `error` details with stack traces, and execution statistics.

## Getting Started

### Prerequisites
- Node.js 20+ and npm

### Installation and Development

```bash
npm install
npm run dev
```

### Available Scripts
- `npm run dev`: Start the Vite development server
- `npm run typecheck`: Run TypeScript type checking (`tsc --noEmit`)
- `npm test`: Run the Vitest engine, utility, and UI test suites
- `npm run sync:wasm`: Refresh `public/java-wasm/` assets from `node_modules/@live-codes/java-wasm/dist`
- `npm run build`: Type-check and build the production bundle into `dist/`

## Tech Stack
- React 19 and TypeScript
- Vite 8 and Vitest (`vitest` + `@testing-library/react` + `jsdom`)
- `@live-codes/java-wasm` (OpenJDK 25 `javac` + TeaVM WasmGC browser worker runtime)
- Tailwind CSS v4 (`@tailwindcss/vite`) with multi-theme CSS variables
- `java-parser` for Java execution AST parsing
- CodeMirror 6 (`@codemirror/state`, `@codemirror/view`, `@codemirror/lang-java`, `@codemirror/language`, `@codemirror/autocomplete`, `@codemirror/commands`, `@codemirror/theme-one-dark`)
- Framer Motion for layout transitions, modal springs, and animated pointer paths
- Lucide React for icons
