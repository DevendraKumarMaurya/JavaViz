import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildWasmOutputEntries,
  disposeJavaWasmRuntime,
  parseWasmError,
  prepareJavaSourceForWasm,
  runJavaInWasm,
} from '../javaWasmRunner';

describe('javaWasmRunner utilities', () => {
  afterEach(() => {
    disposeJavaWasmRuntime();
    delete (window as unknown as { JavaWasm?: unknown }).JavaWasm;
  });

  it('keeps standard public class Main unchanged', () => {
    const code = `import java.util.*;

public class Main {
  public static void main(String[] args) {
    System.out.println("ok");
  }
}`;
    const prepared = prepareJavaSourceForWasm(code);
    expect(prepared.mainClass).toBe('Main');
    expect(prepared.wrappedCompactCode).toBe(false);
    expect(prepared.lineOffset).toBe(0);
    expect(prepared.source).toBe(code);
  });

  it('normalizes non-Main public class declarations while preserving line numbers', () => {
    const code = [
      'import java.util.*;',
      'public class Solution {',
      '  public static void main(String[] args) {',
      '    System.out.println(42);',
      '  }',
      '}',
    ].join('\n');

    const prepared = prepareJavaSourceForWasm(code);
    expect(prepared.mainClass).toBe('Solution');
    expect(prepared.wrappedCompactCode).toBe(false);
    expect(prepared.source.split('\n').length).toBe(code.split('\n').length);
    expect(prepared.source).toContain('\nclass Solution {');
    expect(prepared.source).not.toContain('public class Solution');
  });

  it('handles package declarations alongside non-Main main class', () => {
    const code = `package algo.sort;
public class FrequencySort {
  public static void main(String[] args) {}
}`;
    const prepared = prepareJavaSourceForWasm(code);
    expect(prepared.mainClass).toBe('algo.sort.FrequencySort');
    expect(prepared.source).toContain('\nclass FrequencySort {');
  });

  it('wraps compact top-level Java statements while computing accurate lineOffset', () => {
    const code = `import java.util.*;
List<Integer> nums = List.of(1, 2, 3);
System.out.println(nums);`;
    const prepared = prepareJavaSourceForWasm(code);
    expect(prepared.mainClass).toBe('Main');
    expect(prepared.wrappedCompactCode).toBe(true);
    expect(prepared.source).toContain('import java.util.*;\npublic class Main {\n  public static void main(String[] args) throws Exception {');
    expect(prepared.lineOffset).toBe(3);
  });

  it('wraps compact Java methods declaring void main directly without wrapping main inside main', () => {
    const code = `void main() {
  System.out.println("compact");
}`;
    const prepared = prepareJavaSourceForWasm(code);
    expect(prepared.wrappedCompactCode).toBe(true);
    expect(prepared.source).toContain('public class Main {\nvoid main() {');
    expect(prepared.lineOffset).toBe(1);
  });

  it('ignores class keywords inside comments and string literals', () => {
    const code = `// public class FakeComment {}
String s = "public class FakeString {}";
System.out.println(s);`;
    const prepared = prepareJavaSourceForWasm(code);
    expect(prepared.wrappedCompactCode).toBe(true);
    expect(prepared.mainClass).toBe('Main');
  });

  it('parses javac compile errors and adjusts line numbers for wrapped compact snippets', () => {
    const err = parseWasmError('Main.java:8: cannot find symbol: variable foo', 3, false);
    expect(err).toEqual({
      type: 'CompileError',
      line: 5,
      column: undefined,
      message: 'cannot find symbol: variable foo',
      stackTrace: ['Main.java:8: cannot find symbol: variable foo'],
    });
  });

  it('parses JVM runtime exceptions and surfaces helpful Scanner hint on empty stdin', () => {
    const raw = `Exception in thread "main" java.util.NoSuchElementException
\tat java.base/java.util.Scanner.next(Scanner.java:1494)
\tat Main.main(Main.java:12)`;
    const err = parseWasmError(raw, 0, true);
    expect(err?.type).toBe('NoSuchElementException');
    expect(err?.line).toBe(12);
    expect(err?.message).toContain('User Input');
  });

  it('builds structured ConsolePanel output entries for stdout and stderr', () => {
    const entries = buildWasmOutputEntries('first\nsecond\n', 'err line');
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({ stream: 'out', text: 'first\n' });
    expect(entries[1]).toMatchObject({ stream: 'out', text: 'second\n' });
    expect(entries[2]).toMatchObject({ stream: 'err', text: 'err line' });
  });

  it('lazily caches JavaWasm runtime, emits progress, and runs source with mainClass and stdin', async () => {
    const listeners = new Set<(p: { stage: string; detail: string }) => void>();
    const runSpy = vi.fn(async (_src: string, opts?: { input?: string; mainClass?: string }) => {
      for (const l of listeners) {
        l({ stage: 'compile', detail: 'Compiling...' });
        l({ stage: 'run', detail: 'Running...' });
      }
      return {
        ok: true,
        output: `out:${opts?.mainClass}:${opts?.input}`,
        stdout: `out:${opts?.mainClass}:${opts?.input}\n`,
        stderr: '',
        error: '',
        exitCode: 0,
        compileMs: 120,
        generateMs: 45,
        runMs: 12,
      };
    });

    const createRuntimeSpy = vi.fn(async () => ({
      run: runSpy,
      on: (_ev: 'progress', fn: (p: { stage: string; detail: string }) => void) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      destroy: vi.fn(),
    }));

    window.JavaWasm = { createRuntime: createRuntimeSpy as never };

    const seenStages: string[] = [];
    const res1 = await runJavaInWasm(
      'public class Demo { public static void main(String[] a) {} }',
      'tree',
      (p) => seenStages.push(p.stage),
    );
    const res2 = await runJavaInWasm(
      'public class Main { public static void main(String[] a) {} }',
      'hello',
    );

    expect(createRuntimeSpy).toHaveBeenCalledTimes(1);
    expect(runSpy).toHaveBeenCalledTimes(2);
    expect(seenStages).toEqual(['compile', 'run']);
    expect(res1.ok).toBe(true);
    expect(res1.mainClass).toBe('Demo');
    expect(res1.stdout).toBe('out:Demo:tree\n');
    expect(res1.compileMs).toBe(120);
    expect(res2.stdout).toBe('out:Main:hello\n');
  });
});
