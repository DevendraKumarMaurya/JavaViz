import { describe, expect, it } from 'vitest';
import { formatJavaCode } from '../javaFormatter';

describe('formatJavaCode', () => {
  it('beautifies minified Java code with 4-space indentation, clean spacing, and line breaks', () => {
    const ugly =
      'import java.util.*;public class Main{public static void main(String[]args){int x=1+2;for(int i=0;i<x;i++){if(i%2==0&&!false){System.out.println("even: "+i);}else{System.out.println(-i);}}}}';

    const formatted = formatJavaCode(ugly);

    expect(formatted).toBe(
      [
        'import java.util.*;',
        '',
        'public class Main {',
        '    public static void main(String[] args) {',
        '        int x = 1 + 2;',
        '        for (int i = 0; i < x; i++) {',
        '            if (i % 2 == 0 && !false) {',
        '                System.out.println("even: " + i);',
        '            } else {',
        '                System.out.println(-i);',
        '            }',
        '        }',
        '    }',
        '}',
        '',
      ].join('\n'),
    );
  });

  it('preserves generics, array initializers, strings, and inline comments', () => {
    const source = [
      'public class Demo{',
      'public static void main(String[]args){',
      'Map<String,List<Integer>> map=new HashMap<>(); // keep comment',
      'int[]nums=new int[]{1,2,3};',
      'String s="hello;world {not formatted}";',
      '}',
      '}',
    ].join('\n');

    const formatted = formatJavaCode(source);
    expect(formatted).toContain('Map<String, List<Integer>> map = new HashMap<>(); // keep comment');
    expect(formatted).toContain('int[] nums = new int[] { 1, 2, 3 };');
    expect(formatted).toContain('String s = "hello;world {not formatted}";');
  });

  it('handles empty or incomplete Java without throwing', () => {
    expect(formatJavaCode('   \n  ')).toBe('');
    const partial = 'class Node{int val;void set(int v){this.val=v';
    const out = formatJavaCode(partial);
    expect(out).toContain('class Node {');
    expect(out).toContain('    int val;');
  });
});
