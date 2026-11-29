import { describe, expect, it } from 'vitest';
import { JAVA_PRESETS, visualizeJava } from '../index';

describe('Java Visualization Engine', () => {
  it('executes all curated presets cleanly to completion', () => {
    for (const preset of JAVA_PRESETS) {
      const stdin = preset.id === 'scanner-input' ? 'Alice\n10\n20\n' : preset.defaultStdin;
      const trace = visualizeJava(preset.code, { stdin });
      expect(trace.status, `Preset ${preset.id} failed: ${trace.error?.message}`).toBe('completed');
      expect(trace.snapshots.length).toBeGreaterThan(3);
      const last = trace.snapshots[trace.snapshots.length - 1];
      expect(last.stdout.length).toBeGreaterThan(0);
    }
  });

  it('tracks linked list node allocations and pointer rewiring on heap', () => {
    const preset = JAVA_PRESETS.find((p) => p.id === 'linked-list-reverse')!;
    const trace = visualizeJava(preset.code);
    expect(trace.status).toBe('completed');
    const last = trace.snapshots[trace.snapshots.length - 1];
    expect(last.stdout).toContain('Original: 10 -> 20 -> 30');
    expect(last.stdout).toContain('Reversed: 30 -> 20 -> 10');

    // Verify heap contains Node objects and edges link them
    const nodeObjects = Object.values(last.heap).filter((o) => o.className === 'Node');
    expect(nodeObjects.length).toBe(3);
    expect(trace.stats.maxStackDepth).toBeGreaterThanOrEqual(2);
  });

  it('tracks recursive call stack frames and return values', () => {
    const preset = JAVA_PRESETS.find((p) => p.id === 'recursion-fib')!;
    const trace = visualizeJava(preset.code);
    expect(trace.status).toBe('completed');
    const last = trace.snapshots[trace.snapshots.length - 1];
    expect(last.stdout.trim()).toBe('fib(5) = 5');
    expect(trace.stats.maxStackDepth).toBeGreaterThanOrEqual(5);

    const returnSteps = trace.snapshots.filter((s) => s.event.kind === 'return');
    expect(returnSteps.length).toBeGreaterThan(5);
  });

  it('handles OOP inheritance, super(), polymorphism, and static fields', () => {
    const preset = JAVA_PRESETS.find((p) => p.id === 'oop-inheritance')!;
    const trace = visualizeJava(preset.code);
    expect(trace.status).toBe('completed');
    const last = trace.snapshots[trace.snapshots.length - 1];
    expect(last.stdout).toContain('Circle area = 28.27');
    expect(last.stdout).toContain('Rectangle area = 20.00');
    expect(last.stdout).toContain('Total shapes created: 2');
    expect(last.statics.Shape.count.value).toEqual({ kind: 'primitive', type: 'int', value: 2 });
  });

  it('handles Java String pool identity vs new String, StringBuilder, and try/catch/finally', () => {
    const preset = JAVA_PRESETS.find((p) => p.id === 'strings-and-exceptions')!;
    const trace = visualizeJava(preset.code);
    expect(trace.status).toBe('completed');
    const last = trace.snapshots[trace.snapshots.length - 1];
    expect(last.stdout).toContain('s1 == s2: true');
    expect(last.stdout).toContain('s1 == s3: false');
    expect(last.stdout).toContain('s1.equals(s3): true');
    expect(last.stdout).toContain('Builder: JavaViz');
    expect(last.stdout).toContain('Caught: / by zero');
    expect(last.stdout).toContain('Finally block executed');
    expect(last.stdout).toContain('Result: 0');
  });

  it('supports lambdas, PriorityQueue, Stack, records, enums, and switch expressions', () => {
    const code = `
      import java.util.*;

      enum Level { LOW, HIGH }
      record Point(int x, int y) {}

      public class Main {
          public static void main(String[] args) {
              Point p = new Point(3, 4);
              Level lvl = Level.HIGH;
              String label = switch (lvl) {
                  case LOW -> "low";
                  case HIGH -> "high";
              };
              System.out.println(p.toString() + " " + p.x() + " " + label);

              PriorityQueue<Integer> maxHeap = new PriorityQueue<>((a, b) -> b - a);
              maxHeap.add(5);
              maxHeap.add(12);
              maxHeap.add(8);
              System.out.println("Top: " + maxHeap.poll());

              Stack<String> st = new Stack<>();
              st.push("A");
              st.push("B");
              System.out.println("Pop: " + st.pop() + ", Peek: " + st.peek());
          }
      }
    `;
    const trace = visualizeJava(code);
    expect(trace.status, trace.error?.message).toBe('completed');
    const last = trace.snapshots[trace.snapshots.length - 1];
    expect(last.stdout).toContain('Point[x=3, y=4] 3 high');
    expect(last.stdout).toContain('Top: 12');
    expect(last.stdout).toContain('Pop: B, Peek: A');
  });

  it('supports 2D arrays, Arrays.sort with comparator, and integer division semantics', () => {
    const code = `
      import java.util.Arrays;

      public class Main {
          public static void main(String[] args) {
              int[][] grid = new int[2][3];
              grid[1][2] = 99;
              System.out.println(Arrays.deepToString(grid));
              System.out.println(5 / 2 + " " + (5.0 / 2));

              int[] nums = { 5, 1, 4, 2 };
              Arrays.sort(nums);
              System.out.println(Arrays.toString(nums));
          }
      }
    `;
    const trace = visualizeJava(code);
    expect(trace.status, trace.error?.message).toBe('completed');
    const last = trace.snapshots[trace.snapshots.length - 1];
    expect(last.stdout).toContain('[[0, 0, 0], [0, 0, 99]]');
    expect(last.stdout).toContain('2 2.5');
    expect(last.stdout).toContain('[1, 2, 4, 5]');
  });

  it('reports compile syntax errors with line and column', () => {
    const trace = visualizeJava('public class Main { public static void main(String[] args) { int x = ; } }');
    expect(trace.status).toBe('compile-error');
    expect(trace.error).toBeDefined();
    expect(trace.error?.line).toBeGreaterThanOrEqual(1);
  });

  it('stops infinite loops gracefully at maxSteps and preserves partial trace', () => {
    const code = `
      public class Main {
          public static void main(String[] args) {
              int x = 0;
              while (true) {
                  x++;
              }
          }
      }
    `;
    const trace = visualizeJava(code, { maxSteps: 50 });
    expect(trace.status).toBe('step-limit');
    expect(trace.snapshots.length).toBe(50);
    expect(trace.error?.type).toBe('StepLimitExceeded');
  });

  it('captures uncaught runtime exceptions with stack trace', () => {
    const code = `
      public class Main {
          public static void boom() {
              int[] arr = {1, 2};
              int x = arr[5];
          }
          public static void main(String[] args) {
              boom();
          }
      }
    `;
    const trace = visualizeJava(code);
    expect(trace.status).toBe('runtime-error');
    expect(trace.error?.type).toBe('ArrayIndexOutOfBoundsException');
    expect(trace.error?.stackTrace?.length).toBeGreaterThanOrEqual(2);
  });

  it('pauses on Scanner(System.in) when input is needed and resumes when stdin is provided', () => {
    const preset = JAVA_PRESETS.find((p) => p.id === 'scanner-input')!;
    const t1 = visualizeJava(preset.code, { stdin: '' });
    expect(t1.status).toBe('waiting-input');
    expect(t1.pendingInput?.methodName).toBe('nextLine');
    expect(t1.pendingInput?.expectedType).toBe('String');

    const t2 = visualizeJava(preset.code, { stdin: 'Bob\n' });
    expect(t2.status).toBe('waiting-input');
    expect(t2.pendingInput?.methodName).toBe('nextInt');
    expect(t2.pendingInput?.expectedType).toBe('int');

    const t3 = visualizeJava(preset.code, { stdin: 'Bob\n12\n30\n' });
    expect(t3.status).toBe('completed');
    const last = t3.snapshots[t3.snapshots.length - 1];
    expect(last.stdout).toContain('Hi Bob! 12 + 30 = 42');
  });

  it('supports Scanner(String), hasNextInt loops, and InputMismatchException', () => {
    const code = `
      import java.util.*;

      public class Main {
          public static void main(String[] args) {
              Scanner sc = new Scanner(System.in);
              int sum = 0;
              while (sc.hasNextInt()) {
                  sum += sc.nextInt();
              }
              System.out.println("Sum=" + sum);

              Scanner bad = new Scanner("hello");
              try {
                  bad.nextInt();
              } catch (InputMismatchException ex) {
                  System.out.println("Mismatch caught");
              }
          }
      }
    `;
    const trace = visualizeJava(code, { stdin: '5 10 15\n' });
    expect(trace.status, trace.error?.message).toBe('completed');
    const last = trace.snapshots[trace.snapshots.length - 1];
    expect(last.stdout).toContain('Sum=30');
    expect(last.stdout).toContain('Mismatch caught');
  });

  it('supports PriorityQueue.addAll(map.keySet()) with lambda Integer.compare (frequencySort)', () => {
    const code = `
      import java.util.*;

      public class Main {
          static String frequencySort(String s) {
              HashMap<Character, Integer> map = new HashMap<>();
              for (char ch : s.toCharArray()) {
                  map.put(ch, map.getOrDefault(ch, 0) + 1);
              }
              PriorityQueue<Character> pq = new PriorityQueue<>(
                  (a, b) -> Integer.compare(map.get(b), map.get(a))
              );
              pq.addAll(map.keySet());
              StringBuilder result = new StringBuilder();
              while (!pq.isEmpty()) {
                  char ch = pq.poll();
                  int frequency = map.get(ch);
                  for (int i = 0; i < frequency; i++) {
                      result.append(ch);
                  }
              }
              return result.toString();
          }

          public static void main(String[] args) {
              Scanner sc = new Scanner(System.in);
              String s = sc.next();
              System.out.println(frequencySort(s));
          }
      }
    `;

    const trace = visualizeJava(code, { stdin: 'abbccc' });
    expect(trace.status, trace.error?.message).toBe('completed');
    const last = trace.snapshots[trace.snapshots.length - 1];
    expect(last.stdout.trim()).toBe('cccbba');

    const treeTrace = visualizeJava(code, { stdin: 'tree' });
    expect(treeTrace.status, treeTrace.error?.message).toBe('completed');
    const treeOut = treeTrace.snapshots[treeTrace.snapshots.length - 1].stdout.trim();
    expect(['eetr', 'eert']).toContain(treeOut);
  });

  it('supports Collection bulk methods (addAll, containsAll, removeAll, putAll) and accurate stack trace lines', () => {
    const code = `
      import java.util.*;

      public class Main {
          public static void main(String[] args) {
              List<Integer> a = new ArrayList<>();
              a.add(1);
              a.add(2);
              List<Integer> b = new ArrayList<>();
              b.add(3);
              b.add(4);
              a.addAll(b);
              a.addAll(0, Arrays.asList(0));
              Set<Integer> s = new HashSet<>();
              s.addAll(a);
              HashMap<String, Integer> m1 = new HashMap<>();
              m1.put("x", 10);
              HashMap<String, Integer> m2 = new HashMap<>(m1);
              System.out.println(a.containsAll(b) + " " + s.size() + " " + m2.get("x"));
              a.removeAll(b);
              System.out.println(a.toString());
          }
      }
    `;
    const trace = visualizeJava(code);
    expect(trace.status, trace.error?.message).toBe('completed');
    const last = trace.snapshots[trace.snapshots.length - 1];
    expect(last.stdout).toContain('true 5 10');
    expect(last.stdout).toContain('[0, 1, 2]');

    const badCode = [
      'import java.util.*;',
      'public class Main {',
      '  public static void main(String[] args) {',
      '    List<Integer> list = new ArrayList<>();',
      '    list.nonExistent();',
      '  }',
      '}',
    ].join('\n');
    const errTrace = visualizeJava(badCode);
    expect(errTrace.status).toBe('runtime-error');
    expect(errTrace.error?.line).toBe(5);
    expect(errTrace.error?.stackTrace?.[0]).toBe('at Main.main(line 5)');
  });
});
