import { javaLanguage } from '@codemirror/lang-java';
import type { TreeCursor } from '@lezer/common';

interface FmtToken {
  text: string;
  from: number;
  to: number;
  nodeName: string;
  parentName: string;
  hadNewlineBefore: boolean;
  hadBlankLineBefore: boolean;
  inImport: boolean;
  inForSpec: boolean;
  inTypeArgs: boolean;
  inArrayInit: boolean;
  arrayInitSingleLine: boolean;
  inUnary: boolean;
  inSwitchLabel: boolean;
  isComment: boolean;
  isStringLike: boolean;
  isBlockOpen: boolean;
  isBlockClose: boolean;
  isEmptyBlockPair: boolean;
}

const ATOMIC_NODES = new Set([
  'LineComment',
  'BlockComment',
  'StringLiteral',
  'CharacterLiteral',
  'TextBlock',
]);

const COMMENT_NODES = new Set(['LineComment', 'BlockComment']);
const STRING_NODES = new Set(['StringLiteral', 'CharacterLiteral', 'TextBlock']);

const CONTROL_KEYWORD_WITH_PAREN = new Set([
  'if',
  'for',
  'while',
  'switch',
  'catch',
  'synchronized',
]);

const CHAIN_AFTER_CLOSE_BRACE = new Set(['else', 'catch', 'finally', 'while']);

const BINARY_OR_SPACING_OPERATORS = new Set([
  '=',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '&=',
  '|=',
  '^=',
  '<<=',
  '>>=',
  '>>>=',
  '==',
  '!=',
  '<=',
  '>=',
  '<',
  '>',
  '&&',
  '||',
  '&',
  '|',
  '^',
  '+',
  '-',
  '*',
  '/',
  '%',
  '<<',
  '>>',
  '>>>',
  '->',
  '?',
  ':',
]);

const BLOCK_CONTAINERS = new Set([
  'Program',
  'Block',
  'ClassBody',
  'ConstructorBody',
  'SwitchBlock',
  'InterfaceBody',
  'EnumBody',
  'RecordBody',
  'AnnotationTypeBody',
  'ModuleBody',
  'ElementValueArrayInitializer',
]);

function countNewlines(gap: string): number {
  let count = 0;
  for (let i = 0; i < gap.length; i++) {
    if (gap.charCodeAt(i) === 10) count++;
  }
  return count;
}

interface ContextFrame {
  name: string;
  from: number;
  to: number;
  singleLineArrayInit: boolean;
}

function collectTokens(source: string): FmtToken[] {
  const tree = javaLanguage.parser.parse(source);
  const tokens: FmtToken[] = [];
  const stack: ContextFrame[] = [];
  let prevEnd = 0;

  const ANON_TOKEN_REGEX =
    />>>=|<<=|>>=|>>>|<<|>=|<=|!=|==|&&|\|\||->|\+\+|--|[+\-*/%&|^~!?:=<>{}()\[\].,;@]|[^\s<>{}()\[\].,;:+\-*/%&|^~!?:=@]+/g;

  const pushGap = (from: number) => {
    const gap = source.slice(prevEnd, from);
    const nl = countNewlines(gap);
    return { hadNewlineBefore: nl >= 1, hadBlankLineBefore: nl >= 2 };
  };

  const hasAncestor = (name: string) => stack.some((f) => f.name === name);

  const makeToken = (text: string, from: number, to: number, nodeName: string): FmtToken => {
    const { hadNewlineBefore, hadBlankLineBefore } = pushGap(from);
    const parentFrame = stack[stack.length - 1];
    const parentName = parentFrame?.name ?? '';
    const isComment = COMMENT_NODES.has(nodeName);
    const isStringLike = STRING_NODES.has(nodeName);
    const inArrayInit = parentName === 'ArrayInitializer';
    const arrayInitSingleLine = inArrayInit && (parentFrame?.singleLineArrayInit ?? false);
    const isBraceToken = !isComment && !isStringLike && (text === '{' || text === '}');
    const isBlockBrace =
      isBraceToken &&
      (!inArrayInit || !arrayInitSingleLine) &&
      (BLOCK_CONTAINERS.has(parentName) || parentName === 'ArrayInitializer' || parentName === '⚠');

    return {
      text,
      from,
      to,
      nodeName,
      parentName,
      hadNewlineBefore,
      hadBlankLineBefore,
      inImport: hasAncestor('ImportDeclaration') || hasAncestor('PackageDeclaration'),
      inForSpec: hasAncestor('ForSpec'),
      inTypeArgs:
        hasAncestor('TypeArguments') ||
        hasAncestor('TypeParameters') ||
        nodeName === 'TypeArguments' ||
        nodeName === 'TypeParameters',
      inArrayInit,
      arrayInitSingleLine,
      inUnary: parentName === 'UnaryExpression',
      inSwitchLabel: parentName === 'SwitchLabel',
      isComment,
      isStringLike,
      isBlockOpen: text === '{' && isBlockBrace,
      isBlockClose: text === '}' && isBlockBrace,
      isEmptyBlockPair: false,
    };
  };

  // Emit any anonymous grammar literals (such as `<` or `>` in generics) before `untilPos`
  const flushAnonGapUntil = (untilPos: number) => {
    if (untilPos <= prevEnd) return;
    const gap = source.slice(prevEnd, untilPos);
    if (gap.trim().length === 0) return;

    const baseOffset = prevEnd;
    ANON_TOKEN_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = ANON_TOKEN_REGEX.exec(gap)) !== null) {
      const absFrom = baseOffset + match.index;
      const absTo = absFrom + match[0].length;
      tokens.push(makeToken(match[0], absFrom, absTo, match[0]));
      prevEnd = absTo;
    }
  };

  function visit(cursor: TreeCursor) {
    const { name, from, to } = cursor;
    flushAnonGapUntil(from);

    if (ATOMIC_NODES.has(name)) {
      if (to > from && from >= prevEnd) {
        tokens.push(makeToken(source.slice(from, to), from, to, name));
        prevEnd = to;
      }
      return;
    }

    let singleLineArray = false;
    if (name === 'ArrayInitializer') {
      const slice = source.slice(from, to);
      singleLineArray = !slice.includes('\n') && slice.length <= 84;
    }

    stack.push({ name, from, to, singleLineArrayInit: singleLineArray });
    const hasChildren = cursor.firstChild();

    if (!hasChildren) {
      stack.pop();
      if (to > from && from >= prevEnd) {
        const raw = source.slice(from, to);
        if (raw.trim().length > 0) {
          tokens.push(makeToken(raw, from, to, name));
        }
        prevEnd = to;
      }
      return;
    }

    do {
      visit(cursor);
    } while (cursor.nextSibling());

    // Capture any anonymous closing token (e.g., `>` in TypeArguments) inside the active parent stack
    flushAnonGapUntil(to);
    cursor.parent();
    stack.pop();
  }

  visit(tree.cursor());
  flushAnonGapUntil(source.length);

  // Mark adjacent `{` `}` pairs as empty blocks (`{}`)
  for (let i = 0; i < tokens.length - 1; i++) {
    if (tokens[i].isBlockOpen && tokens[i + 1].isBlockClose) {
      tokens[i].isEmptyBlockPair = true;
      tokens[i + 1].isEmptyBlockPair = true;
    }
  }

  return tokens;
}

function isKeywordWord(text: string): boolean {
  return /^[A-Za-z_$][\w$]*$/.test(text);
}

function needsSpaceBetween(prev: FmtToken, curr: FmtToken): boolean {
  if (curr.isComment) return true;
  if (prev.text === '@' || curr.text === ',' || curr.text === ';' || curr.text === '.') {
    return false;
  }
  if (prev.text === '.' || prev.text === '(' || prev.text === '[') return false;
  if (curr.text === ')' || curr.text === ']') return false;

  if (prev.inArrayInit && prev.arrayInitSingleLine) {
    if (prev.text === '{' || curr.text === '}') return true;
  }

  // Empty block `{}` keeps braces together
  if (prev.isEmptyBlockPair && curr.isEmptyBlockPair) return false;

  // Imports / packages stay compact (`java.util.*;`)
  if (curr.inImport && (curr.text === '*' || prev.text === '.')) return false;

  // Generics: `List<Integer>`, `new ArrayList<>()`, `Map<String, List<Integer>>`
  if (curr.inTypeArgs && (curr.text === '<' || curr.text === '>' || curr.text === '<>' || prev.text === '<')) {
    return false;
  }
  if (prev.inTypeArgs && (prev.text === '>' || prev.text === '<>') && curr.text === '>') return false;
  if (prev.inTypeArgs && (prev.text === '>' || prev.text === '<>') && curr.text === '(') return false;
  if (prev.inTypeArgs && (prev.text === '>' || prev.text === '<>') && isKeywordWord(curr.text)) return true;

  // Array types / brackets: `int[] args`, `arr[i]`
  if (curr.text === '[') return false;
  if (prev.text === ']' && (curr.text === '{' || isKeywordWord(curr.text))) return true;

  // Function call vs control flow `(`
  if (curr.text === '(') {
    if (CONTROL_KEYWORD_WITH_PAREN.has(prev.text)) return true;
    if (prev.text === 'new') return true;
    if (BINARY_OR_SPACING_OPERATORS.has(prev.text)) return true;
    if (prev.text === ',' || prev.text === ':') return true;
    if (prev.text === 'return' || prev.text === 'throw' || prev.text === 'yield' || prev.text === 'case') {
      return true;
    }
    return false;
  }

  // Update operators `i++`, `++i`, `--x`
  if (curr.nodeName === 'UpdateOp' || prev.nodeName === 'UpdateOp') {
    if (
      (prev.nodeName === 'UpdateOp' && isKeywordWord(curr.text)) ||
      (curr.nodeName === 'UpdateOp' && (isKeywordWord(prev.text) || prev.text === ')' || prev.text === ']'))
    ) {
      return false;
    }
  }

  // Unary prefix operators (`-1`, `+x`, `!flag`, `~mask`)
  if (prev.inUnary && (prev.text === '-' || prev.text === '+' || prev.text === '!' || prev.text === '~')) {
    return false;
  }

  // Case / default colon has no preceding space (`case 1:`)
  if (curr.inSwitchLabel && curr.text === ':') return false;

  // Comma or semicolon in `for (...)` followed by item
  if (prev.text === ',' || prev.text === ';') return true;

  // Opening block brace
  if (curr.text === '{') return true;

  // Closing block brace followed by `else`, `catch`, `finally`, `while`
  if (prev.text === '}' && CHAIN_AFTER_CLOSE_BRACE.has(curr.text)) return true;

  // Spacing around binary/assignment/ternary/comparison operators
  if (BINARY_OR_SPACING_OPERATORS.has(curr.text) || BINARY_OR_SPACING_OPERATORS.has(prev.text)) {
    if (curr.text === '++' || curr.text === '--' || prev.text === '++' || prev.text === '--') {
      return false;
    }
    if (curr.inTypeArgs || prev.inTypeArgs) return curr.text === ',';
    return true;
  }

  // Closing parenthesis before block brace, identifier, cast expression, keyword, or literal
  if (prev.text === ')') {
    if (curr.text === '{' || isKeywordWord(curr.text) || curr.isStringLike || /^[0-9]/.test(curr.text) || curr.text === '(') {
      return true;
    }
  }

  // Annotations like `@Override`
  if (prev.parentName === 'Annotation' || prev.parentName === 'MarkerAnnotation') {
    if (curr.text === '(') return false;
  }

  return true;
}

/**
 * Formats / beautifies Java source code with consistent 4-space indentation,
 * clean operator/keyword spacing, preserved comments/strings, and proper
 * block/statement line breaks using `@codemirror/lang-java`.
 */
export function formatJavaCode(source: string): string {
  if (!source.trim()) return '';

  const tokens = collectTokens(source);
  if (tokens.length === 0) return source;

  const lines: string[] = [];
  let currentLine = '';
  let indent = 0;
  let lastLineToken: FmtToken | null = null;

  const pushIndentIfEmpty = (level: number) => {
    if (currentLine.length === 0) {
      currentLine = '    '.repeat(Math.max(0, level));
    }
  };

  const flushLine = () => {
    if (currentLine.length > 0) {
      lines.push(currentLine.replace(/[ \t]+$/, ''));
      currentLine = '';
    }
    lastLineToken = null;
  };

  const pushBlankLineIfNeeded = () => {
    if (lines.length > 0 && lines[lines.length - 1] !== '') {
      lines.push('');
    }
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const next = tokens[i + 1];

    // Trailing inline comment stays attached to previous token when on same line
    if (tok.isComment && !tok.hadNewlineBefore && lastLineToken !== null) {
      currentLine += ` ${tok.text}`;
      lastLineToken = tok;
      if (tok.nodeName === 'LineComment' || (next && next.hadNewlineBefore)) {
        flushLine();
      }
      continue;
    }

    // Check SwitchLabel (`case ...:` or `default:`) dedented by 1 inside switch block
    const isSwitchCaseStart =
      tok.inSwitchLabel && (tok.text === 'case' || tok.text === 'default');

    if (tok.isBlockClose) {
      if (!tok.isEmptyBlockPair) {
        flushLine();
        indent = Math.max(0, indent - 1);
      }
      pushIndentIfEmpty(indent);
      if (lastLineToken && needsSpaceBetween(lastLineToken, tok)) {
        currentLine += ' ';
      }
      currentLine += '}';
      lastLineToken = tok;

      const sameLineCommentFollows = next && next.isComment && !next.hadNewlineBefore;
      const chainedFollows =
        next &&
        (CHAIN_AFTER_CLOSE_BRACE.has(next.text) ||
          next.text === ';' ||
          next.text === ',' ||
          next.text === ')');

      if (!chainedFollows && !sameLineCommentFollows) {
        flushLine();
        if (next && (next.hadBlankLineBefore || indent <= 1) && !next.isBlockClose) {
          pushBlankLineIfNeeded();
        }
      }
      continue;
    }

    // Preserve intentional single blank lines at statement boundaries
    if (currentLine.length === 0 && tok.hadBlankLineBefore && lines.length > 0) {
      pushBlankLineIfNeeded();
    }

    if (tok.isComment) {
      flushLine();
      pushIndentIfEmpty(indent);
      currentLine += tok.text;
      flushLine();
      continue;
    }

    const lineIndent = isSwitchCaseStart && indent > 0 ? indent - 1 : indent;
    pushIndentIfEmpty(lineIndent);

    if (lastLineToken && needsSpaceBetween(lastLineToken, tok)) {
      currentLine += ' ';
    }
    currentLine += tok.text;
    lastLineToken = tok;

    if (tok.isBlockOpen) {
      if (tok.isEmptyBlockPair) {
        continue;
      }
      indent++;
      const sameLineCommentFollows = next && next.isComment && !next.hadNewlineBefore;
      if (!sameLineCommentFollows) {
        flushLine();
      }
      continue;
    }

    // Semicolon terminates statement line unless inside `for (...)` or trailing comment follows
    if (tok.text === ';' && !tok.inForSpec) {
      const sameLineCommentFollows = next && next.isComment && !next.hadNewlineBefore;
      if (!sameLineCommentFollows) {
        flushLine();
        // Add clean blank line after imports block
        if (tok.inImport && next && !next.inImport && !next.isComment) {
          pushBlankLineIfNeeded();
        }
      }
      continue;
    }

    // Annotations (`@Override`) break line before declaration when multiline or before method/class
    if (
      (tok.parentName === 'MarkerAnnotation' ||
        (tok.parentName === 'Annotation' && tok.text === ')')) &&
      next &&
      !next.isComment &&
      (next.hadNewlineBefore ||
        next.text === 'public' ||
        next.text === 'private' ||
        next.text === 'protected' ||
        next.text === 'static' ||
        next.text === 'class' ||
        next.text === 'void' ||
        isKeywordWord(next.text))
    ) {
      flushLine();
      continue;
    }

    // `case ...:` / `default:` breaks line before branch body
    if (tok.inSwitchLabel && tok.text === ':') {
      const sameLineCommentFollows = next && next.isComment && !next.hadNewlineBefore;
      if (!sameLineCommentFollows) {
        flushLine();
      }
    }
  }

  flushLine();

  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  return `${lines.join('\n')}\n`;
}
