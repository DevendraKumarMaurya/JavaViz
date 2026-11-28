# JavaViz

JavaViz is an interactive Java code execution visualizer and browser-based JVM inspection workbench. It parses Java source code directly in TypeScript, executes programs deterministically inside an isolated step-by-step virtual machine, and visualizes control flow, stack frames, heap allocations, reference pointers, and standard I/O in real time without requiring a backend server.

## Product Overview

Understanding how Java code behaves at runtime often requires connecting abstract syntax to concrete changes in memory. JavaViz bridges that gap by pairing a full-featured Java source editor with synchronized visual panels:

- **Interactive Control Flow Blocks (`Blocks Flow` and `Blocks + Memory`)**: Converts parsed Java classes, methods, constructors, loops (`for`, `while`, `do-while`, enhanced `for`), conditionals (`if/else`, `switch`), and `try/catch/finally` blocks into nested, color-coded visual blocks under `CONTROL FLOW`. Each block displays live runtime values, branch decisions (`TRUE` / `FALSE`), loop iteration counters, and inline step explanations while omitting `System.out.*` / `System.err.*` print rows to keep the flow focused on logic. Clicking any statement block jumps directly to the execution step where that statement runs.
- **JVM Call Stack and Scope Frames**: Displays active method and constructor frames, `this` references, return values, local variables with `changed` badges, block/loop scopes, and static class fields. Consecutive variable mutations trigger clear visual highlights.
- **JVM Heap Memory and Reference Graph**: Renders allocated objects, 1D/2D arrays, referenced `String` instances (with an optional **String Pool** toggle to reveal unreferenced/interned and temporary formatting strings), `StringBuilder`, `ArrayList`, `LinkedList`, `Stack`, `ArrayDeque`, `PriorityQueue`, `HashMap`, `HashSet`, `Scanner`, enums, and lambdas. Live SVG pointer arrows connect stack variables, object fields, and array slots to their target heap objects (highlighting newly updated references). Cards can be dragged to arrange data structures and clicked to focus or pin reference subgraphs.
- **Interactive `Scanner(System.in)` Support**: Programs that read from `System.in` pause cleanly at `next()`, `nextLine()`, `nextInt()`, `nextDouble()`, or `hasNext*()` calls and present an interactive user input field, or accept pre-filled multi-line input via the buffer editor.
- **Java Code Editor, Timeline & Bottom Dock**: Powered by CodeMirror 6 with Java syntax highlighting, active execution line markers, clickable gutter breakpoints, step forward/back controls, variable-speed playback, a milestone timeline scrubber, and a collapsible bottom dock (`Console`, `Variables`, and `Events` with the clickable call-depth flame strip) where clicking any output row jumps to the step that produced it.
- **Guided First-Time Tutorial**: Automatically highlights each workspace region (`Controls & Timeline`, `Source Editor`, `Control Flow`, `Call Stack & Heap`, and `Scanner & Console`) on a user's first visit, supports keyboard navigation, and can be reopened anytime from the top **Tutorial** button.
- **Automatic Local Session Persistence**: Validates and saves the current preset, edited Java code, compiled trace source, `stdin` buffer, breakpoints, step position, speed, split width, and layout preferences to `localStorage` so sessions restore cleanly across reloads, with a **Revert** action to reset customized presets to their default templates.

## Supported Java Features

### Language Constructs
- Multiple classes per file, nested classes, inheritance (`extends`), `super(...)` and `this(...)` constructor chaining, method overloading, dynamic dispatch, and `static` fields/initializers
- `enum` declarations and Java `record` types (with synthesized fields, canonical constructors, and accessors)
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

JavaViz ships with built-in example programs accessible from the toolbar:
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
src/
  engine/
    ast.ts          Typed Java AST node definitions
    parser.ts       java-parser CST-to-AST lowering and syntax error extraction
    values.ts       Primitive coercions, formatting, and Java equality semantics
    builtins.ts     Standard library types, collections, Scanner, and System I/O
    interpreter.ts  Step-by-step Java VM interpreter and immutable snapshot recorder
    presets.ts      Curated Java example programs
    types.ts        Public execution trace, snapshot, stack, heap, and event types
    index.ts        Public headless engine API
  components/
    Toolbar.tsx               Preset switcher, transport controls, speed, tutorial trigger, and scrubber
    JavaEditor.tsx            CodeMirror 6 editor with breakpoints, revert trigger, and error diagnostics
    UserInputPanel.tsx        Interactive System.in prompt and multi-line stdin buffer
    ConsolePanel.tsx          Step-synchronized stdout/stderr output viewer
    ExecutionBlocksPanel.tsx  Nested AST-driven execution blocks with live values
    MemoryStage.tsx           Combined stack/heap stage and animated SVG arrow layer
    CallStackPanel.tsx        Stack frames, scoped variables, and static fields
    HeapMemoryView.tsx        Draggable heap object, array, collection, and Scanner cards
    ValueBadge.tsx            Value and heap-reference pill renderer
    ExecutionTimeline.tsx     Clickable call-depth timeline strip
    OnboardingTutorial.tsx    Spotlight first-time user tour overlay
  utils/
    storage.ts                Validated localStorage persistence for workspace sessions and tour state
  App.tsx                     Application state, layout switcher, bottom dock, and resizable split pane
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
- `npm test`: Run the Vitest engine and UI test suite
- `npm run build`: Type-check and build the production bundle into `dist/`

## Tech Stack
- React 19 and TypeScript
- Vite 8 and Vitest
- Tailwind CSS v4 (`@tailwindcss/vite`) for styling
- `java-parser` for Java syntax parsing
- CodeMirror 6 (`@codemirror/lang-java`) for the code editor
- Framer Motion for layout transitions, draggable heap nodes, and animated pointer paths
- Lucide React for icons
