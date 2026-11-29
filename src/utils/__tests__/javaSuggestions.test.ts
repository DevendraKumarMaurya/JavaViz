import { CompletionContext } from '@codemirror/autocomplete';
import { java } from '@codemirror/lang-java';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { computeJavaSuggestions, javaCompletionSource } from '../javaSuggestions';

function queryCodeMirrorCompletions(doc: string, pos: number, explicit = false) {
  const state = EditorState.create({
    doc,
    extensions: [java()],
  });
  const ctx = new CompletionContext(state, pos, explicit);
  return javaCompletionSource(ctx);
}

describe('javaCompletionSource (@codemirror/autocomplete)', () => {
  it('shows `class` and syntax keywords when typing `cla`', () => {
    const code = 'public cla';
    const res = queryCodeMirrorCompletions(code, code.length, false);

    expect(res).not.toBeNull();
    expect(res!.from).toBe('public '.length);
    const classOpt = res!.options.find((opt) => opt.label === 'class' && opt.type === 'keyword');
    expect(classOpt).toBeDefined();
    expect(res!.options.some((opt) => opt.label.startsWith('class'))).toBe(true);
  });

  it('suggests member completions after System.out., sc., and custom class instances', () => {
    const code = [
      'class Node {',
      '  int value;',
      '  Node next;',
      '  int getValue() { return value; }',
      '}',
      'public class Main {',
      '  public static void main(String[] args) {',
      '    Scanner sc = new Scanner(System.in);',
      '    Node head = new Node();',
      '    System.out.',
      '    sc.nextI',
      '    head.',
      '  }',
      '}',
    ].join('\n');

    const sysPos = code.indexOf('System.out.') + 'System.out.'.length;
    const sysRes = queryCodeMirrorCompletions(code, sysPos, false);
    expect(sysRes).not.toBeNull();
    expect(sysRes!.options.some((o) => o.label.startsWith('println'))).toBe(true);

    const scPos = code.indexOf('sc.nextI') + 'sc.nextI'.length;
    const scRes = queryCodeMirrorCompletions(code, scPos, false);
    expect(scRes).not.toBeNull();
    expect(scRes!.options.some((o) => o.label.includes('nextInt'))).toBe(true);

    const headPos = code.indexOf('head.') + 'head.'.length;
    const headRes = queryCodeMirrorCompletions(code, headPos, false);
    expect(headRes).not.toBeNull();
    const labels = headRes!.options.map((o) => o.label);
    expect(labels).toContain('value');
    expect(labels).toContain('next');
    expect(labels.some((l) => l.startsWith('getValue'))).toBe(true);
  });

  it('skips auto-popup inside comments and strings unless explicitly requested', () => {
    const code = [
      'public class Main {',
      '  public static void main(String[] args) {',
      '    // cla',
      '    String msg = "cla";',
      '  }',
      '}',
    ].join('\n');

    const commentPos = code.indexOf('// cla') + '// cla'.length;
    expect(queryCodeMirrorCompletions(code, commentPos, false)).toBeNull();

    const strPos = code.indexOf('"cla"') + '"cla'.length;
    expect(queryCodeMirrorCompletions(code, strPos, false)).toBeNull();
    expect(queryCodeMirrorCompletions(code, strPos, true)).not.toBeNull();
  });
});

describe('computeJavaSuggestions', () => {
  it('ranks `class` first for `cla` and handles System.out / Scanner / List / local symbols', () => {
    const code = [
      'public class Main {',
      '  public static void main(String[] args) {',
      '    Scanner sc = new Scanner(System.in);',
      '    String name = "JavaViz";',
      '    List<Integer> nums = new ArrayList<>();',
      '    int totalCount = 0;',
      '    cla',
      '    tot',
      '    sou',
      '    System.out.pri',
      '    sc.nextI',
      '    name.sub',
      '    nums.ad',
      '  }',
      '}',
    ].join('\n');

    const claPos = code.indexOf('    cla') + '    cla'.length;
    const claRes = computeJavaSuggestions(code, claPos);
    expect(claRes.items[0]?.label).toBe('class');

    const totPos = code.indexOf('    tot') + '    tot'.length;
    expect(computeJavaSuggestions(code, totPos).items.some((i) => i.label === 'totalCount')).toBe(
      true,
    );

    const souPos = code.indexOf('    sou') + '    sou'.length;
    expect(
      computeJavaSuggestions(code, souPos).items.some(
        (i) => i.label === 'sout' && i.insertText.includes('System.out.println'),
      ),
    ).toBe(true);

    const priPos = code.indexOf('System.out.pri') + 'System.out.pri'.length;
    expect(computeJavaSuggestions(code, priPos).items.some((i) => i.label.startsWith('println'))).toBe(
      true,
    );

    const scPos = code.indexOf('sc.nextI') + 'sc.nextI'.length;
    expect(computeJavaSuggestions(code, scPos).items.some((i) => i.label.includes('nextInt'))).toBe(
      true,
    );

    const namePos = code.indexOf('name.sub') + 'name.sub'.length;
    expect(computeJavaSuggestions(code, namePos).items.some((i) => i.label.includes('substring'))).toBe(
      true,
    );

    const numsPos = code.indexOf('nums.ad') + 'nums.ad'.length;
    expect(computeJavaSuggestions(code, numsPos).items.some((i) => i.label.startsWith('add'))).toBe(
      true,
    );
  });
});
