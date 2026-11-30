import { describe, expect, it } from 'vitest';
import {
  buildExecutionTraceFromWasmOutput,
  instrumentJavaForWasmTrace,
} from '../javaWasmTracer';

describe('javaWasmTracer AST instrumentation and trace decoding', () => {
  it('instruments methods, locals, loops, and lambdas without mutating lambda bodies', () => {
    const code = `import java.util.*;

public class Main {
  static String sortChars(String s) {
    HashMap<Character, Integer> map = new HashMap<>();
    for (char ch : s.toCharArray()) {
      map.put(ch, map.getOrDefault(ch, 0) + 1);
    }
    PriorityQueue<Character> pq = new PriorityQueue<>(
      (a, b) -> { return Integer.compare(map.get(b), map.get(a)); }
    );
    return s;
  }
  public static void main(String[] args) {
    System.out.println(sortChars("tree"));
  }
}`;
    const inst = instrumentJavaForWasmTrace(code, 'Main', false, 0, code);
    expect(inst).not.toBeNull();
    expect(inst!.instrumentedSource).toContain('implements __JavaVizInspectable');
    expect(inst!.instrumentedSource).toContain('__JavaVizTracer.__enter(');
    expect(inst!.instrumentedSource).toContain('"HashMap<Character, Integer>"');
    expect(inst!.instrumentedSource).toContain('"PriorityQueue<Character>"');
    // Lambda internal return statement must remain untouched
    expect(inst!.instrumentedSource).toContain('{ return Integer.compare(map.get(b), map.get(a)); }');
    expect(inst!.instrumentedSource).toContain('String __vzRet_');
    expect(inst!.visualProgram?.classes.some((c) => c.name === 'Main')).toBe(true);
  });

  it('instruments OOP subclasses, constructors with super(), records, and braceless control flow', () => {
    const code = `class Base {
  int val;
  Base(int v) { this.val = v; }
}
class Child extends Base {
  Child(int v) { super(v); }
}
record Point(int x, int y) {}
class Main {
  public static void main(String[] args) {
    Child c = new Child(5);
    Point p = new Point(1, 2);
    if (c.val > 0) c.val++;
    else return;
  }
}`;
    const inst = instrumentJavaForWasmTrace(code, 'Main', false, 0, code);
    expect(inst).not.toBeNull();
    expect(inst!.classes).toEqual(expect.arrayContaining(['Base', 'Child', 'Point', 'Main']));
    // super(v) must appear before __enter inside Child constructor
    const superIdx = inst!.instrumentedSource.indexOf('super(v);');
    const childEnterIdx = inst!.instrumentedSource.indexOf('"Child", "Child"');
    expect(superIdx).toBeGreaterThan(-1);
    expect(childEnterIdx).toBeGreaterThan(superIdx);
    expect(inst!.instrumentedSource).toContain('super.__vizCollect(_k, _t, _v)');
    expect(inst!.instrumentedSource).toContain('_v.add(this.x())');
    expect(inst!.instrumentedSource).toContain('__JavaVizTracer.__branch(');
  });

  it('reconstructs full ExecutionTrace snapshots, Heap graph edges, diffs, and cleanStdout', () => {
    const line1 = JSON.stringify({
      line: 5,
      kind: 'var-declare',
      title: 'Declare int[] nums',
      detail: 'Line 5',
      frames: [
        {
          id: 'fr-1',
          methodName: 'main',
          className: 'Main',
          signature: 'main(String[])',
          isStatic: true,
          isConstructor: false,
          depth: 0,
          thisRef: null,
          scopes: [
            {
              id: 'sc-1',
              kind: 'method',
              label: 'main()',
              variables: [
                {
                  name: 'nums',
                  declaredType: 'int[]',
                  value: { kind: 'ref', heapId: '#1', typeHint: 'int[]' },
                },
              ],
            },
          ],
        },
      ],
      heap: [
        {
          id: '#1',
          kind: 'array',
          className: 'int[]',
          elementType: 'int',
          elements: [
            { kind: 'primitive', type: 'int', value: 10 },
            { kind: 'primitive', type: 'int', value: 20 },
          ],
        },
      ],
    });

    const line2 = JSON.stringify({
      line: 6,
      kind: 'output',
      title: 'System.out.print',
      detail: '10',
      io: { s: 'out', t: '10\n' },
      frames: [
        {
          id: 'fr-1',
          methodName: 'main',
          className: 'Main',
          signature: 'main(String[])',
          isStatic: true,
          isConstructor: false,
          depth: 0,
          thisRef: null,
          scopes: [
            {
              id: 'sc-1',
              kind: 'method',
              label: 'main()',
              variables: [
                {
                  name: 'nums',
                  declaredType: 'int[]',
                  value: { kind: 'ref', heapId: '#1', typeHint: 'int[]' },
                },
              ],
            },
          ],
        },
      ],
      heap: [
        {
          id: '#1',
          kind: 'array',
          className: 'int[]',
          elementType: 'int',
          elements: [
            { kind: 'primitive', type: 'int', value: 99 },
            { kind: 'primitive', type: 'int', value: 20 },
          ],
        },
      ],
    });

    const rawOut = `__VIZ__:${line1}\n__VIZ__:${line2}\n`;
    const parsed = buildExecutionTraceFromWasmOutput(
      'class Main {}',
      { classes: ['Main'], mainClass: 'Main' },
      rawOut,
      '',
      true,
      null,
      { compileMs: 100, generateMs: 200, runMs: 5 },
    );

    expect(parsed.cleanStdout).toBe('10\n');
    expect(parsed.trace).not.toBeNull();
    expect(parsed.trace!.snapshots).toHaveLength(2);
    expect(parsed.trace!.snapshots[0].edges).toEqual([
      expect.objectContaining({ fromLabel: 'nums', toHeapId: '#1' }),
    ]);
    expect(parsed.trace!.snapshots[1].changedHeapIds).toContain('#1');
    expect(parsed.trace!.snapshots[1].stdout).toBe('10\n');
    expect(parsed.trace!.stats.executionTimeMs).toBe(305);
  });
});
