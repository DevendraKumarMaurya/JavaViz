import {
  buildExecutionTraceFromWasmOutput,
  instrumentJavaForWasmTrace,
} from './javaWasmTracer';
import type { EngineErrorInfo, ExecutionTrace, OutputEntry } from './types';

export type ExecutionEngineMode = 'auto' | 'visual' | 'wasm';

export interface WasmJavaProgress {
  stage: string;
  detail: string;
}

export interface WasmExecutionResult {
  ok: boolean;
  mainClass: string;
  wrappedCompactCode: boolean;
  stdout: string;
  stderr: string;
  output: string;
  error: EngineErrorInfo | null;
  rawError: string;
  exitCode: number;
  compileMs?: number;
  generateMs?: number;
  runMs?: number;
  outputEntries: OutputEntry[];
  trace?: ExecutionTrace | null;
}

interface RawJavaRunResult {
  ok: boolean;
  output: string;
  error: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  compileMs?: number;
  generateMs?: number;
  runMs?: number;
}

interface RawJavaRuntime {
  run(source: string, options?: { input?: string; mainClass?: string }): Promise<RawJavaRunResult>;
  on(event: 'progress', listener: (progress: WasmJavaProgress) => void): () => void;
  destroy(): void;
}

interface RawJavaWasmGlobal {
  createRuntime(options?: {
    baseUrl?: string;
    workerUrl?: string;
    teavmBaseUrl?: string;
    onProgress?: (progress: WasmJavaProgress) => void;
    persistFiles?: boolean;
    platform?: 'posix' | 'windows';
  }): Promise<RawJavaRuntime>;
}

declare global {
  interface Window {
    JavaWasm?: RawJavaWasmGlobal;
  }
}

export interface PreparedJavaWasmSource {
  source: string;
  mainClass: string;
  wrappedCompactCode: boolean;
  lineOffset: number;
}

/**
 * Replaces comments and string/char literals with spaces while preserving
 * exact line count and character offsets for safe structural scanning.
 */
function maskNonCodePreservingLayout(source: string): string {
  const chars = source.split('');
  const len = chars.length;
  let i = 0;

  while (i < len) {
    const ch = chars[i];
    const next = chars[i + 1];

    // Line comment
    if (ch === '/' && next === '/') {
      chars[i] = ' ';
      chars[i + 1] = ' ';
      i += 2;
      while (i < len && chars[i] !== '\n') {
        chars[i] = ' ';
        i += 1;
      }
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      chars[i] = ' ';
      chars[i + 1] = ' ';
      i += 2;
      while (i < len) {
        if (chars[i] === '*' && chars[i + 1] === '/') {
          chars[i] = ' ';
          chars[i + 1] = ' ';
          i += 2;
          break;
        }
        if (chars[i] !== '\n') {
          chars[i] = ' ';
        }
        i += 1;
      }
      continue;
    }

    // Text block """ ... """
    if (ch === '"' && next === '"' && chars[i + 2] === '"') {
      chars[i] = ' ';
      chars[i + 1] = ' ';
      chars[i + 2] = ' ';
      i += 3;
      while (i < len) {
        if (chars[i] === '\\' && i + 1 < len) {
          if (chars[i] !== '\n') chars[i] = ' ';
          if (chars[i + 1] !== '\n') chars[i + 1] = ' ';
          i += 2;
          continue;
        }
        if (chars[i] === '"' && chars[i + 1] === '"' && chars[i + 2] === '"') {
          chars[i] = ' ';
          chars[i + 1] = ' ';
          chars[i + 2] = ' ';
          i += 3;
          break;
        }
        if (chars[i] !== '\n') chars[i] = ' ';
        i += 1;
      }
      continue;
    }

    // String or char literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      chars[i] = ' ';
      i += 1;
      while (i < len) {
        if (chars[i] === '\\' && i + 1 < len) {
          chars[i] = ' ';
          if (chars[i + 1] !== '\n') chars[i + 1] = ' ';
          i += 2;
          continue;
        }
        const cur = chars[i];
        if (cur !== '\n') chars[i] = ' ';
        i += 1;
        if (cur === quote || cur === '\n') break;
      }
      continue;
    }

    i += 1;
  }

  return chars.join('');
}

interface TopLevelTypeSpan {
  name: string;
  kind: 'class' | 'interface' | 'enum' | 'record';
  hasPublicModifier: boolean;
  publicTokenOffset: number;
  bodyStartOffset: number;
  bodyEndOffset: number;
}

function findMatchingBrace(masked: string, openOffset: number): number {
  let depth = 0;
  for (let i = openOffset; i < masked.length; i++) {
    if (masked[i] === '{') depth += 1;
    else if (masked[i] === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return masked.length - 1;
}

function findTopLevelTypes(masked: string): TopLevelTypeSpan[] {
  const types: TopLevelTypeSpan[] = [];
  const typeDeclRegex =
    /(^|[;\s}])((?:(?:public|final|abstract|sealed|non-sealed|static)\s+)*)(class|interface|enum|record)\s+([A-Za-z_$][\w$]*)\b[^{;]*\{/g;

  let braceDepth = 0;
  let lastScanned = 0;

  let match: RegExpExecArray | null;
  while ((match = typeDeclRegex.exec(masked)) !== null) {
    const matchStart = match.index + match[1].length;
    for (let i = lastScanned; i < matchStart; i++) {
      if (masked[i] === '{') braceDepth += 1;
      else if (masked[i] === '}') braceDepth = Math.max(0, braceDepth - 1);
    }
    lastScanned = matchStart;

    if (braceDepth !== 0) {
      continue;
    }

    const modifiers = match[2] ?? '';
    const kind = match[3] as TopLevelTypeSpan['kind'];
    const name = match[4];
    const openBraceOffset = match.index + match[0].length - 1;
    const bodyEndOffset = findMatchingBrace(masked, openBraceOffset);

    const publicMatch = /(?:^|\s)(public\s+)/.exec(modifiers);
    const hasPublicModifier = Boolean(publicMatch);
    const publicTokenOffset = publicMatch
      ? matchStart + publicMatch.index + (publicMatch[0].length - publicMatch[1].length)
      : -1;

    types.push({
      name,
      kind,
      hasPublicModifier,
      publicTokenOffset,
      bodyStartOffset: openBraceOffset,
      bodyEndOffset,
    });
  }

  return types;
}

/**
 * Normalizes arbitrary Java snippets so OpenJDK `javac` (compiling as `Main.java`)
 * and TeaVM WebAssembly can execute:
 * - Standard `public class Main` programs
 * - LeetCode / HackerRank snippets (`public class Solution`, `class Demo`, etc.)
 * - Packaged classes (`package com.example;`)
 * - Compact Java snippets without an enclosing class wrapper
 */
export function prepareJavaSourceForWasm(rawSource: string): PreparedJavaWasmSource {
  const source = rawSource.replace(/\r\n?/g, '\n');
  const masked = maskNonCodePreservingLayout(source);
  const packageMatch = /^\s*package\s+([a-zA-Z_][\w.]*)\s*;/m.exec(masked);
  const packageName = packageMatch ? packageMatch[1] : '';

  const topTypes = findTopLevelTypes(masked);

  if (topTypes.length === 0) {
    const rawLines = source.split('\n');
    const maskedLines = masked.split('\n');
    const imports: string[] = [];
    const bodyLines: string[] = [];

    for (let i = 0; i < rawLines.length; i++) {
      if (/^\s*import\s+/.test(maskedLines[i])) {
        imports.push(rawLines[i]);
      } else {
        bodyLines.push(rawLines[i]);
      }
    }

    const hasExplicitMain =
      /\b(?:public\s+|static\s+|final\s+)*void\s+main\s*\(/.test(masked);

    const headerLines: string[] = [];
    if (packageName) {
      headerLines.push(`package ${packageName};`);
    }
    for (const imp of imports) {
      headerLines.push(imp);
    }

    let wrapped: string;
    let lineOffset: number;

    if (hasExplicitMain) {
      const prefix = [...headerLines, 'public class Main {'];
      lineOffset = prefix.length;
      wrapped = [...prefix, ...bodyLines, '}'].join('\n');
    } else {
      const prefix = [
        ...headerLines,
        'public class Main {',
        '  public static void main(String[] args) throws Exception {',
      ];
      lineOffset = prefix.length;
      wrapped = [...prefix, ...bodyLines, '  }', '}'].join('\n');
    }

    return {
      source: wrapped,
      mainClass: packageName ? `${packageName}.Main` : 'Main',
      wrappedCompactCode: true,
      lineOffset,
    };
  }

  // Strip `public ` modifier from top-level types not named `Main` so `Main.java`
  // satisfies OpenJDK filename rules without shifting any line numbers.
  const removalOffsets = topTypes
    .filter((t) => t.hasPublicModifier && t.name !== 'Main' && t.publicTokenOffset >= 0)
    .map((t) => ({ start: t.publicTokenOffset, end: t.publicTokenOffset + 'public '.length }))
    .sort((a, b) => b.start - a.start);

  let normalizedSource = source;
  for (const span of removalOffsets) {
    normalizedSource =
      normalizedSource.slice(0, span.start) + normalizedSource.slice(span.end);
  }

  // Locate the top-level class declaring `main(...)`
  const mainMethodRegex =
    /\b(?:(?:public|private|protected|static|final)\s+)*void\s+main\s*\(/;
  const classWithMain =
    topTypes.find(
      (t) =>
        t.kind === 'class' &&
        mainMethodRegex.test(masked.slice(t.bodyStartOffset, t.bodyEndOffset + 1)),
    ) ??
    topTypes.find((t) => t.name === 'Main') ??
    topTypes.find((t) => t.kind === 'class') ??
    topTypes[0];

  const simpleMainClass = classWithMain?.name || 'Main';
  const mainClass = packageName ? `${packageName}.${simpleMainClass}` : simpleMainClass;

  return {
    source: normalizedSource,
    mainClass,
    wrappedCompactCode: false,
    lineOffset: 0,
  };
}

export function parseWasmError(
  rawText: string,
  lineOffset = 0,
  stdinWasEmpty = false,
): EngineErrorInfo | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const lines = trimmed.split(/\r?\n/);

  // 1. javac diagnostic format from worker (`Main.java:<line>: <message>`)
  for (const lineText of lines) {
    const javacMatch =
      /(?:^|\s)Main\.java:(\d+)(?::(\d+))?:\s*(?:error:\s*)?(.+)$/.exec(lineText);
    if (javacMatch && !/^\s*at\s+/.test(lineText)) {
      const rawLine = Number(javacMatch[1]);
      const col = javacMatch[2] ? Number(javacMatch[2]) : undefined;
      return {
        type: 'CompileError',
        line: Math.max(1, rawLine - lineOffset),
        column: col,
        message: javacMatch[3].trim(),
        stackTrace: lines.slice(0, 6),
      };
    }
  }

  // 2. Runtime exception / JVM stderr format
  const firstLine = lines[0] ?? trimmed;
  let errorType = 'RuntimeError';
  let errorMessage = firstLine;

  const exMatch =
    /(?:Exception in thread "[^"]+"\s+)?([a-zA-Z_$][\w.$]*(?:Exception|Error|Throwable))(?::\s*(.*))?$/.exec(
      firstLine,
    );
  if (exMatch) {
    const fullName = exMatch[1];
    errorType = fullName.includes('.') ? fullName.split('.').pop() ?? fullName : fullName;
    errorMessage = (exMatch[2] ?? '').trim() || firstLine;
  }

  let errorLine: number | undefined;
  for (const stLine of lines) {
    const frameMatch = /\(Main\.java:(\d+)\)/.exec(stLine);
    if (frameMatch) {
      errorLine = Math.max(1, Number(frameMatch[1]) - lineOffset);
      break;
    }
  }

  if (
    stdinWasEmpty &&
    (/NoSuchElementException/i.test(firstLine) ||
      /NoSuchElementException/i.test(errorType) ||
      /No line found/i.test(trimmed) ||
      /No token found/i.test(trimmed))
  ) {
    errorType = 'NoSuchElementException';
    errorMessage =
      'Scanner ran out of input. Open the "User Input" tab below, type your input, and press Send.';
  }

  return {
    type: errorType,
    line: errorLine,
    message: errorMessage,
    stackTrace: lines.slice(0, 8),
  };
}

export function buildWasmOutputEntries(stdout: string, stderr: string): OutputEntry[] {
  const entries: OutputEntry[] = [];
  let idx = 0;

  const appendText = (text: string, stream: 'out' | 'err') => {
    if (!text) return;
    const rawLines = text.split(/\r?\n/);
    for (let i = 0; i < rawLines.length; i++) {
      const isLast = i === rawLines.length - 1;
      const chunk = rawLines[i];
      if (isLast && chunk === '') continue;
      entries.push({
        id: `wasm-${stream}-${idx}`,
        text: isLast ? chunk : `${chunk}\n`,
        stream,
        stepIndex: 0,
        line: 1,
      });
      idx += 1;
    }
  };

  appendText(stdout, 'out');
  appendText(stderr, 'err');
  return entries;
}

function getJavaWasmAssetBaseUrl(): string {
  const rawBase =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : '/';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  const relative = `${normalizedBase}java-wasm/`;

  if (typeof window !== 'undefined' && window.location?.href) {
    return new URL(relative, window.location.href).href;
  }
  return relative;
}

let scriptLoadPromise: Promise<RawJavaWasmGlobal> | null = null;
let runtimePromise: Promise<RawJavaRuntime> | null = null;
let cachedRuntime: RawJavaRuntime | null = null;
let bootProgressListeners = new Set<(p: WasmJavaProgress) => void>();
let runQueue: Promise<unknown> = Promise.resolve();

async function ensureJavaWasmGlobalLoaded(baseUrl: string): Promise<RawJavaWasmGlobal> {
  const existing =
    typeof window !== 'undefined'
      ? window.JavaWasm
      : (globalThis as unknown as { JavaWasm?: RawJavaWasmGlobal }).JavaWasm;
  if (existing) {
    return existing;
  }

  if (typeof document === 'undefined') {
    throw new Error('OpenJDK WebAssembly runner requires a browser environment.');
  }

  if (!scriptLoadPromise) {
    scriptLoadPromise = new Promise<RawJavaWasmGlobal>((resolve, reject) => {
      const scriptUrl = new URL('java-wasm.iife.js', baseUrl).href;
      const script = document.createElement('script');
      script.src = scriptUrl;
      script.async = true;
      script.onload = () => {
        if (window.JavaWasm) {
          resolve(window.JavaWasm);
        } else {
          scriptLoadPromise = null;
          reject(new Error('JavaWasm runtime script loaded but global JavaWasm is unavailable.'));
        }
      };
      script.onerror = () => {
        scriptLoadPromise = null;
        reject(new Error(`Failed to load OpenJDK Wasm loader from ${scriptUrl}`));
      };
      document.head.appendChild(script);
    });
  }

  return scriptLoadPromise;
}

async function getOrCreateJavaWasmRuntime(
  onProgress?: (progress: WasmJavaProgress) => void,
): Promise<RawJavaRuntime> {
  if (cachedRuntime) {
    return cachedRuntime;
  }

  if (onProgress) {
    bootProgressListeners.add(onProgress);
  }

  if (!runtimePromise) {
    const hasPreloadedRuntime =
      typeof window !== 'undefined' && Boolean(window.JavaWasm);
    if (!hasPreloadedRuntime) {
      if (typeof WebAssembly !== 'object') {
        throw new Error('This browser does not support WebAssembly.');
      }
      if (typeof Worker === 'undefined') {
        throw new Error('OpenJDK Wasm requires Web Worker support.');
      }
    }

    const baseUrl = getJavaWasmAssetBaseUrl();
    runtimePromise = (async () => {
      try {
        const api = await ensureJavaWasmGlobalLoaded(baseUrl);
        const runtime = await api.createRuntime({
          baseUrl,
          workerUrl: new URL('worker-java.js', baseUrl).href,
          teavmBaseUrl: new URL('teavm/', baseUrl).href,
          onProgress: (p) => {
            for (const listener of bootProgressListeners) {
              listener(p);
            }
          },
        });
        cachedRuntime = runtime;
        return runtime;
      } catch (err) {
        runtimePromise = null;
        cachedRuntime = null;
        throw err;
      }
    })();
  }

  try {
    return await runtimePromise;
  } finally {
    if (onProgress) {
      bootProgressListeners.delete(onProgress);
    }
  }
}

export function disposeJavaWasmRuntime(): void {
  if (cachedRuntime) {
    try {
      cachedRuntime.destroy();
    } catch {
      // ignore termination failures
    }
  }
  cachedRuntime = null;
  runtimePromise = null;
  scriptLoadPromise = null;
  bootProgressListeners.clear();
  runQueue = Promise.resolve();
}

export async function runJavaInWasm(
  source: string,
  stdin = '',
  onProgress?: (progress: WasmJavaProgress) => void,
): Promise<WasmExecutionResult> {
  const prepared = prepareJavaSourceForWasm(source);
  const instrumented = instrumentJavaForWasmTrace(
    prepared.source,
    prepared.mainClass,
    prepared.wrappedCompactCode,
    prepared.lineOffset,
    source,
  );

  const task = runQueue.then(async (): Promise<WasmExecutionResult> => {
    const runtime = await getOrCreateJavaWasmRuntime(onProgress);
    const unsub = onProgress ? runtime.on('progress', onProgress) : () => {};

    try {
      const sourceToRun = instrumented ? instrumented.instrumentedSource : prepared.source;
      let raw = await runtime.run(sourceToRun, {
        input: stdin,
        mainClass: prepared.mainClass,
      });

      const rawOut = raw.stdout ?? '';
      const hasTraceMarkers = rawOut.includes('__VIZ__:');

      // If instrumented code failed before producing any runtime trace markers, retry
      // uninstrumented source cleanly so genuine javac line errors (or exotic syntax
      // skipped by instrumentation) still execute/diagnose cleanly on original lines.
      let usedInstrumented = Boolean(instrumented);
      if (!raw.ok && instrumented && !hasTraceMarkers) {
        raw = await runtime.run(prepared.source, {
          input: stdin,
          mainClass: prepared.mainClass,
        });
        usedInstrumented = false;
      }

      const finalRawOut = raw.stdout ?? '';
      const finalRawError = raw.error || raw.stderr || '';
      const stdinEmpty = stdin.trim().length === 0;
      let parsedError = raw.ok
        ? null
        : parseWasmError(finalRawError, prepared.lineOffset, stdinEmpty);

      let cleanStdout = finalRawOut;
      let trace: ExecutionTrace | null = null;

      if (usedInstrumented && instrumented && finalRawOut.includes('__VIZ__:')) {
        const extracted = buildExecutionTraceFromWasmOutput(
          source,
          {
            program: instrumented.visualProgram,
            classes: instrumented.classes,
            mainClass: prepared.mainClass,
          },
          finalRawOut,
          finalRawError,
          raw.ok,
          parsedError,
          {
            compileMs: raw.compileMs,
            generateMs: raw.generateMs,
            runMs: raw.runMs,
          },
        );
        cleanStdout = extracted.cleanStdout;
        trace = extracted.trace;

        if (!raw.ok && parsedError && !parsedError.line && trace && trace.snapshots.length > 0) {
          const lastSnapLine = trace.snapshots[trace.snapshots.length - 1]?.activeLine;
          if (lastSnapLine) {
            parsedError = { ...parsedError, line: lastSnapLine };
            if (trace.error) {
              trace.error = parsedError;
            }
          }
        }
      }

      return {
        ok: raw.ok,
        mainClass: prepared.mainClass,
        wrappedCompactCode: prepared.wrappedCompactCode,
        stdout: cleanStdout,
        stderr: raw.stderr ?? '',
        output: cleanStdout || raw.output || '',
        error: parsedError,
        rawError: finalRawError,
        exitCode: raw.exitCode ?? (raw.ok ? 0 : 1),
        compileMs: raw.compileMs,
        generateMs: raw.generateMs,
        runMs: raw.runMs,
        outputEntries:
          trace && trace.snapshots.length > 0
            ? trace.snapshots[trace.snapshots.length - 1].outputEntries
            : buildWasmOutputEntries(cleanStdout, raw.ok ? '' : finalRawError),
        trace,
      };
    } finally {
      unsub();
    }
  });

  // Keep queue healthy even if a run rejects
  runQueue = task.catch(() => {});
  return task;
}
