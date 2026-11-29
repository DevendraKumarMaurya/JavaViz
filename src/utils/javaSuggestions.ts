import {
  type Completion,
  type CompletionContext,
  type CompletionResult,
  snippetCompletion,
} from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';

export type SuggestionKind = 'method' | 'field' | 'var' | 'class' | 'keyword' | 'snippet';

export interface JavaSuggestion {
  label: string;
  insertText: string;
  kind: SuggestionKind;
  detail: string;
  /** Offset from start of insertText where cursor should land after insertion */
  cursorOffset?: number;
}

export interface JavaCompletionResult {
  replaceFrom: number;
  replaceTo: number;
  typedPrefix: string;
  items: JavaSuggestion[];
}

interface ParsedClassInfo {
  name: string;
  fields: Array<{ name: string; type: string }>;
  methods: Array<{ name: string; params: string; returnType: string }>;
}

interface ParsedSymbols {
  variables: Map<string, string>;
  classes: Map<string, ParsedClassInfo>;
  methods: Array<{ name: string; params: string; returnType: string }>;
}

const JAVA_PRIMITIVE_TYPES = new Set([
  'int',
  'long',
  'double',
  'float',
  'short',
  'byte',
  'char',
  'boolean',
  'var',
]);

const NON_TYPE_KEYWORDS = new Set([
  'return',
  'else',
  'import',
  'package',
  'throw',
  'new',
  'case',
  'yield',
  'break',
  'continue',
  'public',
  'private',
  'protected',
  'static',
  'final',
  'abstract',
  'synchronized',
  'extends',
  'implements',
]);

const JAVA_KEYWORDS: Array<{ label: string; detail: string; boost?: number }> = [
  { label: 'class', detail: 'declaration', boost: 25 },
  { label: 'public', detail: 'modifier', boost: 20 },
  { label: 'private', detail: 'modifier', boost: 16 },
  { label: 'protected', detail: 'modifier', boost: 12 },
  { label: 'static', detail: 'modifier', boost: 18 },
  { label: 'final', detail: 'modifier', boost: 14 },
  { label: 'void', detail: 'return type', boost: 18 },
  { label: 'return', detail: 'keyword', boost: 18 },
  { label: 'int', detail: 'primitive', boost: 18 },
  { label: 'long', detail: 'primitive', boost: 14 },
  { label: 'double', detail: 'primitive', boost: 14 },
  { label: 'float', detail: 'primitive', boost: 10 },
  { label: 'boolean', detail: 'primitive', boost: 16 },
  { label: 'char', detail: 'primitive', boost: 14 },
  { label: 'byte', detail: 'primitive', boost: 8 },
  { label: 'short', detail: 'primitive', boost: 8 },
  { label: 'var', detail: 'type inference', boost: 10 },
  { label: 'new', detail: 'keyword', boost: 16 },
  { label: 'if', detail: 'control flow', boost: 18 },
  { label: 'else', detail: 'control flow', boost: 16 },
  { label: 'for', detail: 'loop', boost: 18 },
  { label: 'while', detail: 'loop', boost: 16 },
  { label: 'do', detail: 'loop', boost: 8 },
  { label: 'switch', detail: 'control flow', boost: 12 },
  { label: 'case', detail: 'switch label', boost: 10 },
  { label: 'default', detail: 'switch label', boost: 8 },
  { label: 'break', detail: 'keyword', boost: 12 },
  { label: 'continue', detail: 'keyword', boost: 12 },
  { label: 'try', detail: 'exception', boost: 12 },
  { label: 'catch', detail: 'exception', boost: 12 },
  { label: 'finally', detail: 'exception', boost: 10 },
  { label: 'throw', detail: 'exception', boost: 10 },
  { label: 'throws', detail: 'exception', boost: 10 },
  { label: 'extends', detail: 'inheritance', boost: 14 },
  { label: 'implements', detail: 'interface', boost: 14 },
  { label: 'interface', detail: 'declaration', boost: 14 },
  { label: 'enum', detail: 'declaration', boost: 12 },
  { label: 'record', detail: 'declaration', boost: 10 },
  { label: 'abstract', detail: 'modifier', boost: 10 },
  { label: 'this', detail: 'reference', boost: 14 },
  { label: 'super', detail: 'reference', boost: 10 },
  { label: 'import', detail: 'directive', boost: 14 },
  { label: 'package', detail: 'directive', boost: 8 },
  { label: 'instanceof', detail: 'operator', boost: 10 },
  { label: 'synchronized', detail: 'modifier', boost: 6 },
  { label: 'assert', detail: 'keyword', boost: 6 },
  { label: 'yield', detail: 'keyword', boost: 6 },
  { label: 'true', detail: 'boolean literal', boost: 14 },
  { label: 'false', detail: 'boolean literal', boost: 14 },
  { label: 'null', detail: 'literal', boost: 14 },
];

const BUILTIN_JAVA_CLASSES: Array<{ label: string; detail: string; boost?: number }> = [
  { label: 'String', detail: 'java.lang', boost: 18 },
  { label: 'System', detail: 'java.lang', boost: 18 },
  { label: 'Scanner', detail: 'java.util', boost: 16 },
  { label: 'StringBuilder', detail: 'java.lang', boost: 14 },
  { label: 'Integer', detail: 'java.lang', boost: 14 },
  { label: 'Double', detail: 'java.lang', boost: 10 },
  { label: 'Boolean', detail: 'java.lang', boost: 10 },
  { label: 'Character', detail: 'java.lang', boost: 10 },
  { label: 'Long', detail: 'java.lang', boost: 10 },
  { label: 'Math', detail: 'java.lang', boost: 14 },
  { label: 'Arrays', detail: 'java.util', boost: 14 },
  { label: 'Collections', detail: 'java.util', boost: 14 },
  { label: 'List', detail: 'java.util', boost: 14 },
  { label: 'ArrayList', detail: 'java.util', boost: 14 },
  { label: 'LinkedList', detail: 'java.util', boost: 12 },
  { label: 'Map', detail: 'java.util', boost: 14 },
  { label: 'HashMap', detail: 'java.util', boost: 14 },
  { label: 'TreeMap', detail: 'java.util', boost: 10 },
  { label: 'Set', detail: 'java.util', boost: 12 },
  { label: 'HashSet', detail: 'java.util', boost: 12 },
  { label: 'Stack', detail: 'java.util', boost: 12 },
  { label: 'Queue', detail: 'java.util', boost: 12 },
  { label: 'ArrayDeque', detail: 'java.util', boost: 10 },
  { label: 'PriorityQueue', detail: 'java.util', boost: 10 },
  { label: 'Object', detail: 'java.lang', boost: 10 },
  { label: 'Exception', detail: 'java.lang', boost: 10 },
  { label: 'RuntimeException', detail: 'java.lang', boost: 8 },
];

const BUILTIN_MEMBERS: Record<string, JavaSuggestion[]> = {
  System: [
    { label: 'out', insertText: 'out', kind: 'field', detail: 'PrintStream' },
    { label: 'err', insertText: 'err', kind: 'field', detail: 'PrintStream' },
    { label: 'in', insertText: 'in', kind: 'field', detail: 'InputStream' },
  ],
  'System.out': [
    {
      label: 'println(...)',
      insertText: 'println()',
      kind: 'method',
      detail: 'void',
      cursorOffset: 8,
    },
    {
      label: 'print(...)',
      insertText: 'print()',
      kind: 'method',
      detail: 'void',
      cursorOffset: 6,
    },
    {
      label: 'printf(fmt, ...)',
      insertText: 'printf("%s%n", )',
      kind: 'method',
      detail: 'PrintStream',
      cursorOffset: 15,
    },
  ],
  'System.err': [
    {
      label: 'println(...)',
      insertText: 'println()',
      kind: 'method',
      detail: 'void',
      cursorOffset: 8,
    },
    {
      label: 'print(...)',
      insertText: 'print()',
      kind: 'method',
      detail: 'void',
      cursorOffset: 6,
    },
  ],
  Scanner: [
    { label: 'nextInt()', insertText: 'nextInt()', kind: 'method', detail: 'int' },
    { label: 'nextLine()', insertText: 'nextLine()', kind: 'method', detail: 'String' },
    { label: 'next()', insertText: 'next()', kind: 'method', detail: 'String' },
    { label: 'nextDouble()', insertText: 'nextDouble()', kind: 'method', detail: 'double' },
    { label: 'nextLong()', insertText: 'nextLong()', kind: 'method', detail: 'long' },
    { label: 'nextBoolean()', insertText: 'nextBoolean()', kind: 'method', detail: 'boolean' },
    { label: 'hasNextInt()', insertText: 'hasNextInt()', kind: 'method', detail: 'boolean' },
    { label: 'hasNextLine()', insertText: 'hasNextLine()', kind: 'method', detail: 'boolean' },
    { label: 'hasNext()', insertText: 'hasNext()', kind: 'method', detail: 'boolean' },
    { label: 'close()', insertText: 'close()', kind: 'method', detail: 'void' },
  ],
  String: [
    { label: 'length()', insertText: 'length()', kind: 'method', detail: 'int' },
    { label: 'charAt(i)', insertText: 'charAt(0)', kind: 'method', detail: 'char', cursorOffset: 7 },
    { label: 'equals(other)', insertText: 'equals()', kind: 'method', detail: 'boolean', cursorOffset: 7 },
    { label: 'substring(start, end)', insertText: 'substring(0, )', kind: 'method', detail: 'String', cursorOffset: 13 },
    { label: 'contains(s)', insertText: 'contains()', kind: 'method', detail: 'boolean', cursorOffset: 9 },
    { label: 'indexOf(s)', insertText: 'indexOf()', kind: 'method', detail: 'int', cursorOffset: 8 },
    { label: 'split(regex)', insertText: 'split(" ")', kind: 'method', detail: 'String[]' },
    { label: 'trim()', insertText: 'trim()', kind: 'method', detail: 'String' },
    { label: 'toCharArray()', insertText: 'toCharArray()', kind: 'method', detail: 'char[]' },
    { label: 'toLowerCase()', insertText: 'toLowerCase()', kind: 'method', detail: 'String' },
    { label: 'toUpperCase()', insertText: 'toUpperCase()', kind: 'method', detail: 'String' },
    { label: 'isEmpty()', insertText: 'isEmpty()', kind: 'method', detail: 'boolean' },
  ],
  StringBuilder: [
    { label: 'append(val)', insertText: 'append()', kind: 'method', detail: 'StringBuilder', cursorOffset: 7 },
    { label: 'toString()', insertText: 'toString()', kind: 'method', detail: 'String' },
    { label: 'reverse()', insertText: 'reverse()', kind: 'method', detail: 'StringBuilder' },
    { label: 'length()', insertText: 'length()', kind: 'method', detail: 'int' },
    { label: 'charAt(i)', insertText: 'charAt(0)', kind: 'method', detail: 'char', cursorOffset: 7 },
    { label: 'deleteCharAt(i)', insertText: 'deleteCharAt()', kind: 'method', detail: 'StringBuilder', cursorOffset: 13 },
  ],
  List: [
    { label: 'add(item)', insertText: 'add()', kind: 'method', detail: 'boolean', cursorOffset: 4 },
    { label: 'addAll(coll)', insertText: 'addAll()', kind: 'method', detail: 'boolean', cursorOffset: 7 },
    { label: 'get(index)', insertText: 'get()', kind: 'method', detail: 'E', cursorOffset: 4 },
    { label: 'set(index, val)', insertText: 'set(, )', kind: 'method', detail: 'E', cursorOffset: 4 },
    { label: 'remove(index)', insertText: 'remove()', kind: 'method', detail: 'E', cursorOffset: 7 },
    { label: 'size()', insertText: 'size()', kind: 'method', detail: 'int' },
    { label: 'isEmpty()', insertText: 'isEmpty()', kind: 'method', detail: 'boolean' },
    { label: 'contains(val)', insertText: 'contains()', kind: 'method', detail: 'boolean', cursorOffset: 9 },
  ],
  Map: [
    { label: 'put(key, val)', insertText: 'put(, )', kind: 'method', detail: 'V', cursorOffset: 4 },
    { label: 'putAll(map)', insertText: 'putAll()', kind: 'method', detail: 'void', cursorOffset: 7 },
    { label: 'get(key)', insertText: 'get()', kind: 'method', detail: 'V', cursorOffset: 4 },
    { label: 'getOrDefault(key, def)', insertText: 'getOrDefault(, )', kind: 'method', detail: 'V', cursorOffset: 13 },
    { label: 'containsKey(key)', insertText: 'containsKey()', kind: 'method', detail: 'boolean', cursorOffset: 12 },
    { label: 'keySet()', insertText: 'keySet()', kind: 'method', detail: 'Set<K>' },
    { label: 'values()', insertText: 'values()', kind: 'method', detail: 'Collection<V>' },
    { label: 'size()', insertText: 'size()', kind: 'method', detail: 'int' },
    { label: 'isEmpty()', insertText: 'isEmpty()', kind: 'method', detail: 'boolean' },
  ],
  Set: [
    { label: 'add(val)', insertText: 'add()', kind: 'method', detail: 'boolean', cursorOffset: 4 },
    { label: 'addAll(coll)', insertText: 'addAll()', kind: 'method', detail: 'boolean', cursorOffset: 7 },
    { label: 'contains(val)', insertText: 'contains()', kind: 'method', detail: 'boolean', cursorOffset: 9 },
    { label: 'remove(val)', insertText: 'remove()', kind: 'method', detail: 'boolean', cursorOffset: 7 },
    { label: 'size()', insertText: 'size()', kind: 'method', detail: 'int' },
    { label: 'isEmpty()', insertText: 'isEmpty()', kind: 'method', detail: 'boolean' },
  ],
  Stack: [
    { label: 'push(val)', insertText: 'push()', kind: 'method', detail: 'E', cursorOffset: 5 },
    { label: 'pop()', insertText: 'pop()', kind: 'method', detail: 'E' },
    { label: 'peek()', insertText: 'peek()', kind: 'method', detail: 'E' },
    { label: 'addAll(coll)', insertText: 'addAll()', kind: 'method', detail: 'boolean', cursorOffset: 7 },
    { label: 'isEmpty()', insertText: 'isEmpty()', kind: 'method', detail: 'boolean' },
    { label: 'size()', insertText: 'size()', kind: 'method', detail: 'int' },
  ],
  Queue: [
    { label: 'offer(val)', insertText: 'offer()', kind: 'method', detail: 'boolean', cursorOffset: 6 },
    { label: 'poll()', insertText: 'poll()', kind: 'method', detail: 'E' },
    { label: 'peek()', insertText: 'peek()', kind: 'method', detail: 'E' },
    { label: 'add(val)', insertText: 'add()', kind: 'method', detail: 'boolean', cursorOffset: 4 },
    { label: 'addAll(coll)', insertText: 'addAll()', kind: 'method', detail: 'boolean', cursorOffset: 7 },
    { label: 'isEmpty()', insertText: 'isEmpty()', kind: 'method', detail: 'boolean' },
    { label: 'size()', insertText: 'size()', kind: 'method', detail: 'int' },
  ],
  Arrays: [
    { label: 'toString(arr)', insertText: 'toString()', kind: 'method', detail: 'String', cursorOffset: 9 },
    { label: 'deepToString(arr)', insertText: 'deepToString()', kind: 'method', detail: 'String', cursorOffset: 13 },
    { label: 'sort(arr)', insertText: 'sort()', kind: 'method', detail: 'void', cursorOffset: 5 },
    { label: 'fill(arr, val)', insertText: 'fill(, )', kind: 'method', detail: 'void', cursorOffset: 5 },
    { label: 'copyOf(arr, len)', insertText: 'copyOf(, )', kind: 'method', detail: 'T[]', cursorOffset: 7 },
    { label: 'binarySearch(arr, key)', insertText: 'binarySearch(, )', kind: 'method', detail: 'int', cursorOffset: 13 },
  ],
  Collections: [
    { label: 'sort(list)', insertText: 'sort()', kind: 'method', detail: 'void', cursorOffset: 5 },
    { label: 'reverse(list)', insertText: 'reverse()', kind: 'method', detail: 'void', cursorOffset: 8 },
    { label: 'max(coll)', insertText: 'max()', kind: 'method', detail: 'T', cursorOffset: 4 },
    { label: 'min(coll)', insertText: 'min()', kind: 'method', detail: 'T', cursorOffset: 4 },
    { label: 'swap(list, i, j)', insertText: 'swap(, , )', kind: 'method', detail: 'void', cursorOffset: 5 },
  ],
  Math: [
    { label: 'max(a, b)', insertText: 'max(, )', kind: 'method', detail: 'numeric', cursorOffset: 4 },
    { label: 'min(a, b)', insertText: 'min(, )', kind: 'method', detail: 'numeric', cursorOffset: 4 },
    { label: 'abs(x)', insertText: 'abs()', kind: 'method', detail: 'numeric', cursorOffset: 4 },
    { label: 'pow(a, b)', insertText: 'pow(, )', kind: 'method', detail: 'double', cursorOffset: 4 },
    { label: 'sqrt(x)', insertText: 'sqrt()', kind: 'method', detail: 'double', cursorOffset: 5 },
    { label: 'floor(x)', insertText: 'floor()', kind: 'method', detail: 'double', cursorOffset: 6 },
    { label: 'ceil(x)', insertText: 'ceil()', kind: 'method', detail: 'double', cursorOffset: 5 },
    { label: 'PI', insertText: 'PI', kind: 'field', detail: 'double' },
  ],
  Integer: [
    { label: 'compare(a, b)', insertText: 'compare(, )', kind: 'method', detail: 'int', cursorOffset: 8 },
    { label: 'parseInt(s)', insertText: 'parseInt()', kind: 'method', detail: 'int', cursorOffset: 9 },
    { label: 'valueOf(val)', insertText: 'valueOf()', kind: 'method', detail: 'Integer', cursorOffset: 8 },
    { label: 'toString(n)', insertText: 'toString()', kind: 'method', detail: 'String', cursorOffset: 9 },
    { label: 'MAX_VALUE', insertText: 'MAX_VALUE', kind: 'field', detail: 'int' },
    { label: 'MIN_VALUE', insertText: 'MIN_VALUE', kind: 'field', detail: 'int' },
  ],
};

function normalizeContainerType(rawType: string): string {
  const clean = rawType.replace(/<.*>/g, '').trim();
  if (clean.endsWith('[]')) return 'Array';
  if (clean === 'ArrayList' || clean === 'LinkedList' || clean === 'List') return 'List';
  if (clean === 'HashMap' || clean === 'LinkedHashMap' || clean === 'TreeMap' || clean === 'Map') {
    return 'Map';
  }
  if (clean === 'HashSet' || clean === 'LinkedHashSet' || clean === 'TreeSet' || clean === 'Set') {
    return 'Set';
  }
  if (clean === 'ArrayDeque' || clean === 'PriorityQueue' || clean === 'Queue') return 'Queue';
  if (clean === 'StringBuffer') return 'StringBuilder';
  return clean;
}

function extractJavaSymbols(docText: string): ParsedSymbols {
  const variables = new Map<string, string>();
  const classes = new Map<string, ParsedClassInfo>();
  const methods: Array<{ name: string; params: string; returnType: string }> = [];

  const classRegex =
    /\b(?:public\s+|private\s+|protected\s+)?(?:static\s+|abstract\s+|final\s+)*(?:class|interface|record|enum)\s+([A-Za-z_]\w*)/g;
  let cm: RegExpExecArray | null;
  while ((cm = classRegex.exec(docText)) !== null) {
    const className = cm[1];
    if (!classes.has(className)) {
      classes.set(className, { name: className, fields: [], methods: [] });
    }
  }

  const declRegex =
    /\b([A-Za-z_]\w*(?:<[^>;={}\n]+>)?(?:\s*\[\])*)\s+([A-Za-z_]\w*)\s*(?:[=;,)]|:\s)/g;
  let vm: RegExpExecArray | null;
  while ((vm = declRegex.exec(docText)) !== null) {
    const rawType = vm[1].replace(/\s+/g, '');
    const varName = vm[2];
    if (NON_TYPE_KEYWORDS.has(rawType)) continue;
    if (!variables.has(varName)) {
      variables.set(varName, rawType);
    }
  }

  const methodRegex =
    /\b(?:public\s+|private\s+|protected\s+|static\s+|final\s+)*([A-Za-z_]\w*(?:<[^>{}\n]+>)?(?:\[\])*)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{/g;
  let mm: RegExpExecArray | null;
  while ((mm = methodRegex.exec(docText)) !== null) {
    const returnType = mm[1];
    const methodName = mm[2];
    const params = mm[3].trim();
    if (['if', 'while', 'for', 'switch', 'catch'].includes(methodName)) continue;
    methods.push({ name: methodName, params, returnType });

    if (params) {
      for (const part of params.split(',')) {
        const tokens = part.trim().split(/\s+/);
        if (tokens.length >= 2) {
          const pName = tokens[tokens.length - 1];
          const pType = tokens.slice(0, -1).join('');
          variables.set(pName, pType);
        }
      }
    }
  }

  for (const clsName of classes.keys()) {
    const clsPattern = new RegExp(`\\bclass\\s+${clsName}\\b[^{]*\\{([\\s\\S]{0,1600})`);
    const match = clsPattern.exec(docText);
    if (!match) continue;
    const lines = match[1].split('\n');
    let depth = 1;
    const info = classes.get(clsName)!;
    for (const line of lines) {
      const openCount = (line.match(/\{/g) ?? []).length;
      const closeCount = (line.match(/\}/g) ?? []).length;
      if (depth === 1) {
        const fieldMatch =
          /^\s*(?:public|private|protected|static|final|\s)*([A-Za-z_]\w*(?:<[^>]+>)?(?:\[\])*)\s+([A-Za-z_]\w*)\s*(?:=|;)/.exec(
            line,
          );
        if (fieldMatch && !['return', 'throw', 'break', 'continue'].includes(fieldMatch[1])) {
          info.fields.push({ type: fieldMatch[1], name: fieldMatch[2] });
        }
        const mMatch =
          /^\s*(?:public|private|protected|static|\s)*([A-Za-z_]\w*(?:<[^>]+>)?(?:\[\])*)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/.exec(
            line,
          );
        if (mMatch) {
          info.methods.push({
            returnType: mMatch[1],
            name: mMatch[2],
            params: mMatch[3].trim(),
          });
        }
      }
      depth += openCount - closeCount;
      if (depth <= 0) break;
    }
  }

  return { variables, classes, methods };
}

function resolveExpressionType(exprChain: string, symbols: ParsedSymbols): string | null {
  const parts = exprChain
    .split('.')
    .map((p) => p.replace(/\(.*\)$/, '').replace(/\[.*\]$/, '').trim());
  if (parts.length === 0 || !parts[0]) return null;

  if (exprChain === 'System' || exprChain === 'System.out' || exprChain === 'System.err') {
    return exprChain;
  }
  if (BUILTIN_MEMBERS[parts[0]] && parts.length === 1) {
    return parts[0];
  }

  let currentType: string | undefined = symbols.variables.get(parts[0]);
  if (!currentType && parts[0] === 'this') {
    for (const cls of symbols.classes.values()) {
      if (cls.fields.length > 0) {
        currentType = cls.name;
        break;
      }
    }
  }
  if (!currentType) return null;

  for (let i = 1; i < parts.length; i++) {
    const clsInfo = symbols.classes.get(normalizeContainerType(currentType));
    if (!clsInfo) return null;
    const f = clsInfo.fields.find((fld) => fld.name === parts[i]);
    if (f) {
      currentType = f.type;
      continue;
    }
    const m = clsInfo.methods.find((mtd) => mtd.name === parts[i]);
    if (m) {
      currentType = m.returnType;
      continue;
    }
    return null;
  }

  return currentType;
}

function getMemberSuggestionsForType(typeName: string, symbols: ParsedSymbols): JavaSuggestion[] {
  const normalized = normalizeContainerType(typeName);
  if (normalized === 'Array') {
    return [{ label: 'length', insertText: 'length', kind: 'field', detail: 'int' }];
  }

  const builtin = BUILTIN_MEMBERS[typeName] ?? BUILTIN_MEMBERS[normalized];
  if (builtin) return builtin;

  const customClass = symbols.classes.get(normalized);
  if (!customClass) return [];

  const results: JavaSuggestion[] = [];
  for (const field of customClass.fields) {
    results.push({
      label: field.name,
      insertText: field.name,
      kind: 'field',
      detail: field.type,
    });
  }
  for (const method of customClass.methods) {
    const insertText = `${method.name}()`;
    const hasParams = method.params.length > 0;
    results.push({
      label: `${method.name}(${method.params})`,
      insertText,
      kind: 'method',
      detail: method.returnType,
      cursorOffset: hasParams ? method.name.length + 1 : method.name.length + 2,
    });
  }
  return results;
}

function toCodeMirrorMemberCompletion(item: JavaSuggestion): Completion {
  const applyText = item.insertText;
  const cursorOffset = item.cursorOffset;

  if (cursorOffset !== undefined && cursorOffset < applyText.length) {
    const before = applyText.slice(0, cursorOffset);
    const after = applyText.slice(cursorOffset);
    return snippetCompletion(`${before}\${}${after}`, {
      label: item.label,
      type: item.kind === 'field' ? 'property' : 'method',
      detail: item.detail,
    });
  }

  return {
    label: item.label,
    apply: applyText,
    type: item.kind === 'field' ? 'property' : 'method',
    detail: item.detail,
  };
}

const SNIPPET_COMPLETIONS: Completion[] = [
  snippetCompletion('class ${Name} {\n\t${}\n}', {
    label: 'class { ... }',
    detail: 'class template',
    type: 'type',
    boost: -5,
  }),
  snippetCompletion('public static void main(String[] args) {\n\t${}\n}', {
    label: 'psvm',
    detail: 'public static void main',
    type: 'function',
    boost: 10,
  }),
  snippetCompletion('public static void main(String[] args) {\n\t${}\n}', {
    label: 'main',
    detail: 'main method template',
    type: 'function',
    boost: 8,
  }),
  snippetCompletion('System.out.println(${});', {
    label: 'sout',
    detail: 'System.out.println(...)',
    type: 'function',
    boost: 12,
  }),
  snippetCompletion('for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n\t${}\n}', {
    label: 'fori',
    detail: 'indexed for loop',
    type: 'keyword',
    boost: 6,
  }),
  snippetCompletion('Scanner sc = new Scanner(System.in);', {
    label: 'scanner',
    detail: 'Scanner stdin setup',
    type: 'variable',
    boost: 5,
  }),
  snippetCompletion('if (${condition}) {\n\t${}\n}', {
    label: 'ifelse',
    detail: 'if block',
    type: 'keyword',
    boost: 4,
  }),
  snippetCompletion('try {\n\t${}\n} catch (${Exception} ${e}) {\n\t${}\n}', {
    label: 'trycatch',
    detail: 'try/catch block',
    type: 'keyword',
    boost: 4,
  }),
  {
    label: 'import java.util.*;',
    type: 'namespace',
    detail: 'Collections & Scanner',
    boost: 4,
  },
  {
    label: 'import java.util.Scanner;',
    type: 'namespace',
    detail: 'Scanner import',
    boost: 4,
  },
];

const STATIC_KEYWORD_COMPLETIONS: Completion[] = JAVA_KEYWORDS.map((kw) => ({
  label: kw.label,
  type: 'keyword',
  detail: kw.detail,
  boost: kw.boost ?? 10,
}));

const STATIC_CLASS_COMPLETIONS: Completion[] = BUILTIN_JAVA_CLASSES.map((cls) => ({
  label: cls.label,
  type: 'class',
  detail: cls.detail,
  boost: cls.boost ?? 10,
}));

const SKIP_AUTO_AST_NODES = new Set([
  'LineComment',
  'BlockComment',
  'StringLiteral',
  'TextBlock',
  'CharacterLiteral',
]);

function isDeclaringIdentifierBefore(docText: string, pos: number): boolean {
  const before = docText.slice(Math.max(0, pos - 160), pos);
  const lastNl = before.lastIndexOf('\n');
  const lineBefore = before.slice(lastNl + 1);
  return /\b(?:class|interface|enum|record|int|long|double|float|boolean|char|short|byte|void)\s+[A-Za-z_]\w*$/.test(
    lineBefore,
  );
}

/**
 * CodeMirror 6 completion source providing Java syntax keywords, built-in types,
 * snippets, local variables/methods/classes, and `.` member completions.
 */
export function javaCompletionSource(context: CompletionContext): CompletionResult | null {
  const node = syntaxTree(context.state).resolveInner(context.pos, -1);
  if (!context.explicit && SKIP_AUTO_AST_NODES.has(node.name)) {
    return null;
  }

  const docText = context.state.doc.toString();
  const symbols = extractJavaSymbols(docText);

  // 1. Member completion after `.` (e.g. `System.out.pri` or `sc.` or `head.`)
  const memberMatch = context.matchBefore(/[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*\.[A-Za-z_0-9]*/);
  if (memberMatch) {
    const dotIdx = memberMatch.text.lastIndexOf('.');
    const chain = memberMatch.text.slice(0, dotIdx);
    const resolvedType = resolveExpressionType(chain, symbols);
    const members = resolvedType ? getMemberSuggestionsForType(resolvedType, symbols) : [];
    if (members.length === 0) return null;

    return {
      from: memberMatch.from + dotIdx + 1,
      to: context.pos,
      options: members.map(toCodeMirrorMemberCompletion),
      validFor: /^[A-Za-z_]\w*$/,
    };
  }

  // 2. Word / syntax prefix completion (`cla` -> `class`, `pub` -> `public`, variables, etc.)
  const wordMatch = context.matchBefore(/[A-Za-z_]\w*/);
  if (!wordMatch && !context.explicit) {
    return null;
  }

  if (wordMatch && !context.explicit && isDeclaringIdentifierBefore(docText, context.pos)) {
    return null;
  }

  const from = wordMatch ? wordMatch.from : context.pos;
  const options: Completion[] = [];
  const seen = new Set<string>();

  const pushUnique = (c: Completion) => {
    const key = `${c.label}::${c.detail ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    options.push(c);
  };

  for (const [varName, varType] of symbols.variables.entries()) {
    pushUnique({
      label: varName,
      type: 'variable',
      detail: JAVA_PRIMITIVE_TYPES.has(varType) ? varType : varType,
      boost: 22,
    });
  }

  for (const m of symbols.methods) {
    if (m.name === 'main') continue;
    const tpl = m.params ? `${m.name}(\${})` : `${m.name}()`;
    pushUnique(
      snippetCompletion(tpl, {
        label: m.name,
        type: 'method',
        detail: `${m.returnType}(${m.params})`,
        boost: 20,
      }),
    );
  }

  for (const cls of symbols.classes.values()) {
    pushUnique({
      label: cls.name,
      type: 'class',
      detail: 'class',
      boost: 19,
    });
  }

  for (const kw of STATIC_KEYWORD_COMPLETIONS) pushUnique(kw);
  for (const cls of STATIC_CLASS_COMPLETIONS) pushUnique(cls);
  for (const snip of SNIPPET_COMPLETIONS) pushUnique(snip);

  return {
    from,
    to: context.pos,
    options,
    validFor: /^[A-Za-z_]\w*$/,
  };
}

const SNIPPET_AND_KEYWORD_SUGGESTIONS: JavaSuggestion[] = [
  ...JAVA_KEYWORDS.map((kw) => ({
    label: kw.label,
    insertText: kw.label,
    kind: 'keyword' as const,
    detail: kw.detail,
  })),
  ...BUILTIN_JAVA_CLASSES.map((cls) => ({
    label: cls.label,
    insertText: cls.label,
    kind: 'class' as const,
    detail: cls.detail,
  })),
  {
    label: 'sout',
    insertText: 'System.out.println();',
    kind: 'snippet',
    detail: 'System.out.println snippet',
    cursorOffset: 19,
  },
  {
    label: 'psvm',
    insertText: 'public static void main(String[] args) {\n    \n}',
    kind: 'snippet',
    detail: 'Main method snippet',
    cursorOffset: 45,
  },
  {
    label: 'fori',
    insertText: 'for (int i = 0; i < n; i++) {\n    \n}',
    kind: 'snippet',
    detail: 'Indexed for loop',
    cursorOffset: 20,
  },
  {
    label: 'Scanner sc = new Scanner(System.in);',
    insertText: 'Scanner sc = new Scanner(System.in);',
    kind: 'snippet',
    detail: 'Scanner stdin setup',
  },
];

/**
 * Pure prefix/member completion helper used for unit testing and inspection.
 */
export function computeJavaSuggestions(
  docText: string,
  cursorPos: number,
): JavaCompletionResult {
  const safePos = Math.max(0, Math.min(cursorPos, docText.length));
  const beforeCursor = docText.slice(0, safePos);
  const lastNewline = beforeCursor.lastIndexOf('\n');
  const lineBefore = beforeCursor.slice(lastNewline + 1);
  const symbols = extractJavaSymbols(docText);

  const memberMatch = /([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\.([A-Za-z_]\w*)?$/.exec(lineBefore);
  if (memberMatch) {
    const chain = memberMatch[1];
    const memberPrefix = memberMatch[2] ?? '';
    const replaceFrom = safePos - memberPrefix.length;
    const resolvedType = resolveExpressionType(chain, symbols);
    const candidates = resolvedType ? getMemberSuggestionsForType(resolvedType, symbols) : [];

    const lowerPrefix = memberPrefix.toLowerCase();
    const filtered = candidates.filter((item) => {
      if (!memberPrefix) return true;
      return (
        item.insertText.toLowerCase().startsWith(lowerPrefix) ||
        item.label.toLowerCase().startsWith(lowerPrefix)
      );
    });

    return {
      replaceFrom,
      replaceTo: safePos,
      typedPrefix: memberPrefix,
      items: filtered.slice(0, 12),
    };
  }

  const wordMatch = /([A-Za-z_]\w*)$/.exec(lineBefore);
  const prefix = wordMatch ? wordMatch[1] : '';
  const replaceFrom = safePos - prefix.length;
  const lowerPrefix = prefix.toLowerCase();

  const seenInsert = new Set<string>();
  const allCandidates: JavaSuggestion[] = [];

  for (const [varName, varType] of symbols.variables.entries()) {
    if (varName === 'args' && prefix === '') continue;
    if (seenInsert.has(varName)) continue;
    seenInsert.add(varName);
    allCandidates.push({
      label: varName,
      insertText: varName,
      kind: 'var',
      detail: JAVA_PRIMITIVE_TYPES.has(varType) ? varType : `${varType} var`,
    });
  }

  for (const m of symbols.methods) {
    if (m.name === 'main') continue;
    const insertText = `${m.name}()`;
    if (seenInsert.has(insertText)) continue;
    seenInsert.add(insertText);
    const hasParams = m.params.length > 0;
    allCandidates.push({
      label: `${m.name}(${m.params})`,
      insertText,
      kind: 'method',
      detail: `${m.returnType} method`,
      cursorOffset: hasParams ? m.name.length + 1 : m.name.length + 2,
    });
  }

  for (const cls of symbols.classes.values()) {
    if (!seenInsert.has(cls.name)) {
      seenInsert.add(cls.name);
      allCandidates.push({
        label: cls.name,
        insertText: cls.name,
        kind: 'class',
        detail: 'class',
      });
    }
  }

  for (const item of SNIPPET_AND_KEYWORD_SUGGESTIONS) {
    const dedupeKey = `${item.label}::${item.insertText}`;
    if (!seenInsert.has(dedupeKey)) {
      seenInsert.add(dedupeKey);
      allCandidates.push(item);
    }
  }

  if (!prefix) {
    return {
      replaceFrom: safePos,
      replaceTo: safePos,
      typedPrefix: '',
      items: allCandidates.slice(0, 12),
    };
  }

  const matches = allCandidates
    .filter((item) => {
      const lInsert = item.insertText.toLowerCase();
      const lLabel = item.label.toLowerCase();
      return lInsert.startsWith(lowerPrefix) || lLabel.startsWith(lowerPrefix);
    })
    .sort((a, b) => {
      const aExact = a.insertText.toLowerCase() === lowerPrefix ? 0 : 1;
      const bExact = b.insertText.toLowerCase() === lowerPrefix ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      const rank = (k: SuggestionKind) =>
        k === 'keyword' ? 0 : k === 'var' ? 1 : k === 'method' ? 2 : k === 'class' ? 3 : 4;
      return rank(a.kind) - rank(b.kind);
    });

  return {
    replaceFrom,
    replaceTo: safePos,
    typedPrefix: prefix,
    items: matches.slice(0, 12),
  };
}
