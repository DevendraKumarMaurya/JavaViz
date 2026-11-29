import type {
  JavaBlockStmt,
  JavaClassDecl,
  JavaExpr,
  JavaMethodDecl,
  JavaParameter,
  JavaProgram,
  JavaStmt,
  JavaTypeRef,
  JavaVarDeclStmt,
  JavaVarInitializer,
} from './ast';
import {
  BUILTIN_COLLECTION_CLASSES,
  isBuiltinExceptionSubtype,
  tryBuiltinConstructor,
  tryBuiltinInstanceCall,
  tryBuiltinStaticCall,
  tryBuiltinStaticField,
  type VMHost,
} from './builtins';
import { parseJavaProgram } from './parser';
import type {
  EngineErrorInfo,
  EngineOptions,
  ExecutionSnapshot,
  ExecutionTrace,
  FieldSnapshot,
  HeapObject,
  JavaValue,
  MemoryEdge,
  OutputEntry,
  PendingInputRequest,
  PrimitiveTypeName,
  ScopeSnapshot,
  SourceLocation,
  StackFrameSnapshot,
  StepEventKind,
  VariableSnapshot,
} from './types';
import {
  coerceToPrimitiveType,
  defaultValueForType,
  formatJavaValue,
  formatTypeRef,
  javaValuesEqual,
  nullVal,
  primBoolean,
  primByte,
  primChar,
  primDouble,
  primFloat,
  primInt,
  primLong,
  primShort,
  promotedType,
  refVal,
  toBoolean,
  toNumeric,
  unboxIfNeeded,
  valueToJavaString,
  voidVal,
} from './values';

class ReturnSignal {
  constructor(public readonly value: JavaValue) {}
}

class BreakSignal {
  constructor(public readonly label?: string) {}
}

class ContinueSignal {
  constructor(public readonly label?: string) {}
}

class YieldSignal {
  constructor(public readonly value: JavaValue) {}
}

class JavaThrowSignal {
  constructor(
    public readonly exceptionVal: JavaValue,
    public readonly className: string,
    public readonly message: string,
    public readonly loc?: SourceLocation,
    public readonly stackTrace: string[] = [],
  ) {}
}

class EngineLimitError extends Error {
  constructor(
    message: string,
    public readonly loc?: SourceLocation,
  ) {
    super(message);
  }
}

class WaitingForInputSignal {
  constructor(
    public readonly scannerId: string,
    public readonly methodName: string,
    public readonly expectedType: string,
    public readonly loc?: SourceLocation,
  ) {}
}

interface ScannerRuntime {
  source: 'System.in' | 'String';
  buffer: string;
  pos: number;
  delimiter: RegExp;
  closed: boolean;
}

interface LambdaRecord {
  expr: Extract<JavaExpr, { kind: 'lambda' }> | Extract<JavaExpr, { kind: 'methodRef' }>;
  capturedScopes: ScopeSnapshot[];
  thisRef: string | null;
  className: string;
}

interface InternalFrame {
  id: string;
  methodName: string;
  className: string;
  signature: string;
  isStatic: boolean;
  isConstructor: boolean;
  depth: number;
  thisRef: string | null;
  callSite?: SourceLocation;
  scopes: ScopeSnapshot[];
  returnValue?: JavaValue;
}

type LValue =
  | { kind: 'var'; scope: ScopeSnapshot; variable: VariableSnapshot; frameId: string; scopeIdx: number }
  | { kind: 'static'; className: string; field: FieldSnapshot }
  | { kind: 'field'; heapObj: HeapObject; field: FieldSnapshot }
  | { kind: 'array'; heapObj: HeapObject; index: number };

const DEFAULT_MAX_STEPS = 2500;
const DEFAULT_MAX_DEPTH = 64;
const DEFAULT_MAX_ARRAY_SIZE = 1000;

function exprContainsCall(expr: JavaExpr | undefined): boolean {
  if (!expr) return false;
  switch (expr.kind) {
    case 'methodCall':
    case 'newObject':
    case 'switchExpr':
      return true;
    case 'member':
      return exprContainsCall(expr.object);
    case 'arrayAccess':
      return exprContainsCall(expr.array) || exprContainsCall(expr.index);
    case 'cast':
      return exprContainsCall(expr.expr);
    case 'unary':
      return exprContainsCall(expr.operand);
    case 'binary':
      return exprContainsCall(expr.left) || exprContainsCall(expr.right);
    case 'assign':
      return exprContainsCall(expr.target) || exprContainsCall(expr.value);
    case 'ternary':
      return exprContainsCall(expr.condition) || exprContainsCall(expr.consequent) || exprContainsCall(expr.alternate);
    case 'instanceof':
      return exprContainsCall(expr.expr);
    case 'newArray':
      return expr.dimExprs.some(exprContainsCall);
    default:
      return false;
  }
}

function initContainsCall(init: JavaVarInitializer | undefined): boolean {
  if (!init) return false;
  if (init.kind === 'expr') return exprContainsCall(init.expr);
  return init.elements.some(initContainsCall);
}

function cloneValue(v: JavaValue): JavaValue {
  return { ...v };
}

function cloneHeap(heap: Record<string, HeapObject>): Record<string, HeapObject> {
  const out: Record<string, HeapObject> = {};
  for (const [id, obj] of Object.entries(heap)) {
    out[id] = {
      ...obj,
      fields: obj.fields
        ? Object.fromEntries(
            Object.entries(obj.fields).map(([k, f]) => [k, { ...f, value: cloneValue(f.value) }]),
          )
        : undefined,
      fieldOrder: obj.fieldOrder ? [...obj.fieldOrder] : undefined,
      elements: obj.elements ? obj.elements.map(cloneValue) : undefined,
      entries: obj.entries
        ? obj.entries.map((e) => ({ key: cloneValue(e.key), value: cloneValue(e.value) }))
        : undefined,
      scannerState: obj.scannerState ? { ...obj.scannerState } : undefined,
    };
  }
  return out;
}

function cloneCallStack(stack: InternalFrame[]): StackFrameSnapshot[] {
  return stack.map((f) => ({
    id: f.id,
    methodName: f.methodName,
    className: f.className,
    signature: f.signature,
    isStatic: f.isStatic,
    isConstructor: f.isConstructor,
    depth: f.depth,
    thisRef: f.thisRef,
    callSite: f.callSite,
    returnValue: f.returnValue ? cloneValue(f.returnValue) : undefined,
    scopes: f.scopes.map((s) => ({
      ...s,
      variables: s.variables.map((v) => ({ ...v, value: cloneValue(v.value) })),
    })),
  }));
}

function cloneStatics(
  statics: Record<string, Record<string, FieldSnapshot>>,
): Record<string, Record<string, FieldSnapshot>> {
  const out: Record<string, Record<string, FieldSnapshot>> = {};
  for (const [cls, fields] of Object.entries(statics)) {
    const entries = Object.entries(fields);
    if (entries.length === 0) continue;
    out[cls] = Object.fromEntries(entries.map(([k, f]) => [k, { ...f, value: cloneValue(f.value) }]));
  }
  return out;
}

function serializedVal(v: JavaValue | undefined): string {
  if (!v) return 'undefined';
  if (v.kind === 'primitive') return `p:${v.type}:${String(v.value)}`;
  if (v.kind === 'ref') return `r:${v.heapId}`;
  return v.kind;
}

function serializedHeapObj(obj: HeapObject): string {
  return JSON.stringify(obj);
}

function computeEdges(
  callStack: StackFrameSnapshot[],
  statics: Record<string, Record<string, FieldSnapshot>>,
  heap: Record<string, HeapObject>,
): MemoryEdge[] {
  const edges: MemoryEdge[] = [];
  for (const frame of callStack) {
    if (frame.thisRef && heap[frame.thisRef]) {
      edges.push({
        fromKind: 'this',
        fromId: `${frame.id}:this`,
        fromLabel: `${frame.methodName}.this`,
        toHeapId: frame.thisRef,
      });
    }
    frame.scopes.forEach((scope, sIdx) => {
      for (const v of scope.variables) {
        if (v.value.kind === 'ref' && heap[v.value.heapId]) {
          edges.push({
            fromKind: 'var',
            fromId: `${frame.id}:${sIdx}:${v.name}`,
            fromLabel: v.name,
            toHeapId: v.value.heapId,
          });
        }
      }
    });
  }
  for (const [cls, fields] of Object.entries(statics)) {
    for (const [fName, field] of Object.entries(fields)) {
      if (field.value.kind === 'ref' && heap[field.value.heapId]) {
        edges.push({
          fromKind: 'static',
          fromId: `static:${cls}:${fName}`,
          fromLabel: `${cls}.${fName}`,
          toHeapId: field.value.heapId,
        });
      }
    }
  }
  for (const obj of Object.values(heap)) {
    if (obj.fields) {
      for (const [fName, field] of Object.entries(obj.fields)) {
        if (field.value.kind === 'ref' && heap[field.value.heapId]) {
          edges.push({
            fromKind: 'field',
            fromId: `${obj.id}.${fName}`,
            fromLabel: `${obj.id}.${fName}`,
            toHeapId: field.value.heapId,
          });
        }
      }
    }
    if (obj.elements) {
      obj.elements.forEach((el, idx) => {
        if (el.kind === 'ref' && heap[el.heapId]) {
          edges.push({
            fromKind: 'array',
            fromId: `${obj.id}[${idx}]`,
            fromLabel: `${obj.id}[${idx}]`,
            toHeapId: el.heapId,
          });
        }
      });
    }
    if (obj.entries) {
      obj.entries.forEach((entry, idx) => {
        if (entry.key.kind === 'ref' && heap[entry.key.heapId]) {
          edges.push({
            fromKind: 'mapKey',
            fromId: `${obj.id}.key[${idx}]`,
            fromLabel: `${obj.id}.k[${idx}]`,
            toHeapId: entry.key.heapId,
          });
        }
        if (entry.value.kind === 'ref' && heap[entry.value.heapId]) {
          edges.push({
            fromKind: 'mapVal',
            fromId: `${obj.id}.val[${idx}]`,
            fromLabel: `${obj.id}.v[${idx}]`,
            toHeapId: entry.value.heapId,
          });
        }
      });
    }
  }
  return edges;
}

class JavaVM implements VMHost {
  public heap: Record<string, HeapObject> = {};
  public heapOrder: string[] = [];
  private statics: Record<string, Record<string, FieldSnapshot>> = {};
  private initializedClasses = new Set<string>();
  private classes = new Map<string, JavaClassDecl>();
  private nestedLookup = new Map<string, string>(); // shortName -> qualified or unique class name
  private callStack: InternalFrame[] = [];
  private snapshots: ExecutionSnapshot[] = [];
  private outputEntries: OutputEntry[] = [];
  private stdout = '';
  private stringPool = new Map<string, string>();
  private comparators = new Map<string, JavaValue>();
  private lambdas = new Map<string, LambdaRecord>();
  private scanners = new Map<string, ScannerRuntime>();
  private readonly stdin: string;

  private nextHeapNum = 1;
  private nextFrameNum = 1;
  private nextScopeNum = 1;
  private nextOutputNum = 1;
  private maxStackDepth = 0;
  private methodsCalled = 0;
  private stepCount = 0;

  private readonly maxSteps: number;
  private readonly maxCallDepth: number;
  private readonly maxArraySize: number;

  constructor(
    program: JavaProgram,
    private readonly options: EngineOptions = {},
  ) {
    this.maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS;
    this.maxCallDepth = options.maxCallDepth ?? DEFAULT_MAX_DEPTH;
    this.maxArraySize = options.maxArraySize ?? DEFAULT_MAX_ARRAY_SIZE;
    this.stdin = (options.stdin ?? '').replace(/\r\n/g, '\n');

    for (const cls of program.classes) {
      this.registerClass(cls);
    }
  }

  private registerClass(cls: JavaClassDecl, prefix?: string): void {
    const key = prefix ? `${prefix}.${cls.name}` : cls.name;
    this.classes.set(key, cls);
    if (prefix) {
      this.nestedLookup.set(cls.name, key);
    }
    this.statics[key] = {};
    for (const nested of cls.nestedClasses) {
      this.registerClass(nested, key);
    }
  }

  private resolveClassDecl(name: string): { key: string; decl: JavaClassDecl } | undefined {
    if (this.classes.has(name)) return { key: name, decl: this.classes.get(name)! };
    const current = this.currentFrame();
    if (current) {
      const qualified = `${current.className}.${name}`;
      if (this.classes.has(qualified)) return { key: qualified, decl: this.classes.get(qualified)! };
    }
    const nestedKey = this.nestedLookup.get(name);
    if (nestedKey && this.classes.has(nestedKey)) {
      return { key: nestedKey, decl: this.classes.get(nestedKey)! };
    }
    return undefined;
  }

  private currentFrame(): InternalFrame | undefined {
    return this.callStack[this.callStack.length - 1];
  }

  public allocHeapObject(obj: Omit<HeapObject, 'id' | 'createdAtStep' | 'lastModifiedStep'>): string {
    const id = `#${this.nextHeapNum++}`;
    this.heap[id] = {
      ...obj,
      id,
      createdAtStep: this.stepCount,
      lastModifiedStep: this.stepCount,
    };
    this.heapOrder.push(id);
    return id;
  }

  public internString(str: string): string {
    const existing = this.stringPool.get(str);
    if (existing && this.heap[existing]) return existing;
    const id = this.allocHeapObject({
      kind: 'string',
      className: 'String',
      stringValue: str,
      isInternedString: true,
    });
    this.stringPool.set(str, id);
    return id;
  }

  public allocString(str: string): string {
    return this.allocHeapObject({
      kind: 'string',
      className: 'String',
      stringValue: str,
      isInternedString: false,
    });
  }

  public markHeapModified(heapId: string): void {
    const obj = this.heap[heapId];
    if (obj) obj.lastModifiedStep = this.stepCount;
  }

  public setComparator(heapId: string, cmp: JavaValue): void {
    this.comparators.set(heapId, cmp);
  }

  public getComparator(heapId: string): JavaValue | undefined {
    return this.comparators.get(heapId);
  }

  private syncScannerHeap(heapId: string): string {
    const rt = this.scanners.get(heapId);
    const obj = this.heap[heapId];
    if (!rt) return '';
    const rem = rt.buffer.slice(rt.pos);
    const preview = rem.length > 32 ? `${rem.slice(0, 32)}…` : rem;
    if (obj && obj.scannerState) {
      obj.scannerState = {
        source: rt.source,
        position: rt.pos,
        remainingPreview: preview,
        closed: rt.closed,
      };
      this.markHeapModified(heapId);
    }
    return preview;
  }

  public initScanner(heapId: string, source: 'System.in' | 'String', initialBuffer?: string): string {
    const buffer = source === 'System.in' ? this.stdin : (initialBuffer ?? '').replace(/\r\n/g, '\n');
    this.scanners.set(heapId, {
      source,
      buffer,
      pos: 0,
      delimiter: /\s+/,
      closed: false,
    });
    return this.syncScannerHeap(heapId);
  }

  public setScannerDelimiter(heapId: string, pattern: string): void {
    const rt = this.scanners.get(heapId);
    if (rt) {
      rt.delimiter = new RegExp(pattern);
    }
  }

  public closeScanner(heapId: string): void {
    const rt = this.scanners.get(heapId);
    if (rt) {
      rt.closed = true;
      this.syncScannerHeap(heapId);
    }
  }

  public readScanner(
    heapId: string,
    mode:
      | 'next'
      | 'nextLine'
      | 'nextInt'
      | 'nextLong'
      | 'nextDouble'
      | 'nextFloat'
      | 'nextShort'
      | 'nextByte'
      | 'nextBoolean'
      | 'hasNext'
      | 'hasNextLine'
      | 'hasNextInt'
      | 'hasNextLong'
      | 'hasNextDouble'
      | 'hasNextBoolean',
    loc?: SourceLocation,
  ): JavaValue {
    const rt = this.scanners.get(heapId);
    if (!rt) {
      this.throwRuntimeException('IllegalStateException', 'Scanner not initialized', loc);
    }
    if (rt.closed) {
      this.throwRuntimeException('IllegalStateException', 'Scanner closed', loc);
    }

    const buf = rt.buffer;
    const findNextToken = (): { token: string; start: number; end: number } | null => {
      const rest = buf.slice(rt.pos);
      const delimGlobal = new RegExp(rt.delimiter.source, rt.delimiter.flags.includes('g') ? rt.delimiter.flags : `${rt.delimiter.flags}g`);
      let startInRest = 0;
      while (startInRest < rest.length) {
        delimGlobal.lastIndex = startInRest;
        const m = delimGlobal.exec(rest);
        if (m && m.index === startInRest && m[0].length > 0) {
          startInRest += m[0].length;
        } else {
          break;
        }
      }
      if (startInRest >= rest.length) return null;
      delimGlobal.lastIndex = startInRest;
      const nextDelim = delimGlobal.exec(rest);
      const endInRest = nextDelim ? nextDelim.index : rest.length;
      const token = rest.slice(startInRest, endInRest);
      if (!token) return null;
      return { token, start: rt.pos + startInRest, end: rt.pos + endInRest };
    };

    const expectedTypeForMode = (): string => {
      switch (mode) {
        case 'nextInt':
        case 'hasNextInt':
          return 'int';
        case 'nextLong':
        case 'hasNextLong':
          return 'long';
        case 'nextDouble':
        case 'hasNextDouble':
          return 'double';
        case 'nextFloat':
          return 'float';
        case 'nextShort':
          return 'short';
        case 'nextByte':
          return 'byte';
        case 'nextBoolean':
        case 'hasNextBoolean':
          return 'boolean';
        default:
          return 'String';
      }
    };

    // hasNext* methods
    if (mode.startsWith('hasNext')) {
      if (rt.source === 'System.in' && buf.length === 0) {
        throw new WaitingForInputSignal(heapId, mode, expectedTypeForMode(), loc);
      }
      if (mode === 'hasNextLine') {
        return primBoolean(rt.pos < buf.length);
      }
      const tok = findNextToken();
      if (!tok) return primBoolean(false);
      switch (mode) {
        case 'hasNext':
          return primBoolean(true);
        case 'hasNextInt':
        case 'hasNextLong':
          return primBoolean(/^[+-]?\d+$/.test(tok.token));
        case 'hasNextDouble':
          return primBoolean(/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(tok.token));
        case 'hasNextBoolean':
          return primBoolean(/^(true|false)$/i.test(tok.token));
        default:
          return primBoolean(true);
      }
    }

    // nextLine()
    if (mode === 'nextLine') {
      if (rt.pos >= buf.length) {
        if (rt.source === 'System.in') {
          throw new WaitingForInputSignal(heapId, 'nextLine', 'String', loc);
        }
        this.throwRuntimeException('NoSuchElementException', 'No line found', loc);
      }
      const nlIdx = buf.indexOf('\n', rt.pos);
      const line = nlIdx >= 0 ? buf.slice(rt.pos, nlIdx) : buf.slice(rt.pos);
      rt.pos = nlIdx >= 0 ? nlIdx + 1 : buf.length;
      this.syncScannerHeap(heapId);
      const val = refVal(this.allocString(line), 'String');
      this.emitStep('input', `sc.nextLine() -> "${line}"`, `Read line "${line}" from ${rt.source}`, loc);
      return val;
    }

    // Token-based next*()
    const tok = findNextToken();
    if (!tok) {
      if (rt.source === 'System.in') {
        throw new WaitingForInputSignal(heapId, mode, expectedTypeForMode(), loc);
      }
      this.throwRuntimeException('NoSuchElementException', `No token available for ${mode}()`, loc);
    }

    const raw = tok.token;
    let result: JavaValue;
    switch (mode) {
      case 'next':
        result = refVal(this.allocString(raw), 'String');
        break;
      case 'nextInt':
      case 'nextShort':
      case 'nextByte': {
        if (!/^[+-]?\d+$/.test(raw)) {
          this.throwRuntimeException('InputMismatchException', `For input string: "${raw}"`, loc);
        }
        const n = parseInt(raw, 10);
        result = mode === 'nextShort' ? primShort(n) : mode === 'nextByte' ? primByte(n) : primInt(n);
        break;
      }
      case 'nextLong': {
        if (!/^[+-]?\d+$/.test(raw)) {
          this.throwRuntimeException('InputMismatchException', `For input string: "${raw}"`, loc);
        }
        result = primLong(parseInt(raw, 10));
        break;
      }
      case 'nextDouble':
      case 'nextFloat': {
        if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(raw)) {
          this.throwRuntimeException('InputMismatchException', `For input string: "${raw}"`, loc);
        }
        const n = parseFloat(raw);
        result = mode === 'nextFloat' ? primFloat(n) : primDouble(n);
        break;
      }
      case 'nextBoolean': {
        if (!/^(true|false)$/i.test(raw)) {
          this.throwRuntimeException('InputMismatchException', `For input string: "${raw}"`, loc);
        }
        result = primBoolean(raw.toLowerCase() === 'true');
        break;
      }
      default:
        result = refVal(this.allocString(raw), 'String');
        break;
    }

    rt.pos = tok.end;
    this.syncScannerHeap(heapId);
    this.emitStep(
      'input',
      `sc.${mode}() -> ${formatJavaValue(result, this.heap)}`,
      `Read ${expectedTypeForMode()} (${raw}) from ${rt.source}`,
      loc,
    );
    return result;
  }

  public writeOutput(text: string, newline: boolean, stream: 'out' | 'err', loc?: SourceLocation): void {
    const full = newline ? `${text}\n` : text;
    this.stdout += full;
    const entry: OutputEntry = {
      id: `out-${this.nextOutputNum++}`,
      text: full,
      stream,
      stepIndex: this.stepCount,
      line: loc?.startLine ?? 1,
    };
    this.outputEntries.push(entry);
    const preview = text.length > 48 ? `${text.slice(0, 48)}…` : text;
    this.emitStep('output', `System.${stream}.${newline ? 'println' : 'print'}`, preview || '(empty line)', loc);
  }

  public throwRuntimeException(type: string, message: string, loc?: SourceLocation): never {
    const msgVal = message ? refVal(this.internString(message), 'String') : nullVal();
    const id = this.allocHeapObject({
      kind: 'object',
      className: type,
      fields: {
        message: { name: 'message', declaredType: 'String', value: msgVal },
      },
      fieldOrder: ['message'],
    });
    throw new JavaThrowSignal(refVal(id, type), type, message, loc, this.buildStackTrace(loc));
  }

  public emitStep(kind: StepEventKind, title: string, detail: string, loc?: SourceLocation): void {
    if (this.stepCount >= this.maxSteps) {
      throw new EngineLimitError(
        `Execution stopped after reaching the maximum limit of ${this.maxSteps} steps (possible infinite loop).`,
        loc,
      );
    }

    const prev = this.snapshots[this.snapshots.length - 1];
    const clonedStack = cloneCallStack(this.callStack);
    const clonedHeap = cloneHeap(this.heap);
    const clonedStatics = cloneStatics(this.statics);

    const changedHeapIds: string[] = [];
    for (const id of this.heapOrder) {
      const curObj = clonedHeap[id];
      const prevObj = prev?.heap[id];
      if (!prevObj || serializedHeapObj(curObj) !== serializedHeapObj(prevObj)) {
        changedHeapIds.push(id);
      }
    }

    const changedVarKeys: string[] = [];
    const prevVars = new Map<string, string>();
    if (prev) {
      for (const f of prev.callStack) {
        f.scopes.forEach((s, sIdx) => {
          for (const v of s.variables) {
            prevVars.set(`${f.id}:${sIdx}:${v.name}`, serializedVal(v.value));
          }
        });
      }
    }
    for (const f of clonedStack) {
      f.scopes.forEach((s, sIdx) => {
        for (const v of s.variables) {
          const key = `${f.id}:${sIdx}:${v.name}`;
          if (prevVars.get(key) !== serializedVal(v.value)) {
            changedVarKeys.push(key);
          }
        }
      });
    }

    const changedStaticKeys: string[] = [];
    for (const [cls, fields] of Object.entries(clonedStatics)) {
      for (const [fName, field] of Object.entries(fields)) {
        const key = `${cls}:${fName}`;
        const prevVal = prev?.statics[cls]?.[fName]?.value;
        if (!prevVal || serializedVal(prevVal) !== serializedVal(field.value)) {
          changedStaticKeys.push(key);
        }
      }
    }

    const snap: ExecutionSnapshot = {
      stepIndex: this.stepCount,
      event: { kind, title, detail, loc },
      activeLine: loc?.startLine ?? prev?.activeLine ?? null,
      activeRange: loc ?? null,
      callStack: clonedStack,
      heap: clonedHeap,
      heapOrder: [...this.heapOrder],
      statics: clonedStatics,
      stdout: this.stdout,
      outputEntries: this.outputEntries.map((e) => ({ ...e })),
      changedHeapIds,
      changedVars: undefined as any, // type-safe below
      changedVarKeys,
      changedStaticKeys,
      edges: computeEdges(clonedStack, clonedStatics, clonedHeap),
    } as ExecutionSnapshot;
    delete (snap as any).changedVars;

    this.snapshots.push(snap);
    this.stepCount++;
  }

  public run(): ExecutionTrace {
    const startMs = performance.now();
    const classNames = [...this.classes.keys()];

    // Find entrypoint class + main method
    const entry = this.findEntryPoint();
    if (!entry) {
      return {
        code: '',
        status: 'compile-error',
        snapshots: [],
        classes: classNames,
        stats: {
          totalSteps: 0,
          maxStackDepth: 0,
          objectsAllocated: 0,
          methodsCalled: 0,
          executionTimeMs: performance.now() - startMs,
        },
        error: {
          type: 'EntryPointError',
          message: 'No main(String[] args) or main() method found in any class.',
          line: 1,
          column: 1,
        },
      };
    }

    const { classKey, method } = entry;
    let status: ExecutionTrace['status'] = 'completed';
    let errorInfo: EngineErrorInfo | undefined;
    let pendingInput: PendingInputRequest | undefined;

    try {
      this.ensureClassInitialized(classKey);

      const argsList = (this.options.args ?? []).map((a) => refVal(this.internString(a), 'String'));
      const argsArrId = this.allocHeapObject({
        kind: 'array',
        className: 'String[]',
        elementType: 'String',
        elements: argsList,
      });

      const params = method.parameters;
      const paramVars: VariableSnapshot[] = params.map((p, idx) => ({
        name: p.name,
        declaredType: formatTypeRef(p.type),
        value: idx === 0 && params.length > 0 ? refVal(argsArrId, 'String[]') : defaultValueForType(p.type),
        isFinal: p.isFinal,
        isParam: true,
        scopeDepth: 0,
      }));

      const sig = `${method.name}(${params.map((p) => `${formatTypeRef(p.type)} ${p.name}`).join(', ')})`;
      const frame: InternalFrame = {
        id: `frame-${this.nextFrameNum++}`,
        methodName: method.name,
        className: classKey,
        signature: sig,
        isStatic: true,
        isConstructor: false,
        depth: 1,
        thisRef: null,
        scopes: [
          {
            id: `scope-${this.nextScopeNum++}`,
            kind: 'method',
            label: `${classKey}.${method.name}`,
            variables: paramVars,
          },
        ],
      };

      this.callStack.push(frame);
      this.maxStackDepth = Math.max(this.maxStackDepth, this.callStack.length);
      this.methodsCalled++;
      this.emitStep('program-start', `Start ${classKey}.main`, `Entering ${classKey}.${sig}`, method.loc);

      if (method.body) {
        try {
          this.execBlock(method.body, false);
        } catch (sigErr) {
          if (sigErr instanceof ReturnSignal) {
            frame.returnValue = sigErr.value;
          } else {
            throw sigErr;
          }
        }
      }

      this.emitStep('program-end', 'Execution Complete', `${classKey}.main finished cleanly`, method.loc);
      this.callStack.pop();
    } catch (err) {
      if (err instanceof WaitingForInputSignal) {
        status = 'waiting-input';
        const stepIdx = this.snapshots.length;
        const linesOut = this.stdout.split('\n');
        const promptPreview = linesOut[linesOut.length - 1] || linesOut[linesOut.length - 2] || '';
        if (this.stepCount < this.maxSteps) {
          this.emitStep(
            'input',
            `Waiting for ${err.methodName}()`,
            `Enter ${err.expectedType} input to continue past line ${err.loc?.startLine ?? '?'}`,
            err.loc,
          );
        }
        pendingInput = {
          scannerId: err.scannerId,
          methodName: err.methodName,
          expectedType: err.expectedType,
          line: err.loc?.startLine ?? 1,
          promptPreview,
          stepIndex: Math.min(stepIdx, Math.max(0, this.snapshots.length - 1)),
        };
      } else if (err instanceof EngineLimitError) {
        status = 'step-limit';
        errorInfo = {
          type: 'StepLimitExceeded',
          message: err.message,
          line: err.loc?.startLine,
          column: err.loc?.startColumn,
          stackTrace: this.buildStackTrace(),
        };
      } else if (err instanceof JavaThrowSignal) {
        status = 'runtime-error';
        errorInfo = {
          type: err.className,
          message: err.message ? `${err.className}: ${err.message}` : err.className,
          line: err.loc?.startLine,
          column: err.loc?.startColumn,
          stackTrace: err.stackTrace.length > 0 ? err.stackTrace : this.buildStackTrace(err.loc),
        };
        if (this.stepCount < this.maxSteps) {
          this.emitStep('error', `Uncaught ${err.className}`, errorInfo.message, err.loc);
        }
      } else {
        status = 'runtime-error';
        const msg = err instanceof Error ? err.message : String(err);
        const lastSnap = this.snapshots[this.snapshots.length - 1];
        const fallbackLoc: SourceLocation | undefined =
          lastSnap?.activeRange ??
          (lastSnap?.activeLine
            ? {
                startLine: lastSnap.activeLine,
                startColumn: 1,
                endLine: lastSnap.activeLine,
                endColumn: 1,
                startOffset: 0,
                endOffset: 0,
              }
            : undefined);
        const errLoc = (err as { loc?: SourceLocation })?.loc ?? fallbackLoc;
        errorInfo = {
          type: 'RuntimeError',
          message: msg,
          line: errLoc?.startLine ?? 1,
          column: errLoc?.startColumn,
          stackTrace: this.buildStackTrace(errLoc),
        };
        if (this.stepCount < this.maxSteps) {
          this.emitStep('error', 'Runtime Error', msg, errLoc);
        }
      }
    }

    return {
      code: '',
      status,
      snapshots: this.snapshots,
      classes: classNames,
      entryPoint: `${classKey}.${method.name}`,
      error: errorInfo,
      pendingInput,
      stats: {
        totalSteps: this.snapshots.length,
        maxStackDepth: this.maxStackDepth,
        objectsAllocated: this.heapOrder.length,
        methodsCalled: this.methodsCalled,
        executionTimeMs: Math.round((performance.now() - startMs) * 100) / 100,
      },
    };
  }

  private buildStackTrace(topLoc?: SourceLocation): string[] {
    const reversed = [...this.callStack].reverse();
    return reversed.map((f, idx) => {
      const line = idx === 0 ? (topLoc?.startLine ?? f.callSite?.startLine ?? '?') : (reversed[idx - 1]?.callSite?.startLine ?? f.callSite?.startLine ?? '?');
      return `at ${f.className}.${f.methodName}(line ${line})`;
    });
  }

  private findEntryPoint(): { classKey: string; method: JavaMethodDecl } | undefined {
    const preferred = this.options.entryClass;
    const candidates = [...this.classes.entries()];
    if (preferred) {
      candidates.sort(([a], [b]) => (a === preferred ? -1 : b === preferred ? 1 : 0));
    } else {
      candidates.sort(([a], [b]) => (a === 'Main' ? -1 : b === 'Main' ? 1 : 0));
    }
    for (const [key, cls] of candidates) {
      const m = cls.methods.find((mt) => mt.name === 'main' && mt.body);
      if (m) return { classKey: key, method: m };
    }
    return undefined;
  }

  private ensureClassInitialized(classKey: string): void {
    if (this.initializedClasses.has(classKey)) return;
    const resolved = this.resolveClassDecl(classKey);
    if (!resolved) return;
    const { key, decl } = resolved;
    this.initializedClasses.add(key);

    if (decl.superClass && this.classes.has(decl.superClass)) {
      this.ensureClassInitialized(decl.superClass);
    }

    const staticTable = this.statics[key] ?? (this.statics[key] = {});

    // Enum constants
    if (decl.kind === 'enum') {
      for (const ec of decl.enumConstants) {
        const enumId = this.allocHeapObject({
          kind: 'enum',
          className: key,
          enumConstant: ec.name,
          fields: {},
          fieldOrder: [],
        });
        staticTable[ec.name] = {
          name: ec.name,
          declaredType: key,
          value: refVal(enumId, key),
          isFinal: true,
          isStatic: true,
        };
      }
    }

    for (const field of decl.fields) {
      if (!field.isStatic) continue;
      let val = defaultValueForType(field.type);
      if (field.initializer) {
        val = this.evalVarInitializer(field.initializer, field.type);
      }
      staticTable[field.name] = {
        name: field.name,
        declaredType: formatTypeRef(field.type),
        value: val,
        isFinal: field.isFinal,
        isStatic: true,
      };
    }

    if (decl.staticInitializers.length > 0) {
      const initFrame: InternalFrame = {
        id: `frame-${this.nextFrameNum++}`,
        methodName: '<clinit>',
        className: key,
        signature: `${key}.<clinit>()`,
        isStatic: true,
        isConstructor: false,
        depth: this.callStack.length + 1,
        thisRef: null,
        scopes: [{ id: `scope-${this.nextScopeNum++}`, kind: 'method', label: `${key}.<clinit>`, variables: [] }],
      };
      this.callStack.push(initFrame);
      try {
        for (const blk of decl.staticInitializers) {
          this.execBlock(blk, false);
        }
      } finally {
        this.callStack.pop();
      }
    }
  }

  private execBlock(block: JavaBlockStmt, pushScope = true): void {
    const frame = this.currentFrame();
    if (pushScope && frame) {
      frame.scopes.push({
        id: `scope-${this.nextScopeNum++}`,
        kind: 'block',
        label: 'block',
        variables: [],
      });
    }
    try {
      for (const stmt of block.statements) {
        this.execStmt(stmt);
      }
    } finally {
      if (pushScope && frame) {
        frame.scopes.pop();
      }
    }
  }

  private execStmt(stmt: JavaStmt): void {
    switch (stmt.kind) {
      case 'empty':
        return;
      case 'block':
        this.execBlock(stmt, true);
        return;
      case 'varDecl':
        this.execVarDecl(stmt);
        return;
      case 'exprStmt': {
        if (exprContainsCall(stmt.expr)) {
          this.emitStep('step', 'Evaluate expression', `Line ${stmt.loc?.startLine ?? '?'}`, stmt.loc);
        }
        const prevStep = this.stepCount;
        this.evalExpr(stmt.expr);
        // Ensure a visible step even for standalone expressions like `a + b;`
        if (this.stepCount === prevStep && stmt.expr.kind !== 'assign' && stmt.expr.kind !== 'unary') {
          this.emitStep('step', 'Execute statement', `Line ${stmt.loc?.startLine ?? '?'}`, stmt.loc);
        }
        return;
      }
      case 'if': {
        const cond = toBoolean(unboxIfNeeded(this.evalExpr(stmt.condition), this.heap));
        this.emitStep(
          'branch',
          `if -> ${cond}`,
          `Condition evaluated to ${cond}`,
          stmt.condition.loc ?? stmt.loc,
        );
        if (cond) {
          this.execStmt(stmt.thenBranch);
        } else if (stmt.elseBranch) {
          this.execStmt(stmt.elseBranch);
        }
        return;
      }
      case 'while':
        this.execWhile(stmt);
        return;
      case 'doWhile':
        this.execDoWhile(stmt);
        return;
      case 'for':
        this.execFor(stmt);
        return;
      case 'enhancedFor':
        this.execEnhancedFor(stmt);
        return;
      case 'switch':
        this.execSwitch(stmt);
        return;
      case 'return': {
        const val = stmt.value ? this.evalExpr(stmt.value) : voidVal();
        const frame = this.currentFrame();
        if (frame) frame.returnValue = val;
        const valStr = stmt.value ? formatJavaValue(val, this.heap) : 'void';
        this.emitStep('return', `Return ${valStr}`, `${frame?.methodName ?? 'method'} returns ${valStr}`, stmt.loc);
        throw new ReturnSignal(val);
      }
      case 'break':
        this.emitStep('branch', 'break', stmt.label ? `break ${stmt.label}` : 'Break out of loop/switch', stmt.loc);
        throw new BreakSignal(stmt.label);
      case 'continue':
        this.emitStep('branch', 'continue', stmt.label ? `continue ${stmt.label}` : 'Continue next iteration', stmt.loc);
        throw new ContinueSignal(stmt.label);
      case 'yield': {
        const val = this.evalExpr(stmt.value);
        throw new YieldSignal(val);
      }
      case 'throw': {
        const val = this.evalExpr(stmt.expr);
        if (val.kind !== 'ref') {
          this.throwRuntimeException('NullPointerException', 'Cannot throw null', stmt.loc);
        }
        const obj = this.heap[val.heapId];
        const msgVal = obj?.fields?.message?.value;
        const msg = msgVal && msgVal.kind !== 'null' ? valueToJavaString(msgVal, this.heap) : '';
        this.emitStep('throw', `throw ${obj?.className ?? 'Exception'}`, msg || 'Exception thrown', stmt.loc);
        throw new JavaThrowSignal(val, obj?.className ?? 'Exception', msg, stmt.loc, this.buildStackTrace(stmt.loc));
      }
      case 'try':
        this.execTry(stmt);
        return;
      case 'labeled': {
        try {
          this.execStmt(stmt.statement);
        } catch (sig) {
          if (sig instanceof BreakSignal && sig.label === stmt.label) return;
          throw sig;
        }
        return;
      }
      case 'assert': {
        const ok = toBoolean(unboxIfNeeded(this.evalExpr(stmt.condition), this.heap));
        if (!ok) {
          const msg = stmt.message ? valueToJavaString(this.evalExpr(stmt.message), this.heap) : 'Assertion failed';
          this.throwRuntimeException('AssertionError', msg, stmt.loc);
        }
        return;
      }
    }
  }

  private execVarDecl(stmt: JavaVarDeclStmt): void {
    const frame = this.currentFrame();
    if (!frame) return;
    const scope = frame.scopes[frame.scopes.length - 1];

    for (const decl of stmt.declarators) {
      const effectiveType: JavaTypeRef = {
        ...stmt.type,
        dimensions: stmt.type.dimensions + decl.extraDims,
        isPrimitive: stmt.type.isPrimitive && decl.extraDims === 0,
      };
      if (initContainsCall(decl.initializer)) {
        this.emitStep('step', `Evaluate ${decl.name}`, `Preparing initializer for ${decl.name}`, decl.loc ?? stmt.loc);
      }

      let val: JavaValue;
      if (decl.initializer) {
        val = this.evalVarInitializer(decl.initializer, effectiveType);
        val = this.coerceAssignmentType(val, effectiveType);
      } else {
        val = { kind: 'uninitialized', declaredType: formatTypeRef(effectiveType) };
      }

      let declaredTypeStr = formatTypeRef(effectiveType);
      if (effectiveType.isVar) {
        if (val.kind === 'primitive') declaredTypeStr = val.type;
        else if (val.kind === 'ref') declaredTypeStr = this.heap[val.heapId]?.className ?? 'var';
      }

      const existingIdx = scope.variables.findIndex((v) => v.name === decl.name);
      const varSnap: VariableSnapshot = {
        name: decl.name,
        declaredType: declaredTypeStr,
        value: val,
        isFinal: stmt.isFinal,
        scopeDepth: frame.scopes.length - 1,
      };
      if (existingIdx >= 0) scope.variables[existingIdx] = varSnap;
      else scope.variables.push(varSnap);

      const formatted = formatJavaValue(val, this.heap);
      this.emitStep(
        'var-declare',
        `${declaredTypeStr} ${decl.name} = ${formatted}`,
        `Declared ${decl.name} = ${formatted}`,
        decl.loc ?? stmt.loc,
      );
    }
  }

  private execWhile(stmt: Extract<JavaStmt, { kind: 'while' }>, label?: string): void {
    while (true) {
      const cond = toBoolean(unboxIfNeeded(this.evalExpr(stmt.condition), this.heap));
      this.emitStep('loop', `while -> ${cond}`, `Loop condition evaluated to ${cond}`, stmt.condition.loc ?? stmt.loc);
      if (!cond) break;
      try {
        this.execStmt(stmt.body);
      } catch (sig) {
        if (sig instanceof BreakSignal && (!sig.label || sig.label === label)) break;
        if (sig instanceof ContinueSignal && (!sig.label || sig.label === label)) continue;
        throw sig;
      }
    }
  }

  private execDoWhile(stmt: Extract<JavaStmt, { kind: 'doWhile' }>, label?: string): void {
    while (true) {
      try {
        this.execStmt(stmt.body);
      } catch (sig) {
        if (sig instanceof BreakSignal && (!sig.label || sig.label === label)) break;
        if (sig instanceof ContinueSignal && (!sig.label || sig.label === label)) {
          // fall through to condition check
        } else {
          throw sig;
        }
      }
      const cond = toBoolean(unboxIfNeeded(this.evalExpr(stmt.condition), this.heap));
      this.emitStep('loop', `do-while -> ${cond}`, `Loop condition evaluated to ${cond}`, stmt.condition.loc ?? stmt.loc);
      if (!cond) break;
    }
  }

  private execFor(stmt: Extract<JavaStmt, { kind: 'for' }>, label?: string): void {
    const frame = this.currentFrame()!;
    frame.scopes.push({
      id: `scope-${this.nextScopeNum++}`,
      kind: 'loop',
      label: 'for',
      variables: [],
    });
    try {
      if (stmt.initVar) {
        this.execVarDecl(stmt.initVar);
      } else if (stmt.initExprs) {
        for (const e of stmt.initExprs) this.evalExpr(e);
      }

      while (true) {
        if (stmt.condition) {
          const cond = toBoolean(unboxIfNeeded(this.evalExpr(stmt.condition), this.heap));
          this.emitStep('loop', `for -> ${cond}`, `Loop condition evaluated to ${cond}`, stmt.condition.loc ?? stmt.loc);
          if (!cond) break;
        }
        try {
          this.execStmt(stmt.body);
        } catch (sig) {
          if (sig instanceof BreakSignal && (!sig.label || sig.label === label)) break;
          if (sig instanceof ContinueSignal && (!sig.label || sig.label === label)) {
            // proceed to updates
          } else {
            throw sig;
          }
        }
        for (const upd of stmt.updates) {
          this.evalExpr(upd);
        }
      }
    } finally {
      frame.scopes.pop();
    }
  }

  private execEnhancedFor(stmt: Extract<JavaStmt, { kind: 'enhancedFor' }>, label?: string): void {
    const iterVal = this.evalExpr(stmt.iterable);
    if (iterVal.kind !== 'ref') {
      this.throwRuntimeException('NullPointerException', 'Iterable in enhanced for-loop is null', stmt.iterable.loc);
    }
    const obj = this.heap[iterVal.heapId];
    const items = obj?.elements ? [...obj.elements] : [];
    const frame = this.currentFrame()!;
    frame.scopes.push({
      id: `scope-${this.nextScopeNum++}`,
      kind: 'loop',
      label: 'for-each',
      variables: [],
    });
    try {
      const scope = frame.scopes[frame.scopes.length - 1];
      for (const item of items) {
        const declaredType = stmt.varType.isVar
          ? item.kind === 'primitive'
            ? item.type
            : item.kind === 'ref'
              ? (this.heap[item.heapId]?.className ?? 'var')
              : 'var'
          : formatTypeRef(stmt.varType);
        const coerced = this.coerceAssignmentType(item, stmt.varType);
        scope.variables = [
          {
            name: stmt.varName,
            declaredType,
            value: coerced,
            scopeDepth: frame.scopes.length - 1,
          },
        ];
        this.emitStep(
          'loop',
          `for (${stmt.varName} = ${formatJavaValue(coerced, this.heap)})`,
          `Next element: ${stmt.varName} = ${formatJavaValue(coerced, this.heap)}`,
          stmt.loc,
        );
        try {
          this.execStmt(stmt.body);
        } catch (sig) {
          if (sig instanceof BreakSignal && (!sig.label || sig.label === label)) break;
          if (sig instanceof ContinueSignal && (!sig.label || sig.label === label)) continue;
          throw sig;
        }
      }
    } finally {
      frame.scopes.pop();
    }
  }

  private execSwitch(stmt: Extract<JavaStmt, { kind: 'switch' }> | Extract<JavaExpr, { kind: 'switchExpr' }>): JavaValue {
    const sel = this.evalExpr(stmt.selector);
    let matchedIdx = -1;
    let defaultIdx = -1;

    const selEnumObj = sel.kind === 'ref' && this.heap[sel.heapId]?.kind === 'enum' ? this.heap[sel.heapId] : undefined;

    for (let i = 0; i < stmt.cases.length; i++) {
      const c = stmt.cases[i];
      if (c.isDefault) defaultIdx = i;
      for (const lbl of c.labels) {
        let lv: JavaValue | undefined;
        if (selEnumObj && lbl.kind === 'ident') {
          lv = this.findStaticField(selEnumObj.className, lbl.name)?.field.value;
        }
        if (!lv) {
          lv = this.evalExpr(lbl);
        }
        if (javaValuesEqual(sel, lv, this.heap)) {
          matchedIdx = i;
          break;
        }
      }
      if (matchedIdx >= 0) break;
    }

    const startIdx = matchedIdx >= 0 ? matchedIdx : defaultIdx;
    if (startIdx < 0) return voidVal();

    const matchedCase = stmt.cases[startIdx];
    this.emitStep(
      'branch',
      `switch(${formatJavaValue(sel, this.heap)})`,
      matchedCase.isDefault ? 'Matched default case' : `Matched case #${startIdx + 1}`,
      matchedCase.loc ?? stmt.loc,
    );

    try {
      if (matchedCase.isArrow) {
        for (const s of matchedCase.statements) {
          this.execStmt(s);
        }
      } else {
        for (let i = startIdx; i < stmt.cases.length; i++) {
          for (const s of stmt.cases[i].statements) {
            this.execStmt(s);
          }
        }
      }
    } catch (sig) {
      if (sig instanceof BreakSignal && !sig.label) {
        return voidVal();
      }
      if (sig instanceof YieldSignal) {
        return sig.value;
      }
      throw sig;
    }
    return voidVal();
  }

  private execTry(stmt: Extract<JavaStmt, { kind: 'try' }>): void {
    const frame = this.currentFrame()!;
    let pendingThrow: unknown = null;
    let hasPending = false;

    try {
      if (stmt.resources.length > 0) {
        frame.scopes.push({
          id: `scope-${this.nextScopeNum++}`,
          kind: 'block',
          label: 'try-resources',
          variables: [],
        });
        for (const res of stmt.resources) this.execVarDecl(res);
      }
      this.execBlock(stmt.tryBlock, true);
    } catch (err) {
      if (err instanceof JavaThrowSignal) {
        let caught = false;
        for (const clause of stmt.catches) {
          if (this.matchesCatchTypes(err.className, clause.types)) {
            caught = true;
            frame.scopes.push({
              id: `scope-${this.nextScopeNum++}`,
              kind: 'catch',
              label: `catch (${clause.types.join(' | ')})`,
              variables: [
                {
                  name: clause.varName,
                  declaredType: err.className,
                  value: err.exceptionVal,
                  scopeDepth: frame.scopes.length,
                },
              ],
            });
            this.emitStep(
              'catch',
              `catch (${err.className} ${clause.varName})`,
              err.message ? `Caught: ${err.message}` : `Caught ${err.className}`,
              clause.loc,
            );
            try {
              this.execBlock(clause.body, false);
            } catch (catchErr) {
              pendingThrow = catchErr;
              hasPending = true;
            } finally {
              frame.scopes.pop();
            }
            break;
          }
        }
        if (!caught) {
          pendingThrow = err;
          hasPending = true;
        }
      } else {
        pendingThrow = err;
        hasPending = true;
      }
    } finally {
      if (stmt.resources.length > 0) {
        frame.scopes.pop();
      }
      if (stmt.finallyBlock) {
        this.emitStep('step', 'finally', 'Executing finally block', stmt.finallyBlock.loc);
        try {
          this.execBlock(stmt.finallyBlock, true);
        } catch (finallyErr) {
          pendingThrow = finallyErr;
          hasPending = true;
        }
      }
    }

    if (hasPending) throw pendingThrow;
  }

  private matchesCatchTypes(actual: string, catchTypes: string[]): boolean {
    for (const ct of catchTypes) {
      if (ct === actual || ct === 'Exception' || ct === 'Throwable') return true;
      if (isBuiltinExceptionSubtype(actual, ct)) return true;
      if (this.isUserSubtype(actual, ct)) return true;
    }
    return false;
  }

  private isUserSubtype(actual: string, target: string): boolean {
    let cur: string | undefined = actual;
    while (cur) {
      if (cur === target) return true;
      const cls: JavaClassDecl | undefined = this.resolveClassDecl(cur)?.decl;
      if (!cls) break;
      if (cls.interfaces.includes(target)) return true;
      cur = cls.superClass;
    }
    return false;
  }

  private evalVarInitializer(init: JavaVarInitializer, targetType: JavaTypeRef): JavaValue {
    if (init.kind === 'expr') {
      return this.evalExpr(init.expr);
    }
    // Array initializer `{1, 2, 3}`
    const elemType: JavaTypeRef = {
      ...targetType,
      dimensions: Math.max(0, targetType.dimensions - 1),
      isPrimitive: targetType.dimensions - 1 === 0 && ['int', 'long', 'double', 'float', 'short', 'byte', 'char', 'boolean'].includes(targetType.name),
    };
    const elements = init.elements.map((el) => this.evalVarInitializer(el, elemType));
    const arrClass = `${targetType.name}${'[]'.repeat(Math.max(1, targetType.dimensions))}`;
    const id = this.allocHeapObject({
      kind: 'array',
      className: arrClass,
      elementType: formatTypeRef(elemType),
      elements,
    });
    this.emitStep('alloc', `new ${arrClass}`, `Allocated ${arrClass} ${id} (length ${elements.length})`, init.loc);
    return refVal(id, arrClass);
  }

  private evalExpr(expr: JavaExpr): JavaValue {
    switch (expr.kind) {
      case 'literal':
        switch (expr.literalType) {
          case 'int':
            return primInt(Number(expr.value));
          case 'long':
            return primLong(Number(expr.value));
          case 'float':
            return primFloat(Number(expr.value));
          case 'double':
            return primDouble(Number(expr.value));
          case 'boolean':
            return primBoolean(Boolean(expr.value));
          case 'char':
            return primChar(String(expr.value));
          case 'string':
            return refVal(this.internString(String(expr.value)), 'String');
          case 'null':
            return nullVal();
        }
        break;
      case 'this': {
        const frame = this.currentFrame();
        if (!frame?.thisRef) {
          this.throwRuntimeException('IllegalStateException', `'this' referenced in static context`, expr.loc);
        }
        return refVal(frame.thisRef, frame.className);
      }
      case 'super': {
        const frame = this.currentFrame();
        if (!frame?.thisRef) {
          this.throwRuntimeException('IllegalStateException', `'super' referenced in static context`, expr.loc);
        }
        return refVal(frame.thisRef, frame.className);
      }
      case 'ident':
        return this.readIdent(expr.name, expr.loc);
      case 'member':
        return this.evalMemberRead(expr);
      case 'arrayAccess': {
        const arrVal = this.evalExpr(expr.array);
        const idxVal = unboxIfNeeded(this.evalExpr(expr.index), this.heap);
        const arrObj = this.requireArray(arrVal, expr.loc);
        const idx = Math.trunc(toNumeric(idxVal));
        const els = arrObj.elements ?? [];
        if (idx < 0 || idx >= els.length) {
          this.throwRuntimeException('ArrayIndexOutOfBoundsException', `Index ${idx} out of bounds for length ${els.length}`, expr.loc);
        }
        return els[idx];
      }
      case 'assign':
        return this.evalAssign(expr);
      case 'unary':
        return this.evalUnary(expr);
      case 'binary':
        return this.evalBinary(expr);
      case 'ternary': {
        const cond = toBoolean(unboxIfNeeded(this.evalExpr(expr.condition), this.heap));
        return cond ? this.evalExpr(expr.consequent) : this.evalExpr(expr.alternate);
      }
      case 'cast':
        return this.evalCast(expr);
      case 'instanceof':
        return this.evalInstanceof(expr);
      case 'newArray':
        return this.evalNewArray(expr);
      case 'newObject':
        return this.evalNewObject(expr);
      case 'methodCall':
        return this.evalMethodCall(expr);
      case 'lambda':
      case 'methodRef': {
        const frame = this.currentFrame();
        const sig = expr.kind === 'lambda'
          ? `(${expr.params.join(', ')}) -> ...`
          : `${expr.methodName}`;
        const id = this.allocHeapObject({
          kind: 'lambda',
          className: 'Lambda',
          lambdaSignature: sig,
        });
        this.lambdas.set(id, {
          expr,
          capturedScopes: frame ? frame.scopes.map((s) => ({ ...s, variables: [...s.variables] })) : [],
          thisRef: frame?.thisRef ?? null,
          className: frame?.className ?? 'Main',
        });
        return refVal(id, 'Lambda');
      }
      case 'switchExpr':
        return this.execSwitch(expr);
    }
  }

  private readIdent(name: string, loc?: SourceLocation): JavaValue {
    const frame = this.currentFrame();
    if (frame) {
      for (let i = frame.scopes.length - 1; i >= 0; i--) {
        const found = frame.scopes[i].variables.find((v) => v.name === name);
        if (found) {
          if (found.value.kind === 'uninitialized') {
            this.throwRuntimeException('IllegalStateException', `Variable '${name}' might not have been initialized`, loc);
          }
          return found.value;
        }
      }
      if (!frame.isStatic && frame.thisRef) {
        const obj = this.heap[frame.thisRef];
        if (obj?.fields?.[name]) return obj.fields[name].value;
      }
      // Static field on current class or superclass
      const stat = this.findStaticField(frame.className, name);
      if (stat) return stat.field.value;
    }
    throw new Error(`Undefined symbol: ${name}`);
  }

  private findStaticField(
    classKey: string,
    fieldName: string,
  ): { className: string; field: FieldSnapshot } | undefined {
    let cur: string | undefined = classKey;
    while (cur) {
      this.ensureClassInitialized(cur);
      const table = this.statics[cur];
      if (table?.[fieldName]) {
        return { className: cur, field: table[fieldName] };
      }
      cur = this.resolveClassDecl(cur)?.decl.superClass;
    }
    return undefined;
  }

  private evalMemberRead(expr: Extract<JavaExpr, { kind: 'member' }>): JavaValue {
    // Check static class member access (e.g. Math.PI, System.out, Shape.count)
    if (expr.object.kind === 'ident') {
      const targetName = expr.object.name;
      const frame = this.currentFrame();
      const hasLocal = frame?.scopes.some((s) => s.variables.some((v) => v.name === targetName));
      const hasInstanceField = frame && !frame.isStatic && frame.thisRef && this.heap[frame.thisRef]?.fields?.[targetName];
      if (!hasLocal && !hasInstanceField) {
        const builtinStat = tryBuiltinStaticField(this, targetName, expr.property);
        if (builtinStat) return builtinStat;
        const resolved = this.resolveClassDecl(targetName);
        if (resolved) {
          const stat = this.findStaticField(resolved.key, expr.property);
          if (stat) return stat.field.value;
        }
      }
    }

    const objVal = this.evalExpr(expr.object);
    if (objVal.kind === 'null') {
      this.throwRuntimeException('NullPointerException', `Cannot read field '${expr.property}' of null`, expr.loc);
    }
    if (objVal.kind !== 'ref') {
      throw new Error(`Cannot read property '${expr.property}' on primitive`);
    }
    const obj = this.heap[objVal.heapId];
    if (!obj) {
      this.throwRuntimeException('NullPointerException', `Dangling reference ${objVal.heapId}`, expr.loc);
    }
    if (obj.kind === 'array' && expr.property === 'length') {
      return primInt(obj.elements?.length ?? 0);
    }
    if (obj.fields && expr.property in obj.fields) {
      return obj.fields[expr.property].value;
    }
    throw new Error(`Field '${expr.property}' not found on ${obj.className}`);
  }

  private resolveLValue(expr: JavaExpr): LValue {
    if (expr.kind === 'ident') {
      const frame = this.currentFrame()!;
      for (let i = frame.scopes.length - 1; i >= 0; i--) {
        const found = frame.scopes[i].variables.find((v) => v.name === expr.name);
        if (found) {
          return { kind: 'var', scope: frame.scopes[i], variable: found, frameId: frame.id, scopeIdx: i };
        }
      }
      if (!frame.isStatic && frame.thisRef) {
        const obj = this.heap[frame.thisRef];
        if (obj?.fields?.[expr.name]) {
          return { kind: 'field', heapObj: obj, field: obj.fields[expr.name] };
        }
      }
      const stat = this.findStaticField(frame.className, expr.name);
      if (stat) {
        return { kind: 'static', className: stat.className, field: stat.field };
      }
      throw new Error(`Cannot assign to undeclared variable '${expr.name}'`);
    }

    if (expr.kind === 'member') {
      if (expr.object.kind === 'ident') {
        const resolved = this.resolveClassDecl(expr.object.name);
        if (resolved) {
          const stat = this.findStaticField(resolved.key, expr.property);
          if (stat) return { kind: 'static', className: stat.className, field: stat.field };
        }
      }
      const objVal = this.evalExpr(expr.object);
      if (objVal.kind !== 'ref') {
        this.throwRuntimeException('NullPointerException', `Cannot assign field '${expr.property}' on null`, expr.loc);
      }
      const obj = this.heap[objVal.heapId];
      if (!obj) {
        this.throwRuntimeException('NullPointerException', `Invalid heap ref ${objVal.heapId}`, expr.loc);
      }
      if (!obj.fields) obj.fields = {};
      if (!obj.fields[expr.property]) {
        obj.fields[expr.property] = { name: expr.property, declaredType: 'Object', value: nullVal() };
      }
      return { kind: 'field', heapObj: obj, field: obj.fields[expr.property] };
    }

    if (expr.kind === 'arrayAccess') {
      const arrVal = this.evalExpr(expr.array);
      const arrObj = this.requireArray(arrVal, expr.loc);
      const idx = Math.trunc(toNumeric(unboxIfNeeded(this.evalExpr(expr.index), this.heap)));
      const els = arrObj.elements ?? [];
      if (idx < 0 || idx >= els.length) {
        this.throwRuntimeException('ArrayIndexOutOfBoundsException', `Index ${idx} out of bounds for length ${els.length}`, expr.loc);
      }
      return { kind: 'array', heapObj: arrObj, index: idx };
    }

    throw new Error(`Invalid assignment target`);
  }

  private readLValue(lv: LValue): JavaValue {
    switch (lv.kind) {
      case 'var':
        return lv.variable.value;
      case 'static':
        return lv.field.value;
      case 'field':
        return lv.field.value;
      case 'array':
        return lv.heapObj.elements![lv.index];
    }
  }

  private writeLValue(lv: LValue, val: JavaValue, loc?: SourceLocation): JavaValue {
    switch (lv.kind) {
      case 'var': {
        const coerced = this.coerceDeclaredType(val, lv.variable.declaredType);
        lv.variable.value = coerced;
        const fmt = formatJavaValue(coerced, this.heap);
        this.emitStep('var-assign', `${lv.variable.name} = ${fmt}`, `Updated ${lv.variable.name} = ${fmt}`, loc);
        return coerced;
      }
      case 'static': {
        const coerced = this.coerceDeclaredType(val, lv.field.declaredType);
        lv.field.value = coerced;
        const fmt = formatJavaValue(coerced, this.heap);
        this.emitStep('field-write', `${lv.className}.${lv.field.name} = ${fmt}`, `Updated static ${lv.className}.${lv.field.name}`, loc);
        return coerced;
      }
      case 'field': {
        const coerced = this.coerceDeclaredType(val, lv.field.declaredType);
        lv.field.value = coerced;
        this.markHeapModified(lv.heapObj.id);
        const fmt = formatJavaValue(coerced, this.heap);
        this.emitStep('field-write', `${lv.heapObj.id}.${lv.field.name} = ${fmt}`, `Set ${lv.heapObj.className} ${lv.heapObj.id}.${lv.field.name} = ${fmt}`, loc);
        return coerced;
      }
      case 'array': {
        lv.heapObj.elements![lv.index] = val;
        this.markHeapModified(lv.heapObj.id);
        const fmt = formatJavaValue(val, this.heap);
        this.emitStep('array-write', `${lv.heapObj.id}[${lv.index}] = ${fmt}`, `Set ${lv.heapObj.id}[${lv.index}] = ${fmt}`, loc);
        return val;
      }
    }
  }

  private coerceDeclaredType(val: JavaValue, declaredType: string): JavaValue {
    if (val.kind === 'null' || val.kind === 'ref' || val.kind === 'void' || val.kind === 'uninitialized') {
      return val;
    }
    if (['byte', 'short', 'char', 'int', 'long', 'float', 'double', 'boolean'].includes(declaredType)) {
      return coerceToPrimitiveType(val, declaredType as PrimitiveTypeName);
    }
    return val;
  }

  private coerceAssignmentType(val: JavaValue, type: JavaTypeRef): JavaValue {
    if (type.isVar || type.dimensions > 0 || !type.isPrimitive) return val;
    if (val.kind === 'primitive') {
      return coerceToPrimitiveType(val, type.name as PrimitiveTypeName);
    }
    return val;
  }

  private evalAssign(expr: Extract<JavaExpr, { kind: 'assign' }>): JavaValue {
    const lv = this.resolveLValue(expr.target);
    if (expr.operator === '=') {
      const rhs = this.evalExpr(expr.value);
      return this.writeLValue(lv, rhs, expr.loc);
    }
    const cur = this.readLValue(lv);
    const rhs = this.evalExpr(expr.value);
    const binOp = expr.operator.slice(0, -1);
    const combined = this.applyBinaryOp(binOp, cur, rhs, expr.loc);
    return this.writeLValue(lv, combined, expr.loc);
  }

  private evalUnary(expr: Extract<JavaExpr, { kind: 'unary' }>): JavaValue {
    if (expr.operator === '++' || expr.operator === '--') {
      const lv = this.resolveLValue(expr.operand);
      const oldVal = unboxIfNeeded(this.readLValue(lv), this.heap);
      const delta = expr.operator === '++' ? 1 : -1;
      const newVal =
        oldVal.kind === 'primitive' && oldVal.type === 'char'
          ? primChar(String(oldVal.value).charCodeAt(0) + delta)
          : coerceToPrimitiveType(
              primDouble(toNumeric(oldVal) + delta),
              oldVal.kind === 'primitive' ? oldVal.type : 'int',
            );
      this.writeLValue(lv, newVal, expr.loc);
      return expr.prefix ? newVal : oldVal;
    }

    const val = unboxIfNeeded(this.evalExpr(expr.operand), this.heap);
    switch (expr.operator) {
      case '!':
        return primBoolean(!toBoolean(val));
      case '-': {
        const n = toNumeric(val);
        const type = val.kind === 'primitive' ? val.type : 'int';
        if (type === 'byte' || type === 'short' || type === 'char') return primInt(-n);
        return coerceToPrimitiveType(primDouble(-n), type);
      }
      case '+': {
        const n = toNumeric(val);
        const type = val.kind === 'primitive' ? val.type : 'int';
        return type === 'byte' || type === 'short' || type === 'char' ? primInt(+n) : val;
      }
      case '~':
        return primInt(~Math.trunc(toNumeric(val)));
      default:
        return val;
    }
  }

  private evalBinary(expr: Extract<JavaExpr, { kind: 'binary' }>): JavaValue {
    if (expr.operator === '&&') {
      const left = toBoolean(unboxIfNeeded(this.evalExpr(expr.left), this.heap));
      if (!left) return primBoolean(false);
      return primBoolean(toBoolean(unboxIfNeeded(this.evalExpr(expr.right), this.heap)));
    }
    if (expr.operator === '||') {
      const left = toBoolean(unboxIfNeeded(this.evalExpr(expr.left), this.heap));
      if (left) return primBoolean(true);
      return primBoolean(toBoolean(unboxIfNeeded(this.evalExpr(expr.right), this.heap)));
    }
    const left = this.evalExpr(expr.left);
    const right = this.evalExpr(expr.right);
    return this.applyBinaryOp(expr.operator, left, right, expr.loc);
  }

  private applyBinaryOp(op: string, rawLeft: JavaValue, rawRight: JavaValue, loc?: SourceLocation): JavaValue {
    // Reference equality == / !=
    if (op === '==' || op === '!=') {
      let eq = false;
      if (rawLeft.kind === 'null' && rawRight.kind === 'null') eq = true;
      else if (rawLeft.kind === 'null' || rawRight.kind === 'null') eq = false;
      else if (rawLeft.kind === 'ref' && rawRight.kind === 'ref') eq = rawLeft.heapId === rawRight.heapId;
      else {
        const ul = unboxIfNeeded(rawLeft, this.heap);
        const ur = unboxIfNeeded(rawRight, this.heap);
        if (ul.kind === 'primitive' && ur.kind === 'primitive') {
          if (ul.type === 'boolean' && ur.type === 'boolean') eq = ul.value === ur.value;
          else eq = toNumeric(ul) === toNumeric(ur);
        }
      }
      return primBoolean(op === '==' ? eq : !eq);
    }

    // String concatenation with +
    if (op === '+') {
      const isLeftStr = rawLeft.kind === 'ref' && this.heap[rawLeft.heapId]?.kind === 'string';
      const isRightStr = rawRight.kind === 'ref' && this.heap[rawRight.heapId]?.kind === 'string';
      if (isLeftStr || isRightStr) {
        const s = this.stringifyForConcat(rawLeft, loc) + this.stringifyForConcat(rawRight, loc);
        return refVal(this.allocString(s), 'String');
      }
    }

    const l = unboxIfNeeded(rawLeft, this.heap);
    const r = unboxIfNeeded(rawRight, this.heap);

    if (l.kind !== 'primitive' || r.kind !== 'primitive') {
      throw new Error(`Invalid operands for operator '${op}'`);
    }

    if (op === '&' || op === '|' || op === '^') {
      if (l.type === 'boolean' && r.type === 'boolean') {
        const lb = Boolean(l.value);
        const rb = Boolean(r.value);
        return primBoolean(op === '&' ? lb && rb : op === '|' ? lb || rb : lb !== rb);
      }
    }

    const ln = toNumeric(l);
    const rn = toNumeric(r);
    const resType = promotedType(l.type, r.type);

    switch (op) {
      case '<':
        return primBoolean(ln < rn);
      case '<=':
        return primBoolean(ln <= rn);
      case '>':
        return primBoolean(ln > rn);
      case '>=':
        return primBoolean(ln >= rn);
      case '+':
        return coerceToPrimitiveType(primDouble(ln + rn), resType);
      case '-':
        return coerceToPrimitiveType(primDouble(ln - rn), resType);
      case '*':
        return coerceToPrimitiveType(primDouble(ln * rn), resType);
      case '/': {
        if ((resType === 'int' || resType === 'long') && Math.trunc(rn) === 0) {
          this.throwRuntimeException('ArithmeticException', '/ by zero', loc);
        }
        const q = resType === 'int' || resType === 'long' ? Math.trunc(ln / rn) : ln / rn;
        return coerceToPrimitiveType(primDouble(q), resType);
      }
      case '%': {
        if ((resType === 'int' || resType === 'long') && Math.trunc(rn) === 0) {
          this.throwRuntimeException('ArithmeticException', '/ by zero', loc);
        }
        return coerceToPrimitiveType(primDouble(ln % rn), resType);
      }
      case '&':
        return coerceToPrimitiveType(primLong(Math.trunc(ln) & Math.trunc(rn)), resType === 'long' ? 'long' : 'int');
      case '|':
        return coerceToPrimitiveType(primLong(Math.trunc(ln) | Math.trunc(rn)), resType === 'long' ? 'long' : 'int');
      case '^':
        return coerceToPrimitiveType(primLong(Math.trunc(ln) ^ Math.trunc(rn)), resType === 'long' ? 'long' : 'int');
      case '<<':
        return primInt(Math.trunc(ln) << Math.trunc(rn));
      case '>>':
        return primInt(Math.trunc(ln) >> Math.trunc(rn));
      case '>>>':
        return primInt(Math.trunc(ln) >>> Math.trunc(rn));
      default:
        throw new Error(`Unsupported binary operator '${op}'`);
    }
  }

  private stringifyForConcat(v: JavaValue, loc?: SourceLocation): string {
    if (v.kind === 'ref') {
      const obj = this.heap[v.heapId];
      if (obj && obj.kind === 'object') {
        const tsMethod = this.findMethod(obj.className, 'toString', []);
        if (tsMethod) {
          const res = this.invokeUserMethod(tsMethod.classKey, tsMethod.method, v.heapId, [], loc);
          return valueToJavaString(res, this.heap);
        }
      }
    }
    return valueToJavaString(v, this.heap);
  }

  private evalCast(expr: Extract<JavaExpr, { kind: 'cast' }>): JavaValue {
    const val = this.evalExpr(expr.expr);
    if (expr.targetType.isPrimitive && expr.targetType.dimensions === 0) {
      return coerceToPrimitiveType(unboxIfNeeded(val, this.heap), expr.targetType.name as PrimitiveTypeName);
    }
    return val;
  }

  private evalInstanceof(expr: Extract<JavaExpr, { kind: 'instanceof' }>): JavaValue {
    const val = this.evalExpr(expr.expr);
    if (val.kind !== 'ref') return primBoolean(false);
    const obj = this.heap[val.heapId];
    if (!obj) return primBoolean(false);
    const targetName = formatTypeRef(expr.targetType);
    const matches =
      targetName === 'Object' ||
      obj.className === targetName ||
      this.isUserSubtype(obj.className, targetName) ||
      isBuiltinExceptionSubtype(obj.className, targetName);
    if (matches && expr.patternVar) {
      const frame = this.currentFrame();
      if (frame) {
        const scope = frame.scopes[frame.scopes.length - 1];
        scope.variables.push({
          name: expr.patternVar,
          declaredType: targetName,
          value: val,
          scopeDepth: frame.scopes.length - 1,
        });
      }
    }
    return primBoolean(matches);
  }

  private evalNewArray(expr: Extract<JavaExpr, { kind: 'newArray' }>): JavaValue {
    if (expr.initializer) {
      const t: JavaTypeRef = {
        ...expr.elementType,
        dimensions: expr.totalDims,
      };
      return this.evalVarInitializer(expr.initializer, t);
    }

    const dims = expr.dimExprs.map((de) => Math.trunc(toNumeric(unboxIfNeeded(this.evalExpr(de), this.heap))));
    for (const d of dims) {
      if (d < 0) this.throwRuntimeException('NegativeArraySizeException', String(d), expr.loc);
      if (d > this.maxArraySize) {
        throw new EngineLimitError(`Array size ${d} exceeds visualizer limit of ${this.maxArraySize}`, expr.loc);
      }
    }

    const allocateDims = (dimIdx: number): JavaValue => {
      const size = dims[dimIdx];
      const remDims = expr.totalDims - dimIdx;
      const className = `${expr.elementType.name}${'[]'.repeat(remDims)}`;
      const elemTypeStr = `${expr.elementType.name}${'[]'.repeat(remDims - 1)}`;
      const elements: JavaValue[] = [];
      for (let i = 0; i < size; i++) {
        if (dimIdx + 1 < dims.length) {
          elements.push(allocateDims(dimIdx + 1));
        } else if (remDims === 1 && expr.elementType.isPrimitive) {
          elements.push(defaultValueForType(expr.elementType));
        } else {
          elements.push(nullVal());
        }
      }
      const id = this.allocHeapObject({
        kind: 'array',
        className,
        elementType: elemTypeStr,
        elements,
      });
      return refVal(id, className);
    };

    const res = allocateDims(0);
    if (res.kind === 'ref') {
      const obj = this.heap[res.heapId];
      this.emitStep('alloc', `new ${obj.className}`, `Allocated ${obj.className} ${res.heapId}`, expr.loc);
    }
    return res;
  }

  private evalNewObject(expr: Extract<JavaExpr, { kind: 'newObject' }>): JavaValue {
    const args = expr.args.map((a) => this.evalExpr(a));

    const builtin = tryBuiltinConstructor(this, expr.className, args, expr.loc);
    if (builtin) {
      if (builtin.kind === 'ref') {
        const obj = this.heap[builtin.heapId];
        this.emitStep('alloc', `new ${obj.className}`, `Allocated ${obj.className} ${builtin.heapId}`, expr.loc);
      }
      return builtin;
    }

    const resolved = this.resolveClassDecl(expr.className);
    if (!resolved) {
      throw new Error(`Unknown class '${expr.className}'`);
    }
    const { key } = resolved;
    this.ensureClassInitialized(key);

    // Allocate heap object with default field values along inheritance chain
    const fields: Record<string, FieldSnapshot> = {};
    const fieldOrder: string[] = [];
    const chain = this.inheritanceChain(key); // root -> leaf
    for (const cKey of chain) {
      const cDecl = this.classes.get(cKey)!;
      for (const f of cDecl.fields) {
        if (f.isStatic) continue;
        fields[f.name] = {
          name: f.name,
          declaredType: formatTypeRef(f.type),
          value: defaultValueForType(f.type),
          isFinal: f.isFinal,
        };
        if (!fieldOrder.includes(f.name)) fieldOrder.push(f.name);
      }
    }

    const heapId = this.allocHeapObject({
      kind: 'object',
      className: key,
      fields,
      fieldOrder,
    });
    this.emitStep('alloc', `new ${key}(...)`, `Allocated ${key} ${heapId} on heap`, expr.loc);

    this.runConstructorChain(key, heapId, args, expr.loc);
    return refVal(heapId, key);
  }

  private inheritanceChain(classKey: string): string[] {
    const chain: string[] = [];
    let cur: string | undefined = classKey;
    while (cur && this.classes.has(cur)) {
      chain.unshift(cur);
      cur = this.classes.get(cur)!.superClass;
    }
    return chain;
  }

  private initializeInstanceFieldsForClass(classKey: string, heapId: string): void {
    const cls = this.classes.get(classKey);
    if (!cls) return;
    const obj = this.heap[heapId];
    if (!obj?.fields) return;
    for (const f of cls.fields) {
      if (f.isStatic || !f.initializer) continue;
      const val = this.evalVarInitializer(f.initializer, f.type);
      obj.fields[f.name].value = this.coerceAssignmentType(val, f.type);
    }
    for (const blk of cls.instanceInitializers) {
      this.execBlock(blk, true);
    }
  }

  private runConstructorChain(
    classKey: string,
    heapId: string,
    args: JavaValue[],
    callLoc?: SourceLocation,
  ): void {
    const cls = this.classes.get(classKey);
    if (!cls) return;
    const ctor = this.matchOverload(cls.constructors, args);

    if (!ctor) {
      if (args.length > 0 && cls.constructors.length > 0) {
        throw new Error(`No matching constructor for ${classKey} with ${args.length} argument(s)`);
      }
      // Implicit default no-arg constructor
      if (cls.superClass && this.classes.has(cls.superClass)) {
        this.runConstructorChain(cls.superClass, heapId, [], callLoc);
      }
      const frame = this.pushFrame(`${classKey}.<init>`, classKey, `${classKey}()`, false, true, heapId, [], [], callLoc);
      try {
        this.initializeInstanceFieldsForClass(classKey, heapId);
      } finally {
        this.callStack.pop();
        void frame;
      }
      return;
    }

    const sig = `${classKey}(${ctor.parameters.map((p) => `${formatTypeRef(p.type)} ${p.name}`).join(', ')})`;
    const boundParams = this.bindParameters(ctor.parameters, args);
    const frame = this.pushFrame(`${classKey}.<init>`, classKey, sig, false, true, heapId, boundParams, [], callLoc);
    this.emitStep('constructor', `new ${sig}`, `Constructing ${classKey} ${heapId}`, ctor.loc ?? callLoc);

    try {
      let delegatedThis = false;
      if (ctor.explicitInvocation) {
        const expArgs = ctor.explicitInvocation.args.map((a) => this.evalExpr(a));
        if (ctor.explicitInvocation.kind === 'this') {
          delegatedThis = true;
          this.runConstructorChain(classKey, heapId, expArgs, ctor.explicitInvocation.loc);
        } else if (cls.superClass && this.classes.has(cls.superClass)) {
          this.runConstructorChain(cls.superClass, heapId, expArgs, ctor.explicitInvocation.loc);
        }
      } else if (cls.superClass && this.classes.has(cls.superClass)) {
        this.runConstructorChain(cls.superClass, heapId, [], ctor.loc);
      }

      if (!delegatedThis) {
        this.initializeInstanceFieldsForClass(classKey, heapId);
      }

      try {
        this.execBlock(ctor.body, false);
      } catch (sigErr) {
        if (!(sigErr instanceof ReturnSignal)) throw sigErr;
      }

      frame.returnValue = refVal(heapId, classKey);
      this.emitStep('return', `${classKey} ${heapId} ready`, `Finished constructing ${classKey} ${heapId}`, ctor.loc ?? callLoc);
    } finally {
      this.callStack.pop();
    }
  }

  private evalMethodCall(expr: Extract<JavaExpr, { kind: 'methodCall' }>): JavaValue {
    const args = expr.args.map((a) => this.evalExpr(a));

    // Qualified call
    if (expr.target) {
      // Static class call check (only if target is bare Identifier not shadowed by local/field)
      if (expr.target.kind === 'ident') {
        const frame = this.currentFrame();
        const hasLocal = frame?.scopes.some((s) => s.variables.some((v) => v.name === (expr.target as any).name));
        const hasField = frame && !frame.isStatic && frame.thisRef && this.heap[frame.thisRef]?.fields?.[(expr.target as any).name];
        if (!hasLocal && !hasField) {
          const staticRes = tryBuiltinStaticCall(this, expr.target.name, expr.methodName, args, expr.loc);
          if (staticRes.handled) return staticRes.value;

          const resolved = this.resolveClassDecl(expr.target.name);
          if (resolved) {
            const found = this.findMethod(resolved.key, expr.methodName, args, true);
            if (found) {
              return this.invokeUserMethod(found.classKey, found.method, null, args, expr.loc);
            }
          }
        }
      }

      if (expr.target.kind === 'super') {
        const frame = this.currentFrame()!;
        const cls = this.classes.get(frame.className);
        if (cls?.superClass) {
          const found = this.findMethod(cls.superClass, expr.methodName, args);
          if (found) {
            return this.invokeUserMethod(found.classKey, found.method, frame.thisRef, args, expr.loc);
          }
        }
      }

      const targetVal = this.evalExpr(expr.target);
      if (targetVal.kind === 'null') {
        this.throwRuntimeException('NullPointerException', `Cannot invoke '${expr.methodName}' on null`, expr.loc);
      }

      const builtinRes = tryBuiltinInstanceCall(this, targetVal, expr.methodName, args, expr.loc);
      if (builtinRes.handled) return builtinRes.value;

      if (targetVal.kind === 'ref') {
        const obj = this.heap[targetVal.heapId];
        if (obj) {
          const found = this.findMethod(obj.className, expr.methodName, args);
          if (found) {
            return this.invokeUserMethod(found.classKey, found.method, obj.id, args, expr.loc);
          }
          if (obj.kind === 'object' && expr.methodName === 'toString' && args.length === 0) {
            const clsDecl = this.resolveClassDecl(obj.className)?.decl;
            if (clsDecl?.kind === 'record') {
              const parts = (obj.fieldOrder ?? []).map(
                (f) => `${f}=${valueToJavaString(obj.fields![f].value, this.heap)}`,
              );
              return refVal(this.allocString(`${obj.className}[${parts.join(', ')}]`), 'String');
            }
            return refVal(this.allocString(`${obj.className}@${obj.id.slice(1)}`), 'String');
          }
        }
      }

      const err = new Error(`Method '${expr.methodName}' not found`);
      (err as Error & { loc?: SourceLocation }).loc = expr.loc;
      throw err;
    }

    // Unqualified call in current class / hierarchy
    const frame = this.currentFrame();
    if (frame) {
      const found = this.findMethod(frame.className, expr.methodName, args);
      if (found) {
        if (!found.method.isStatic && !frame.thisRef) {
          throw new Error(`Cannot call instance method '${expr.methodName}' from static context`);
        }
        return this.invokeUserMethod(
          found.classKey,
          found.method,
          found.method.isStatic ? null : frame.thisRef,
          args,
          expr.loc,
        );
      }
    }

    const err = new Error(`Method '${expr.methodName}' not found`);
    (err as Error & { loc?: SourceLocation }).loc = expr.loc;
    throw err;
  }

  private findMethod(
    classKey: string,
    methodName: string,
    args: JavaValue[],
    staticOnly = false,
  ): { classKey: string; method: JavaMethodDecl } | undefined {
    let cur: string | undefined = classKey;
    while (cur && this.classes.has(cur)) {
      const cls: JavaClassDecl = this.classes.get(cur)!;
      const candidates: JavaMethodDecl[] = cls.methods.filter(
        (m) => m.name === methodName && m.body && (!staticOnly || m.isStatic),
      );
      const matched = this.matchOverload(candidates, args);
      if (matched) return { classKey: cur, method: matched };
      cur = cls.superClass;
    }
    return undefined;
  }

  private matchOverload<T extends { parameters: JavaParameter[] }>(
    candidates: T[],
    args: JavaValue[],
  ): T | undefined {
    let best: T | undefined;
    let bestScore = -1;

    for (const c of candidates) {
      const params = c.parameters;
      const hasVarArgs = params.length > 0 && params[params.length - 1].isVarArgs;
      if (!hasVarArgs && params.length !== args.length) continue;
      if (hasVarArgs && args.length < params.length - 1) continue;

      let score = 10;
      let compatible = true;
      const fixedLen = hasVarArgs ? params.length - 1 : params.length;

      for (let i = 0; i < fixedLen; i++) {
        const s = this.argMatchScore(args[i], params[i].type);
        if (s < 0) {
          compatible = false;
          break;
        }
        score += s;
      }

      if (compatible && score > bestScore) {
        best = c;
        bestScore = score;
      }
    }
    return best;
  }

  private argMatchScore(arg: JavaValue, paramType: JavaTypeRef): number {
    const typeName = paramType.name;
    if (paramType.dimensions > 0) {
      if (arg.kind === 'null') return 1;
      if (arg.kind !== 'ref') return -1;
      const obj = this.heap[arg.heapId];
      if (!obj || obj.kind !== 'array') return -1;
      return obj.className === formatTypeRef(paramType) ? 5 : 1;
    }
    if (paramType.isPrimitive) {
      const u = unboxIfNeeded(arg, this.heap);
      if (u.kind !== 'primitive') return -1;
      if (u.type === typeName) return 5;
      if (typeName === 'boolean' || u.type === 'boolean') return -1;
      return 2;
    }
    if (arg.kind === 'null') return 1;
    if (typeName === 'Object') return 1;
    if (arg.kind === 'ref') {
      const obj = this.heap[arg.heapId];
      if (!obj) return 1;
      if (obj.className === typeName) return 5;
      if (this.isUserSubtype(obj.className, typeName)) return 3;
      if (BUILTIN_COLLECTION_CLASSES.has(typeName) && BUILTIN_COLLECTION_CLASSES.has(obj.className)) return 3;
      return 0;
    }
    if (['Integer', 'Double', 'Long', 'Boolean', 'Character'].includes(typeName)) return 3;
    return -1;
  }

  private bindParameters(params: JavaParameter[], args: JavaValue[]): VariableSnapshot[] {
    const vars: VariableSnapshot[] = [];
    for (let i = 0; i < params.length; i++) {
      const p = params[i];
      if (p.isVarArgs) {
        const rest = args.slice(i);
        const arrClass = formatTypeRef(p.type);
        const id = this.allocHeapObject({
          kind: 'array',
          className: arrClass,
          elementType: p.type.name,
          elements: rest,
        });
        vars.push({
          name: p.name,
          declaredType: arrClass,
          value: refVal(id, arrClass),
          isFinal: p.isFinal,
          isParam: true,
          scopeDepth: 0,
        });
      } else {
        const val = this.coerceAssignmentType(args[i] ?? defaultValueForType(p.type), p.type);
        vars.push({
          name: p.name,
          declaredType: formatTypeRef(p.type),
          value: val,
          isFinal: p.isFinal,
          isParam: true,
          scopeDepth: 0,
        });
      }
    }
    return vars;
  }

  private pushFrame(
    methodName: string,
    className: string,
    signature: string,
    isStatic: boolean,
    isConstructor: boolean,
    thisRef: string | null,
    variables: VariableSnapshot[],
    extraScopes: ScopeSnapshot[],
    callSite?: SourceLocation,
  ): InternalFrame {
    if (this.callStack.length >= this.maxCallDepth) {
      throw new EngineLimitError(
        `Maximum call stack depth (${this.maxCallDepth}) exceeded (possible infinite recursion).`,
        callSite,
      );
    }
    const frame: InternalFrame = {
      id: `frame-${this.nextFrameNum++}`,
      methodName,
      className,
      signature,
      isStatic,
      isConstructor,
      depth: this.callStack.length + 1,
      thisRef,
      callSite,
      scopes: [
        ...extraScopes,
        {
          id: `scope-${this.nextScopeNum++}`,
          kind: 'method',
          label: signature,
          variables,
        },
      ],
    };
    this.callStack.push(frame);
    this.maxStackDepth = Math.max(this.maxStackDepth, this.callStack.length);
    this.methodsCalled++;
    return frame;
  }

  private invokeUserMethod(
    classKey: string,
    method: JavaMethodDecl,
    thisRef: string | null,
    args: JavaValue[],
    callLoc?: SourceLocation,
  ): JavaValue {
    this.ensureClassInitialized(classKey);
    const sig = `${method.name}(${method.parameters.map((p) => `${formatTypeRef(p.type)} ${p.name}`).join(', ')})`;
    const vars = this.bindParameters(method.parameters, args);
    const frame = this.pushFrame(
      method.name,
      classKey,
      sig,
      method.isStatic,
      false,
      thisRef,
      vars,
      [],
      callLoc,
    );

    const argPreview = args.map((a) => formatJavaValue(a, this.heap)).join(', ');
    this.emitStep('call', `Call ${method.name}(${argPreview})`, `Entering ${classKey}.${sig}`, method.loc ?? callLoc);

    let retVal: JavaValue = voidVal();
    try {
      if (method.body) {
        try {
          this.execBlock(method.body, false);
        } catch (sigErr) {
          if (sigErr instanceof ReturnSignal) {
            retVal = sigErr.value;
          } else {
            throw sigErr;
          }
        }
      }
    } finally {
      this.callStack.pop();
    }
    void frame;
    return retVal;
  }

  public callCallable(fn: JavaValue, args: JavaValue[], loc?: SourceLocation): JavaValue {
    if (fn.kind !== 'ref') {
      this.throwRuntimeException('NullPointerException', 'Callable lambda is null', loc);
    }
    const rec = this.lambdas.get(fn.heapId);
    if (!rec) {
      throw new Error(`Object ${fn.heapId} is not callable`);
    }

    if (rec.expr.kind === 'methodRef') {
      const mr = rec.expr;
      if (mr.isConstructor) {
        const clsName = (mr.target as any).name ?? 'Object';
        return this.evalNewObject({
          kind: 'newObject',
          className: clsName,
          typeArgs: [],
          args: [],
          loc,
        });
      }
      if (mr.targetIsType) {
        const clsName = (mr.target as any).name ?? 'Object';
        const staticRes = tryBuiltinStaticCall(this, clsName, mr.methodName, args, loc);
        if (staticRes.handled) return staticRes.value;
        const resolved = this.resolveClassDecl(clsName);
        if (resolved) {
          const found = this.findMethod(resolved.key, mr.methodName, args, true);
          if (found) return this.invokeUserMethod(found.classKey, found.method, null, args, loc);
        }
        // Instance method reference on Type, e.g. String::length
        if (args.length > 0) {
          const instRes = tryBuiltinInstanceCall(this, args[0], mr.methodName, args.slice(1), loc);
          if (instRes.handled) return instRes.value;
        }
      } else {
        const targetExpr = mr.target as JavaExpr;
        const targetVal = this.evalExpr(targetExpr);
        const instRes = tryBuiltinInstanceCall(this, targetVal, mr.methodName, args, loc);
        if (instRes.handled) return instRes.value;
      }
      return voidVal();
    }

    const lam = rec.expr;
    const vars: VariableSnapshot[] = lam.params.map((pName, idx) => ({
      name: pName,
      declaredType: 'var',
      value: args[idx] ?? nullVal(),
      isParam: true,
      scopeDepth: rec.capturedScopes.length,
    }));
    const frame = this.pushFrame(
      '<lambda>',
      rec.className,
      `(${lam.params.join(', ')}) -> ...`,
      rec.thisRef === null,
      false,
      rec.thisRef,
      vars,
      rec.capturedScopes,
      loc,
    );
    this.emitStep('call', `Lambda (${args.map((a) => formatJavaValue(a, this.heap)).join(', ')})`, 'Executing lambda body', lam.loc);

    let retVal = voidVal();
    try {
      if (lam.bodyExpr) {
        retVal = this.evalExpr(lam.bodyExpr);
        frame.returnValue = retVal;
      } else if (lam.bodyBlock) {
        try {
          this.execBlock(lam.bodyBlock, false);
        } catch (sig) {
          if (sig instanceof ReturnSignal) retVal = sig.value;
          else throw sig;
        }
      }
    } finally {
      this.callStack.pop();
    }
    return retVal;
  }

  private requireArray(val: JavaValue, loc?: SourceLocation): HeapObject {
    if (val.kind === 'null') {
      this.throwRuntimeException('NullPointerException', 'Array reference is null', loc);
    }
    if (val.kind !== 'ref') {
      throw new Error('Expected array reference');
    }
    const obj = this.heap[val.heapId];
    if (!obj || obj.kind !== 'array') {
      throw new Error(`Expected array, found ${obj?.className ?? 'unknown'}`);
    }
    return obj;
  }
}

export function visualizeJava(code: string, options?: EngineOptions): ExecutionTrace {
  const startMs = performance.now();
  const parsed = parseJavaProgram(code);
  if (parsed.error || !parsed.program) {
    return {
      code,
      status: 'compile-error',
      snapshots: [],
      classes: [],
      error: parsed.error ?? { message: 'Failed to parse Java code' },
      stats: {
        totalSteps: 0,
        maxStackDepth: 0,
        objectsAllocated: 0,
        methodsCalled: 0,
        executionTimeMs: Math.round((performance.now() - startMs) * 100) / 100,
      },
    };
  }

  const vm = new JavaVM(parsed.program, options);
  const trace = vm.run();
  trace.code = code;
  trace.program = parsed.program;
  return trace;
}
