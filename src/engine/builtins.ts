import type { HeapObject, JavaValue, SourceLocation } from './types';
import {
  formatJavaValue,
  javaValuesEqual,
  nullVal,
  primBoolean,
  primChar,
  primDouble,
  primInt,
  primLong,
  refVal,
  toNumeric,
  unboxIfNeeded,
  valueToJavaString,
  voidVal,
} from './values';

export interface VMHost {
  heap: Record<string, HeapObject>;
  allocHeapObject(obj: Omit<HeapObject, 'id' | 'createdAtStep' | 'lastModifiedStep'>): string;
  internString(str: string): string;
  allocString(str: string): string;
  markHeapModified(heapId: string): void;
  setComparator(heapId: string, cmp: JavaValue): void;
  getComparator(heapId: string): JavaValue | undefined;
  writeOutput(text: string, newline: boolean, stream: 'out' | 'err', loc?: SourceLocation): void;
  throwRuntimeException(type: string, message: string, loc?: SourceLocation): never;
  callCallable(fn: JavaValue, args: JavaValue[], loc?: SourceLocation): JavaValue;
  emitStep(
    kind:
      | 'output'
      | 'input'
      | 'alloc'
      | 'field-write'
      | 'array-write',
    title: string,
    detail: string,
    loc?: SourceLocation,
  ): void;
  initScanner(heapId: string, source: 'System.in' | 'String', initialBuffer?: string): string;
  readScanner(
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
  ): JavaValue;
  setScannerDelimiter(heapId: string, pattern: string): void;
  closeScanner(heapId: string): void;
}

const EXCEPTION_PARENTS: Record<string, string> = {
  Throwable: 'Object',
  Exception: 'Throwable',
  RuntimeException: 'Exception',
  NullPointerException: 'RuntimeException',
  ArithmeticException: 'RuntimeException',
  IndexOutOfBoundsException: 'RuntimeException',
  ArrayIndexOutOfBoundsException: 'IndexOutOfBoundsException',
  StringIndexOutOfBoundsException: 'IndexOutOfBoundsException',
  IllegalArgumentException: 'RuntimeException',
  NumberFormatException: 'IllegalArgumentException',
  IllegalStateException: 'RuntimeException',
  ClassCastException: 'RuntimeException',
  NoSuchElementException: 'RuntimeException',
  InputMismatchException: 'NoSuchElementException',
  UnsupportedOperationException: 'RuntimeException',
};

export function isBuiltinExceptionClass(name: string): boolean {
  return name in EXCEPTION_PARENTS;
}

export function isBuiltinExceptionSubtype(actual: string, target: string): boolean {
  let cur: string | undefined = actual;
  while (cur) {
    if (cur === target) return true;
    cur = EXCEPTION_PARENTS[cur];
  }
  return false;
}

export const BUILTIN_COLLECTION_CLASSES = new Set([
  'ArrayList',
  'LinkedList',
  'List',
  'Stack',
  'ArrayDeque',
  'Queue',
  'Deque',
  'HashMap',
  'LinkedHashMap',
  'TreeMap',
  'Map',
  'HashSet',
  'LinkedHashSet',
  'TreeSet',
  'Set',
  'PriorityQueue',
  'StringBuilder',
  'StringBuffer',
  'String',
  'Scanner',
  'Integer',
  'Double',
  'Long',
  'Boolean',
  'Character',
  'Object',
]);

export function formatPrintf(fmt: string, args: JavaValue[], heap: Record<string, HeapObject>): string {
  let argIdx = 0;
  let out = '';
  for (let i = 0; i < fmt.length; i++) {
    if (fmt[i] !== '%') {
      out += fmt[i];
      continue;
    }
    i++;
    if (i >= fmt.length) break;
    if (fmt[i] === '%') {
      out += '%';
      continue;
    }
    if (fmt[i] === 'n') {
      out += '\n';
      continue;
    }
    // Parse optional width and precision: %[-+0 ]?[width]?[.(prec)]?[spec]
    let specStr = '';
    while (i < fmt.length && !/[sdfcbxXoegGaAtTn%]/.test(fmt[i])) {
      specStr += fmt[i++];
    }
    const spec = fmt[i] ?? 's';
    if (spec === 'n') {
      out += '\n';
      continue;
    }
    const val = args[argIdx++] ?? nullVal();
    const unboxed = unboxIfNeeded(val, heap);
    let formatted = '';

    const dotIdx = specStr.indexOf('.');
    const widthPart = dotIdx >= 0 ? specStr.slice(0, dotIdx) : specStr;
    const precPart = dotIdx >= 0 ? specStr.slice(dotIdx + 1) : '';
    const precision = precPart ? parseInt(precPart, 10) : undefined;
    const width = widthPart.replace(/[-+0 ]/g, '') ? parseInt(widthPart.replace(/[-+0 ]/g, ''), 10) : 0;
    const leftAlign = widthPart.includes('-');
    const zeroPad = widthPart.includes('0') && !leftAlign;

    switch (spec) {
      case 'd': {
        const n = Math.trunc(toNumeric(unboxed));
        formatted = String(n);
        break;
      }
      case 'x':
      case 'X': {
        const n = Math.trunc(toNumeric(unboxed)) >>> 0;
        formatted = n.toString(16);
        if (spec === 'X') formatted = formatted.toUpperCase();
        break;
      }
      case 'f': {
        const n = toNumeric(unboxed);
        formatted = n.toFixed(precision ?? 6);
        break;
      }
      case 'c': {
        formatted = valueToJavaString(unboxed, heap);
        break;
      }
      case 'b': {
        if (unboxed.kind === 'null') formatted = 'false';
        else if (unboxed.kind === 'primitive' && unboxed.type === 'boolean') formatted = String(unboxed.value);
        else formatted = 'true';
        break;
      }
      default: {
        formatted = valueToJavaString(val, heap);
        break;
      }
    }
    if (width > formatted.length) {
      const padChar = zeroPad ? '0' : ' ';
      const pad = padChar.repeat(width - formatted.length);
      formatted = leftAlign ? formatted + pad : pad + formatted;
    }
    out += formatted;
  }
  return out;
}

function sortPriorityQueueElements(
  host: VMHost,
  obj: HeapObject,
  els: JavaValue[],
  loc?: SourceLocation,
): void {
  if (obj.className !== 'PriorityQueue') return;
  const cmp = host.getComparator(obj.id);
  if (cmp) {
    els.sort((a, b) =>
      Math.trunc(toNumeric(unboxIfNeeded(host.callCallable(cmp, [a, b], loc), host.heap))),
    );
  } else {
    els.sort((a, b) => compareJavaValues(a, b, host.heap));
  }
}

function extractCollectionElements(
  host: VMHost,
  arg: JavaValue | undefined,
  loc?: SourceLocation,
): JavaValue[] {
  if (!arg || arg.kind === 'null') {
    host.throwRuntimeException('NullPointerException', 'Collection cannot be null', loc);
  }
  if (arg.kind === 'ref') {
    const srcObj = host.heap[arg.heapId];
    if (srcObj?.elements) {
      return [...srcObj.elements];
    }
  }
  host.throwRuntimeException('IllegalArgumentException', 'Expected a Collection argument', loc);
}

function compareJavaValues(a: JavaValue, b: JavaValue, heap: Record<string, HeapObject>): number {
  const ua = unboxIfNeeded(a, heap);
  const ub = unboxIfNeeded(b, heap);
  if (ua.kind === 'primitive' && ub.kind === 'primitive') {
    if (ua.type === 'boolean' && ub.type === 'boolean') {
      return Number(ua.value) - Number(ub.value);
    }
    const na = toNumeric(ua);
    const nb = toNumeric(ub);
    return na < nb ? -1 : na > nb ? 1 : 0;
  }
  const sa = valueToJavaString(ua, heap);
  const sb = valueToJavaString(ub, heap);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

export function tryBuiltinConstructor(
  host: VMHost,
  className: string,
  args: JavaValue[],
  loc?: SourceLocation,
): JavaValue | undefined {
  if (className === 'String') {
    const str = args.length > 0 ? valueToJavaString(args[0], host.heap) : '';
    const id = host.allocString(str);
    return refVal(id, 'String');
  }
  if (className === 'StringBuilder' || className === 'StringBuffer') {
    const initial = args.length > 0 && args[0].kind !== 'primitive'
      ? valueToJavaString(args[0], host.heap)
      : '';
    const id = host.allocHeapObject({
      kind: 'builder',
      className,
      stringValue: initial,
    });
    return refVal(id, className);
  }
  if (className === 'ArrayList' || className === 'LinkedList') {
    let elements: JavaValue[] = [];
    if (args.length === 1 && args[0].kind === 'ref') {
      const src = host.heap[args[0].heapId];
      if (src?.elements) elements = [...src.elements];
    }
    const id = host.allocHeapObject({
      kind: className === 'LinkedList' ? 'queue' : 'list',
      className,
      elements,
    });
    return refVal(id, className);
  }
  if (className === 'Stack') {
    const id = host.allocHeapObject({
      kind: 'stack',
      className: 'Stack',
      elements: [],
    });
    return refVal(id, 'Stack');
  }
  if (className === 'ArrayDeque') {
    let elements: JavaValue[] = [];
    if (args.length === 1 && args[0].kind === 'ref') {
      const src = host.heap[args[0].heapId];
      if (src?.elements) elements = [...src.elements];
    }
    const id = host.allocHeapObject({
      kind: 'queue',
      className: 'ArrayDeque',
      elements,
    });
    return refVal(id, 'ArrayDeque');
  }
  if (className === 'PriorityQueue') {
    const id = host.allocHeapObject({
      kind: 'queue',
      className: 'PriorityQueue',
      elements: [],
    });
    if (args.length > 0) {
      const last = args[args.length - 1];
      if (last.kind === 'ref' && host.heap[last.heapId]?.kind === 'lambda') {
        host.setComparator(id, last);
      } else if (args[0].kind === 'ref' && host.heap[args[0].heapId]?.elements) {
        const src = host.heap[args[0].heapId];
        host.heap[id].elements = [...(src.elements ?? [])];
        host.heap[id].elements!.sort((a, b) => compareJavaValues(a, b, host.heap));
      }
    }
    return refVal(id, 'PriorityQueue');
  }
  if (className === 'HashMap' || className === 'LinkedHashMap' || className === 'TreeMap') {
    const entries: Array<{ key: JavaValue; value: JavaValue }> = [];
    if (args.length === 1 && args[0].kind === 'ref') {
      const src = host.heap[args[0].heapId];
      if (src?.kind === 'map' && src.entries) {
        for (const e of src.entries) {
          entries.push({ key: e.key, value: e.value });
        }
      }
    }
    const id = host.allocHeapObject({
      kind: 'map',
      className,
      entries,
    });
    return refVal(id, className);
  }
  if (className === 'HashSet' || className === 'LinkedHashSet' || className === 'TreeSet') {
    const elements: JavaValue[] = [];
    if (args.length === 1 && args[0].kind === 'ref') {
      const src = host.heap[args[0].heapId];
      if (src?.elements) {
        for (const el of src.elements) {
          if (!elements.some((x) => javaValuesEqual(x, el, host.heap))) {
            elements.push(el);
          }
        }
      }
    }
    const id = host.allocHeapObject({
      kind: 'set',
      className,
      elements,
    });
    return refVal(id, className);
  }
  if (className === 'Integer') {
    const v = args[0]?.kind === 'ref'
      ? parseInt(valueToJavaString(args[0], host.heap), 10)
      : Math.trunc(toNumeric(args[0] ?? primInt(0)));
    const id = host.allocHeapObject({
      kind: 'object',
      className: 'Integer',
      fields: { value: { name: 'value', declaredType: 'int', value: primInt(v) } },
      fieldOrder: ['value'],
    });
    return refVal(id, 'Integer');
  }
  if (className === 'Object') {
    const id = host.allocHeapObject({
      kind: 'object',
      className: 'Object',
      fields: {},
      fieldOrder: [],
    });
    return refVal(id, 'Object');
  }
  if (className === 'Scanner') {
    let source: 'System.in' | 'String' = 'System.in';
    let initialBuffer: string | undefined;
    if (args.length > 0 && args[0].kind === 'ref' && args[0].heapId !== '$sys:in') {
      const argObj = host.heap[args[0].heapId];
      if (argObj?.kind === 'string') {
        source = 'String';
        initialBuffer = argObj.stringValue ?? '';
      }
    }
    const id = host.allocHeapObject({
      kind: 'scanner',
      className: 'Scanner',
      scannerState: {
        source,
        position: 0,
        remainingPreview: '',
        closed: false,
      },
    });
    const preview = host.initScanner(id, source, initialBuffer);
    host.heap[id].scannerState!.remainingPreview = preview;
    return refVal(id, 'Scanner');
  }
  if (isBuiltinExceptionClass(className)) {
    const msg = args.length > 0 ? valueToJavaString(args[0], host.heap) : '';
    const msgVal = msg ? refVal(host.internString(msg), 'String') : nullVal();
    const id = host.allocHeapObject({
      kind: 'object',
      className,
      fields: {
        message: { name: 'message', declaredType: 'String', value: msgVal },
      },
      fieldOrder: ['message'],
    });
    void loc;
    return refVal(id, className);
  }
  return undefined;
}

export function tryBuiltinStaticField(
  host: VMHost,
  className: string,
  fieldName: string,
): JavaValue | undefined {
  if (className === 'Math') {
    if (fieldName === 'PI') return primDouble(Math.PI);
    if (fieldName === 'E') return primDouble(Math.E);
  }
  if (className === 'Integer') {
    if (fieldName === 'MAX_VALUE') return primInt(2147483647);
    if (fieldName === 'MIN_VALUE') return primInt(-2147483648);
  }
  if (className === 'Long') {
    if (fieldName === 'MAX_VALUE') return primLong(Number.MAX_SAFE_INTEGER);
    if (fieldName === 'MIN_VALUE') return primLong(Number.MIN_SAFE_INTEGER);
  }
  if (className === 'Double') {
    if (fieldName === 'MAX_VALUE') return primDouble(Number.MAX_VALUE);
    if (fieldName === 'MIN_VALUE') return primDouble(Number.MIN_VALUE);
    if (fieldName === 'NaN') return primDouble(NaN);
    if (fieldName === 'POSITIVE_INFINITY') return primDouble(Infinity);
    if (fieldName === 'NEGATIVE_INFINITY') return primDouble(-Infinity);
  }
  if (className === 'System') {
    if (fieldName === 'out' || fieldName === 'err') {
      return refVal(`$sys:${fieldName}`, 'PrintStream');
    }
    if (fieldName === 'in') {
      return refVal('$sys:in', 'InputStream');
    }
  }
  void host;
  return undefined;
}

export function tryBuiltinStaticCall(
  host: VMHost,
  className: string,
  methodName: string,
  args: JavaValue[],
  loc?: SourceLocation,
): { handled: boolean; value: JavaValue } {
  const num = (idx: number) => toNumeric(unboxIfNeeded(args[idx], host.heap));

  if (className === 'Math') {
    switch (methodName) {
      case 'abs': {
        const v = unboxIfNeeded(args[0], host.heap);
        const n = Math.abs(toNumeric(v));
        return { handled: true, value: v.kind === 'primitive' && v.type === 'int' ? primInt(n) : primDouble(n) };
      }
      case 'max': {
        const a = unboxIfNeeded(args[0], host.heap);
        const b = unboxIfNeeded(args[1], host.heap);
        const m = Math.max(toNumeric(a), toNumeric(b));
        const isInt = a.kind === 'primitive' && a.type === 'int' && b.kind === 'primitive' && b.type === 'int';
        return { handled: true, value: isInt ? primInt(m) : primDouble(m) };
      }
      case 'min': {
        const a = unboxIfNeeded(args[0], host.heap);
        const b = unboxIfNeeded(args[1], host.heap);
        const m = Math.min(toNumeric(a), toNumeric(b));
        const isInt = a.kind === 'primitive' && a.type === 'int' && b.kind === 'primitive' && b.type === 'int';
        return { handled: true, value: isInt ? primInt(m) : primDouble(m) };
      }
      case 'pow':
        return { handled: true, value: primDouble(Math.pow(num(0), num(1))) };
      case 'sqrt':
        return { handled: true, value: primDouble(Math.sqrt(num(0))) };
      case 'cbrt':
        return { handled: true, value: primDouble(Math.cbrt(num(0))) };
      case 'floor':
        return { handled: true, value: primDouble(Math.floor(num(0))) };
      case 'ceil':
        return { handled: true, value: primDouble(Math.ceil(num(0))) };
      case 'round':
        return { handled: true, value: primLong(Math.round(num(0))) };
      case 'log':
        return { handled: true, value: primDouble(Math.log(num(0))) };
      case 'log10':
        return { handled: true, value: primDouble(Math.log10(num(0))) };
      case 'exp':
        return { handled: true, value: primDouble(Math.exp(num(0))) };
      case 'sin':
        return { handled: true, value: primDouble(Math.sin(num(0))) };
      case 'cos':
        return { handled: true, value: primDouble(Math.cos(num(0))) };
      case 'tan':
        return { handled: true, value: primDouble(Math.tan(num(0))) };
      case 'random':
        return { handled: true, value: primDouble(Math.random()) };
    }
  }

  if (className === 'Integer') {
    switch (methodName) {
      case 'parseInt': {
        const s = valueToJavaString(args[0], host.heap).trim();
        const radix = args[1] ? Math.trunc(num(1)) : 10;
        const n = parseInt(s, radix);
        if (Number.isNaN(n)) host.throwRuntimeException('NumberFormatException', `For input string: "${s}"`, loc);
        return { handled: true, value: primInt(n) };
      }
      case 'valueOf': {
        const n = args[0].kind === 'ref' && host.heap[args[0].heapId]?.kind === 'string'
          ? parseInt(valueToJavaString(args[0], host.heap).trim(), 10)
          : Math.trunc(num(0));
        return { handled: true, value: primInt(n) };
      }
      case 'toString':
        return { handled: true, value: refVal(host.internString(String(Math.trunc(num(0)))), 'String') };
      case 'toBinaryString':
        return { handled: true, value: refVal(host.internString((Math.trunc(num(0)) >>> 0).toString(2)), 'String') };
      case 'compare': {
        const a = Math.trunc(num(0));
        const b = Math.trunc(num(1));
        return { handled: true, value: primInt(a < b ? -1 : a > b ? 1 : 0) };
      }
    }
  }

  if (className === 'Double') {
    switch (methodName) {
      case 'parseDouble': {
        const s = valueToJavaString(args[0], host.heap).trim();
        const n = parseFloat(s);
        if (Number.isNaN(n)) host.throwRuntimeException('NumberFormatException', `For input string: "${s}"`, loc);
        return { handled: true, value: primDouble(n) };
      }
      case 'isNaN':
        return { handled: true, value: primBoolean(Number.isNaN(num(0))) };
      case 'valueOf':
        return { handled: true, value: primDouble(num(0)) };
    }
  }

  if (className === 'Character') {
    const ch = String(unboxIfNeeded(args[0], host.heap).kind === 'primitive' ? (unboxIfNeeded(args[0], host.heap) as any).value : '');
    switch (methodName) {
      case 'isDigit':
        return { handled: true, value: primBoolean(/^[0-9]$/.test(ch)) };
      case 'isLetter':
        return { handled: true, value: primBoolean(/^[a-zA-Z]$/.test(ch)) };
      case 'isLetterOrDigit':
        return { handled: true, value: primBoolean(/^[a-zA-Z0-9]$/.test(ch)) };
      case 'isWhitespace':
        return { handled: true, value: primBoolean(/^\s$/.test(ch)) };
      case 'toLowerCase':
        return { handled: true, value: primChar(ch.toLowerCase()) };
      case 'toUpperCase':
        return { handled: true, value: primChar(ch.toUpperCase()) };
    }
  }

  if (className === 'Boolean') {
    if (methodName === 'parseBoolean') {
      return { handled: true, value: primBoolean(valueToJavaString(args[0], host.heap).toLowerCase() === 'true') };
    }
  }

  if (className === 'String') {
    if (methodName === 'valueOf') {
      return { handled: true, value: refVal(host.internString(valueToJavaString(args[0], host.heap)), 'String') };
    }
    if (methodName === 'format') {
      const fmt = valueToJavaString(args[0], host.heap);
      return { handled: true, value: refVal(host.internString(formatPrintf(fmt, args.slice(1), host.heap)), 'String') };
    }
    if (methodName === 'join') {
      const delim = valueToJavaString(args[0], host.heap);
      const parts = args.slice(1).flatMap((a) => {
        if (a.kind === 'ref' && host.heap[a.heapId]?.elements) {
          return host.heap[a.heapId].elements!.map((el) => valueToJavaString(el, host.heap));
        }
        return [valueToJavaString(a, host.heap)];
      });
      return { handled: true, value: refVal(host.internString(parts.join(delim)), 'String') };
    }
  }

  if (className === 'Arrays') {
    const getArr = (idx: number): HeapObject => {
      const v = args[idx];
      if (!v || v.kind !== 'ref') host.throwRuntimeException('NullPointerException', 'Array is null', loc);
      const obj = host.heap[v.heapId];
      if (!obj || obj.kind !== 'array') host.throwRuntimeException('IllegalArgumentException', 'Expected array', loc);
      return obj;
    };

    switch (methodName) {
      case 'toString': {
        if (args[0]?.kind === 'null') return { handled: true, value: refVal(host.internString('null'), 'String') };
        const arr = getArr(0);
        const s = `[${(arr.elements ?? []).map((e) => valueToJavaString(e, host.heap)).join(', ')}]`;
        return { handled: true, value: refVal(host.internString(s), 'String') };
      }
      case 'deepToString': {
        const formatDeep = (val: JavaValue): string => {
          if (val.kind === 'ref' && host.heap[val.heapId]?.kind === 'array') {
            return `[${(host.heap[val.heapId].elements ?? []).map(formatDeep).join(', ')}]`;
          }
          return valueToJavaString(val, host.heap);
        };
        return { handled: true, value: refVal(host.internString(formatDeep(args[0])), 'String') };
      }
      case 'sort': {
        const arr = getArr(0);
        const cmp = args[1];
        if (cmp && cmp.kind === 'ref' && host.heap[cmp.heapId]?.kind === 'lambda') {
          arr.elements?.sort((a, b) => Math.trunc(toNumeric(unboxIfNeeded(host.callCallable(cmp, [a, b], loc), host.heap))));
        } else {
          arr.elements?.sort((a, b) => compareJavaValues(a, b, host.heap));
        }
        host.markHeapModified(arr.id);
        host.emitStep('array-write', `Arrays.sort(${arr.id})`, `Sorted ${arr.className} ${arr.id}`, loc);
        return { handled: true, value: voidVal() };
      }
      case 'fill': {
        const arr = getArr(0);
        const val = args[1];
        if (arr.elements) {
          for (let i = 0; i < arr.elements.length; i++) arr.elements[i] = val;
        }
        host.markHeapModified(arr.id);
        host.emitStep('array-write', `Arrays.fill(${arr.id})`, `Filled ${arr.id} with ${formatJavaValue(val, host.heap)}`, loc);
        return { handled: true, value: voidVal() };
      }
      case 'copyOf': {
        const arr = getArr(0);
        const newLen = Math.max(0, Math.trunc(num(1)));
        const copy: JavaValue[] = [];
        const src = arr.elements ?? [];
        for (let i = 0; i < newLen; i++) {
          copy.push(i < src.length ? src[i] : primInt(0));
        }
        const id = host.allocHeapObject({
          kind: 'array',
          className: arr.className,
          elementType: arr.elementType,
          elements: copy,
        });
        return { handled: true, value: refVal(id, arr.className) };
      }
      case 'copyOfRange': {
        const arr = getArr(0);
        const from = Math.trunc(num(1));
        const to = Math.trunc(num(2));
        const copy = (arr.elements ?? []).slice(from, to);
        const id = host.allocHeapObject({
          kind: 'array',
          className: arr.className,
          elementType: arr.elementType,
          elements: copy,
        });
        return { handled: true, value: refVal(id, arr.className) };
      }
      case 'binarySearch': {
        const arr = getArr(0);
        const key = args[1];
        const els = arr.elements ?? [];
        let lo = 0;
        let hi = els.length - 1;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const c = compareJavaValues(els[mid], key, host.heap);
          if (c < 0) lo = mid + 1;
          else if (c > 0) hi = mid - 1;
          else return { handled: true, value: primInt(mid) };
        }
        return { handled: true, value: primInt(-(lo + 1)) };
      }
      case 'equals': {
        if (args[0].kind === 'null' && args[1].kind === 'null') return { handled: true, value: primBoolean(true) };
        if (args[0].kind !== 'ref' || args[1].kind !== 'ref') return { handled: true, value: primBoolean(false) };
        const a = host.heap[args[0].heapId]?.elements ?? [];
        const b = host.heap[args[1].heapId]?.elements ?? [];
        if (a.length !== b.length) return { handled: true, value: primBoolean(false) };
        return { handled: true, value: primBoolean(a.every((x, i) => javaValuesEqual(x, b[i], host.heap))) };
      }
      case 'asList': {
        const elements =
          args.length === 1 && args[0].kind === 'ref' && host.heap[args[0].heapId]?.kind === 'array'
            ? [...(host.heap[args[0].heapId].elements ?? [])]
            : [...args];
        const id = host.allocHeapObject({
          kind: 'list',
          className: 'List',
          elements,
        });
        return { handled: true, value: refVal(id, 'List') };
      }
    }
  }

  if (className === 'Collections') {
    const getList = (idx: number): HeapObject => {
      const v = args[idx];
      if (!v || v.kind !== 'ref') host.throwRuntimeException('NullPointerException', 'Collection is null', loc);
      const obj = host.heap[v.heapId];
      if (!obj || !obj.elements) host.throwRuntimeException('IllegalArgumentException', 'Expected list/collection', loc);
      return obj;
    };
    switch (methodName) {
      case 'sort': {
        const list = getList(0);
        const cmp = args[1];
        if (cmp && cmp.kind === 'ref' && host.heap[cmp.heapId]?.kind === 'lambda') {
          list.elements?.sort((a, b) => Math.trunc(toNumeric(unboxIfNeeded(host.callCallable(cmp, [a, b], loc), host.heap))));
        } else {
          list.elements?.sort((a, b) => compareJavaValues(a, b, host.heap));
        }
        host.markHeapModified(list.id);
        host.emitStep('field-write', `Collections.sort(${list.id})`, `Sorted ${list.className} ${list.id}`, loc);
        return { handled: true, value: voidVal() };
      }
      case 'reverse': {
        const list = getList(0);
        list.elements?.reverse();
        host.markHeapModified(list.id);
        host.emitStep('field-write', `Collections.reverse(${list.id})`, `Reversed ${list.className} ${list.id}`, loc);
        return { handled: true, value: voidVal() };
      }
      case 'swap': {
        const list = getList(0);
        const i = Math.trunc(num(1));
        const j = Math.trunc(num(2));
        const els = list.elements!;
        const tmp = els[i];
        els[i] = els[j];
        els[j] = tmp;
        host.markHeapModified(list.id);
        return { handled: true, value: voidVal() };
      }
      case 'max': {
        const list = getList(0);
        const els = list.elements ?? [];
        if (els.length === 0) host.throwRuntimeException('NoSuchElementException', 'Collection is empty', loc);
        let best = els[0];
        for (let i = 1; i < els.length; i++) {
          if (compareJavaValues(els[i], best, host.heap) > 0) best = els[i];
        }
        return { handled: true, value: best };
      }
      case 'min': {
        const list = getList(0);
        const els = list.elements ?? [];
        if (els.length === 0) host.throwRuntimeException('NoSuchElementException', 'Collection is empty', loc);
        let best = els[0];
        for (let i = 1; i < els.length; i++) {
          if (compareJavaValues(els[i], best, host.heap) < 0) best = els[i];
        }
        return { handled: true, value: best };
      }
      case 'fill': {
        const list = getList(0);
        const v = args[1];
        if (list.elements) {
          for (let i = 0; i < list.elements.length; i++) list.elements[i] = v;
        }
        host.markHeapModified(list.id);
        return { handled: true, value: voidVal() };
      }
    }
  }

  if (className === 'List' && methodName === 'of') {
    const id = host.allocHeapObject({ kind: 'list', className: 'List', elements: [...args] });
    return { handled: true, value: refVal(id, 'List') };
  }

  if (className === 'Set' && methodName === 'of') {
    const els: JavaValue[] = [];
    for (const a of args) {
      if (!els.some((x) => javaValuesEqual(x, a, host.heap))) els.push(a);
    }
    const id = host.allocHeapObject({ kind: 'set', className: 'Set', elements: els });
    return { handled: true, value: refVal(id, 'Set') };
  }

  if (className === 'Map' && methodName === 'of') {
    const entries: Array<{ key: JavaValue; value: JavaValue }> = [];
    for (let i = 0; i + 1 < args.length; i += 2) {
      entries.push({ key: args[i], value: args[i + 1] });
    }
    const id = host.allocHeapObject({ kind: 'map', className: 'Map', entries });
    return { handled: true, value: refVal(id, 'Map') };
  }

  if (className === 'Objects') {
    if (methodName === 'equals') {
      return { handled: true, value: primBoolean(javaValuesEqual(args[0], args[1], host.heap)) };
    }
    if (methodName === 'requireNonNull') {
      if (args[0].kind === 'null') host.throwRuntimeException('NullPointerException', args[1] ? valueToJavaString(args[1], host.heap) : 'null', loc);
      return { handled: true, value: args[0] };
    }
  }

  return { handled: false, value: voidVal() };
}

export function tryBuiltinInstanceCall(
  host: VMHost,
  targetVal: JavaValue,
  methodName: string,
  args: JavaValue[],
  loc?: SourceLocation,
): { handled: boolean; value: JavaValue } {
  if (targetVal.kind !== 'ref') return { handled: false, value: voidVal() };

  // System.out / System.err
  if (targetVal.heapId === '$sys:out' || targetVal.heapId === '$sys:err') {
    const stream = targetVal.heapId === '$sys:err' ? 'err' : 'out';
    if (methodName === 'println') {
      const text = args.length > 0 ? valueToJavaString(args[0], host.heap) : '';
      host.writeOutput(text, true, stream, loc);
      return { handled: true, value: voidVal() };
    }
    if (methodName === 'print') {
      const text = args.length > 0 ? valueToJavaString(args[0], host.heap) : '';
      host.writeOutput(text, false, stream, loc);
      return { handled: true, value: voidVal() };
    }
    if (methodName === 'printf') {
      const fmt = valueToJavaString(args[0] ?? nullVal(), host.heap);
      const formatted = formatPrintf(fmt, args.slice(1), host.heap);
      host.writeOutput(formatted, false, stream, loc);
      return { handled: true, value: targetVal };
    }
  }

  const obj = host.heap[targetVal.heapId];
  if (!obj) return { handled: false, value: voidVal() };

  const num = (idx: number) => Math.trunc(toNumeric(unboxIfNeeded(args[idx], host.heap)));

  // Scanner methods
  if (obj.kind === 'scanner') {
    switch (methodName) {
      case 'next':
      case 'nextLine':
      case 'nextInt':
      case 'nextLong':
      case 'nextDouble':
      case 'nextFloat':
      case 'nextShort':
      case 'nextByte':
      case 'nextBoolean':
      case 'hasNext':
      case 'hasNextLine':
      case 'hasNextInt':
      case 'hasNextLong':
      case 'hasNextDouble':
      case 'hasNextBoolean':
        return { handled: true, value: host.readScanner(obj.id, methodName, loc) };
      case 'useDelimiter':
        if (args[0]) {
          host.setScannerDelimiter(obj.id, valueToJavaString(args[0], host.heap));
        }
        return { handled: true, value: targetVal };
      case 'close':
        host.closeScanner(obj.id);
        return { handled: true, value: voidVal() };
      case 'toString':
        return { handled: true, value: refVal(host.allocString(`java.util.Scanner[${obj.scannerState?.source ?? 'System.in'}]`), 'String') };
    }
  }

  // String methods
  if (obj.kind === 'string') {
    const s = obj.stringValue ?? '';
    switch (methodName) {
      case 'length':
        return { handled: true, value: primInt(s.length) };
      case 'isEmpty':
        return { handled: true, value: primBoolean(s.length === 0) };
      case 'isBlank':
        return { handled: true, value: primBoolean(s.trim().length === 0) };
      case 'charAt': {
        const idx = num(0);
        if (idx < 0 || idx >= s.length) {
          host.throwRuntimeException('StringIndexOutOfBoundsException', `Index ${idx} out of bounds for length ${s.length}`, loc);
        }
        return { handled: true, value: primChar(s.charAt(idx)) };
      }
      case 'substring': {
        const start = num(0);
        const end = args.length > 1 ? num(1) : s.length;
        if (start < 0 || end > s.length || start > end) {
          host.throwRuntimeException('StringIndexOutOfBoundsException', `Range [${start}, ${end}) out of bounds`, loc);
        }
        return { handled: true, value: refVal(host.allocString(s.slice(start, end)), 'String') };
      }
      case 'indexOf': {
        const needle = valueToJavaString(args[0], host.heap);
        const from = args.length > 1 ? num(1) : 0;
        return { handled: true, value: primInt(s.indexOf(needle, from)) };
      }
      case 'lastIndexOf': {
        const needle = valueToJavaString(args[0], host.heap);
        return { handled: true, value: primInt(s.lastIndexOf(needle)) };
      }
      case 'contains':
        return { handled: true, value: primBoolean(s.includes(valueToJavaString(args[0], host.heap))) };
      case 'startsWith':
        return { handled: true, value: primBoolean(s.startsWith(valueToJavaString(args[0], host.heap))) };
      case 'endsWith':
        return { handled: true, value: primBoolean(s.endsWith(valueToJavaString(args[0], host.heap))) };
      case 'equals':
        return {
          handled: true,
          value: primBoolean(
            args[0]?.kind === 'ref' &&
              host.heap[args[0].heapId]?.kind === 'string' &&
              host.heap[args[0].heapId].stringValue === s,
          ),
        };
      case 'equalsIgnoreCase':
        return {
          handled: true,
          value: primBoolean(
            args[0]?.kind === 'ref' &&
              host.heap[args[0].heapId]?.kind === 'string' &&
              (host.heap[args[0].heapId].stringValue ?? '').toLowerCase() === s.toLowerCase(),
          ),
        };
      case 'compareTo': {
        const other = valueToJavaString(args[0], host.heap);
        return { handled: true, value: primInt(s < other ? -1 : s > other ? 1 : 0) };
      }
      case 'toUpperCase':
        return { handled: true, value: refVal(host.allocString(s.toUpperCase()), 'String') };
      case 'toLowerCase':
        return { handled: true, value: refVal(host.allocString(s.toLowerCase()), 'String') };
      case 'trim':
      case 'strip':
        return { handled: true, value: refVal(host.allocString(s.trim()), 'String') };
      case 'replace': {
        const a = valueToJavaString(args[0], host.heap);
        const b = valueToJavaString(args[1], host.heap);
        return { handled: true, value: refVal(host.allocString(s.split(a).join(b)), 'String') };
      }
      case 'replaceAll': {
        const re = new RegExp(valueToJavaString(args[0], host.heap), 'g');
        const rep = valueToJavaString(args[1], host.heap);
        return { handled: true, value: refVal(host.allocString(s.replace(re, rep)), 'String') };
      }
      case 'split': {
        const delim = valueToJavaString(args[0], host.heap);
        const parts = delim === '' ? [...s] : s.split(new RegExp(delim));
        const els = parts.map((p) => refVal(host.internString(p), 'String'));
        const id = host.allocHeapObject({
          kind: 'array',
          className: 'String[]',
          elementType: 'String',
          elements: els,
        });
        return { handled: true, value: refVal(id, 'String[]') };
      }
      case 'toCharArray': {
        const els = [...s].map((ch) => primChar(ch));
        const id = host.allocHeapObject({
          kind: 'array',
          className: 'char[]',
          elementType: 'char',
          elements: els,
        });
        return { handled: true, value: refVal(id, 'char[]') };
      }
      case 'repeat':
        return { handled: true, value: refVal(host.allocString(s.repeat(Math.max(0, num(0)))), 'String') };
      case 'concat':
        return { handled: true, value: refVal(host.allocString(s + valueToJavaString(args[0], host.heap)), 'String') };
      case 'toString':
        return { handled: true, value: targetVal };
    }
  }

  // StringBuilder / StringBuffer
  if (obj.kind === 'builder') {
    const s = obj.stringValue ?? '';
    switch (methodName) {
      case 'append': {
        obj.stringValue = s + valueToJavaString(args[0], host.heap);
        host.markHeapModified(obj.id);
        host.emitStep('field-write', `${obj.className}.append`, `${obj.id} -> "${obj.stringValue}"`, loc);
        return { handled: true, value: targetVal };
      }
      case 'insert': {
        const off = num(0);
        const ins = valueToJavaString(args[1], host.heap);
        obj.stringValue = s.slice(0, off) + ins + s.slice(off);
        host.markHeapModified(obj.id);
        host.emitStep('field-write', `${obj.className}.insert`, `${obj.id} -> "${obj.stringValue}"`, loc);
        return { handled: true, value: targetVal };
      }
      case 'delete': {
        const start = num(0);
        const end = num(1);
        obj.stringValue = s.slice(0, start) + s.slice(end);
        host.markHeapModified(obj.id);
        return { handled: true, value: targetVal };
      }
      case 'deleteCharAt': {
        const idx = num(0);
        obj.stringValue = s.slice(0, idx) + s.slice(idx + 1);
        host.markHeapModified(obj.id);
        return { handled: true, value: targetVal };
      }
      case 'reverse': {
        obj.stringValue = [...s].reverse().join('');
        host.markHeapModified(obj.id);
        host.emitStep('field-write', `${obj.className}.reverse`, `${obj.id} -> "${obj.stringValue}"`, loc);
        return { handled: true, value: targetVal };
      }
      case 'charAt':
        return { handled: true, value: primChar(s.charAt(num(0))) };
      case 'setCharAt': {
        const idx = num(0);
        const ch = valueToJavaString(args[1], host.heap).charAt(0);
        obj.stringValue = s.slice(0, idx) + ch + s.slice(idx + 1);
        host.markHeapModified(obj.id);
        return { handled: true, value: voidVal() };
      }
      case 'length':
        return { handled: true, value: primInt(s.length) };
      case 'toString':
        return { handled: true, value: refVal(host.allocString(s), 'String') };
    }
  }

  // Array.clone()
  if (obj.kind === 'array' && methodName === 'clone') {
    const id = host.allocHeapObject({
      kind: 'array',
      className: obj.className,
      elementType: obj.elementType,
      elements: [...(obj.elements ?? [])],
    });
    return { handled: true, value: refVal(id, obj.className) };
  }

  // List / Stack / Queue / Set
  if (obj.kind === 'list' || obj.kind === 'stack' || obj.kind === 'queue' || obj.kind === 'set') {
    const els = obj.elements ?? (obj.elements = []);
    switch (methodName) {
      case 'size':
        return { handled: true, value: primInt(els.length) };
      case 'isEmpty':
      case 'empty':
        return { handled: true, value: primBoolean(els.length === 0) };
      case 'clear':
        els.length = 0;
        host.markHeapModified(obj.id);
        host.emitStep('field-write', `${obj.className}.clear()`, `Cleared ${obj.id}`, loc);
        return { handled: true, value: voidVal() };
      case 'contains':
        return { handled: true, value: primBoolean(els.some((el) => javaValuesEqual(el, args[0], host.heap))) };
      case 'indexOf':
        return { handled: true, value: primInt(els.findIndex((el) => javaValuesEqual(el, args[0], host.heap))) };
      case 'add': {
        if (obj.kind === 'set') {
          if (els.some((el) => javaValuesEqual(el, args[0], host.heap))) {
            return { handled: true, value: primBoolean(false) };
          }
          els.push(args[0]);
          host.markHeapModified(obj.id);
          host.emitStep('field-write', `${obj.className}.add`, `Added ${formatJavaValue(args[0], host.heap)} to ${obj.id}`, loc);
          return { handled: true, value: primBoolean(true) };
        }
        if (args.length === 2 && obj.kind !== 'queue') {
          const idx = num(0);
          if (idx < 0 || idx > els.length) host.throwRuntimeException('IndexOutOfBoundsException', `Index ${idx}`, loc);
          els.splice(idx, 0, args[1]);
          host.markHeapModified(obj.id);
          host.emitStep('field-write', `${obj.className}.add(${idx})`, `Inserted into ${obj.id}`, loc);
          return { handled: true, value: voidVal() };
        }
        els.push(args[0]);
        sortPriorityQueueElements(host, obj, els, loc);
        host.markHeapModified(obj.id);
        host.emitStep('field-write', `${obj.className}.add`, `Added ${formatJavaValue(args[0], host.heap)} to ${obj.id}`, loc);
        return { handled: true, value: primBoolean(true) };
      }
      case 'addAll': {
        if (args.length === 2 && obj.kind !== 'queue' && obj.kind !== 'set') {
          const idx = num(0);
          if (idx < 0 || idx > els.length) {
            host.throwRuntimeException('IndexOutOfBoundsException', `Index ${idx}`, loc);
          }
          const incoming = extractCollectionElements(host, args[1], loc);
          els.splice(idx, 0, ...incoming);
          if (incoming.length > 0) {
            host.markHeapModified(obj.id);
            host.emitStep(
              'field-write',
              `${obj.className}.addAll(${idx})`,
              `Inserted ${incoming.length} item(s) into ${obj.id}`,
              loc,
            );
          }
          return { handled: true, value: primBoolean(incoming.length > 0) };
        }
        const incoming = extractCollectionElements(host, args[0], loc);
        let changed = false;
        if (obj.kind === 'set') {
          for (const item of incoming) {
            if (!els.some((el) => javaValuesEqual(el, item, host.heap))) {
              els.push(item);
              changed = true;
            }
          }
        } else if (incoming.length > 0) {
          els.push(...incoming);
          sortPriorityQueueElements(host, obj, els, loc);
          changed = true;
        }
        if (changed) {
          host.markHeapModified(obj.id);
          host.emitStep(
            'field-write',
            `${obj.className}.addAll`,
            `Added ${incoming.length} item(s) to ${obj.id}`,
            loc,
          );
        }
        return { handled: true, value: primBoolean(changed) };
      }
      case 'containsAll': {
        const incoming = extractCollectionElements(host, args[0], loc);
        return {
          handled: true,
          value: primBoolean(
            incoming.every((item) => els.some((el) => javaValuesEqual(el, item, host.heap))),
          ),
        };
      }
      case 'removeAll': {
        const incoming = extractCollectionElements(host, args[0], loc);
        const beforeLen = els.length;
        const kept = els.filter((el) => !incoming.some((rem) => javaValuesEqual(el, rem, host.heap)));
        if (kept.length !== beforeLen) {
          els.length = 0;
          els.push(...kept);
          sortPriorityQueueElements(host, obj, els, loc);
          host.markHeapModified(obj.id);
          host.emitStep('field-write', `${obj.className}.removeAll`, `Updated ${obj.id}`, loc);
          return { handled: true, value: primBoolean(true) };
        }
        return { handled: true, value: primBoolean(false) };
      }
      case 'retainAll': {
        const incoming = extractCollectionElements(host, args[0], loc);
        const beforeLen = els.length;
        const kept = els.filter((el) => incoming.some((keep) => javaValuesEqual(el, keep, host.heap)));
        if (kept.length !== beforeLen) {
          els.length = 0;
          els.push(...kept);
          sortPriorityQueueElements(host, obj, els, loc);
          host.markHeapModified(obj.id);
          host.emitStep('field-write', `${obj.className}.retainAll`, `Updated ${obj.id}`, loc);
          return { handled: true, value: primBoolean(true) };
        }
        return { handled: true, value: primBoolean(false) };
      }
      case 'addFirst':
        els.unshift(args[0]);
        host.markHeapModified(obj.id);
        return { handled: true, value: voidVal() };
      case 'addLast':
      case 'offer':
        els.push(args[0]);
        sortPriorityQueueElements(host, obj, els, loc);
        host.markHeapModified(obj.id);
        host.emitStep('field-write', `${obj.className}.${methodName}`, `Added ${formatJavaValue(args[0], host.heap)} to ${obj.id}`, loc);
        return { handled: true, value: methodName === 'offer' ? primBoolean(true) : voidVal() };
      case 'push':
        if (obj.kind === 'stack') {
          els.push(args[0]);
        } else {
          els.unshift(args[0]);
        }
        host.markHeapModified(obj.id);
        host.emitStep('field-write', `${obj.className}.push`, `Pushed ${formatJavaValue(args[0], host.heap)} onto ${obj.id}`, loc);
        return { handled: true, value: obj.kind === 'stack' ? args[0] : voidVal() };
      case 'pop': {
        if (els.length === 0) host.throwRuntimeException('NoSuchElementException', `${obj.className} is empty`, loc);
        const popped = obj.kind === 'stack' ? els.pop()! : els.shift()!;
        host.markHeapModified(obj.id);
        host.emitStep('field-write', `${obj.className}.pop`, `Popped ${formatJavaValue(popped, host.heap)} from ${obj.id}`, loc);
        return { handled: true, value: popped };
      }
      case 'poll':
      case 'removeFirst': {
        if (els.length === 0) {
          if (methodName === 'poll') return { handled: true, value: nullVal() };
          host.throwRuntimeException('NoSuchElementException', `${obj.className} is empty`, loc);
        }
        const first = els.shift()!;
        host.markHeapModified(obj.id);
        host.emitStep('field-write', `${obj.className}.${methodName}`, `Removed ${formatJavaValue(first, host.heap)} from ${obj.id}`, loc);
        return { handled: true, value: first };
      }
      case 'removeLast': {
        if (els.length === 0) host.throwRuntimeException('NoSuchElementException', `${obj.className} is empty`, loc);
        const last = els.pop()!;
        host.markHeapModified(obj.id);
        return { handled: true, value: last };
      }
      case 'peek':
        if (els.length === 0) return { handled: true, value: nullVal() };
        return { handled: true, value: obj.kind === 'stack' ? els[els.length - 1] : els[0] };
      case 'getFirst':
        if (els.length === 0) host.throwRuntimeException('NoSuchElementException', `${obj.className} is empty`, loc);
        return { handled: true, value: els[0] };
      case 'getLast':
        if (els.length === 0) host.throwRuntimeException('NoSuchElementException', `${obj.className} is empty`, loc);
        return { handled: true, value: els[els.length - 1] };
      case 'get': {
        const idx = num(0);
        if (idx < 0 || idx >= els.length) host.throwRuntimeException('IndexOutOfBoundsException', `Index ${idx} out of bounds for length ${els.length}`, loc);
        return { handled: true, value: els[idx] };
      }
      case 'set': {
        const idx = num(0);
        if (idx < 0 || idx >= els.length) host.throwRuntimeException('IndexOutOfBoundsException', `Index ${idx}`, loc);
        const prev = els[idx];
        els[idx] = args[1];
        host.markHeapModified(obj.id);
        host.emitStep('field-write', `${obj.className}.set(${idx})`, `Updated ${obj.id}[${idx}] = ${formatJavaValue(args[1], host.heap)}`, loc);
        return { handled: true, value: prev };
      }
      case 'remove': {
        if (args.length === 0) {
          if (els.length === 0) host.throwRuntimeException('NoSuchElementException', 'Empty queue', loc);
          const rem = els.shift()!;
          host.markHeapModified(obj.id);
          return { handled: true, value: rem };
        }
        if (obj.kind !== 'set' && args[0].kind === 'primitive' && args[0].type === 'int') {
          const idx = num(0);
          if (idx < 0 || idx >= els.length) host.throwRuntimeException('IndexOutOfBoundsException', `Index ${idx}`, loc);
          const [rem] = els.splice(idx, 1);
          host.markHeapModified(obj.id);
          host.emitStep('field-write', `${obj.className}.remove(${idx})`, `Removed index ${idx} from ${obj.id}`, loc);
          return { handled: true, value: rem };
        }
        const pos = els.findIndex((el) => javaValuesEqual(el, args[0], host.heap));
        if (pos >= 0) {
          els.splice(pos, 1);
          host.markHeapModified(obj.id);
          return { handled: true, value: primBoolean(true) };
        }
        return { handled: true, value: primBoolean(false) };
      }
      case 'sort': {
        const cmp = args[0];
        if (cmp && cmp.kind === 'ref' && host.heap[cmp.heapId]?.kind === 'lambda') {
          els.sort((a, b) => Math.trunc(toNumeric(unboxIfNeeded(host.callCallable(cmp, [a, b], loc), host.heap))));
        } else {
          els.sort((a, b) => compareJavaValues(a, b, host.heap));
        }
        host.markHeapModified(obj.id);
        return { handled: true, value: voidVal() };
      }
      case 'forEach': {
        const fn = args[0];
        for (const el of [...els]) {
          host.callCallable(fn, [el], loc);
        }
        return { handled: true, value: voidVal() };
      }
      case 'subList': {
        const sub = els.slice(num(0), num(1));
        const id = host.allocHeapObject({ kind: 'list', className: 'List', elements: sub });
        return { handled: true, value: refVal(id, 'List') };
      }
      case 'toArray': {
        const id = host.allocHeapObject({ kind: 'array', className: 'Object[]', elementType: 'Object', elements: [...els] });
        return { handled: true, value: refVal(id, 'Object[]') };
      }
      case 'toString':
        return { handled: true, value: refVal(host.allocString(valueToJavaString(targetVal, host.heap)), 'String') };
    }
  }

  // Map
  if (obj.kind === 'map') {
    const entries = obj.entries ?? (obj.entries = []);
    const findEntry = (key: JavaValue) => entries.find((e) => javaValuesEqual(e.key, key, host.heap));
    switch (methodName) {
      case 'put': {
        const existing = findEntry(args[0]);
        if (existing) {
          const prev = existing.value;
          existing.value = args[1];
          host.markHeapModified(obj.id);
          host.emitStep('field-write', `${obj.className}.put`, `Updated ${formatJavaValue(args[0], host.heap)} in ${obj.id}`, loc);
          return { handled: true, value: prev };
        }
        entries.push({ key: args[0], value: args[1] });
        host.markHeapModified(obj.id);
        host.emitStep('field-write', `${obj.className}.put`, `Put ${formatJavaValue(args[0], host.heap)} -> ${formatJavaValue(args[1], host.heap)} in ${obj.id}`, loc);
        return { handled: true, value: nullVal() };
      }
      case 'putIfAbsent': {
        const existing = findEntry(args[0]);
        if (existing) return { handled: true, value: existing.value };
        entries.push({ key: args[0], value: args[1] });
        host.markHeapModified(obj.id);
        return { handled: true, value: nullVal() };
      }
      case 'putAll': {
        const other = args[0];
        if (!other || other.kind === 'null') {
          host.throwRuntimeException('NullPointerException', 'Map cannot be null', loc);
        }
        const srcObj = other.kind === 'ref' ? host.heap[other.heapId] : undefined;
        if (srcObj?.kind === 'map' && srcObj.entries) {
          for (const e of srcObj.entries) {
            const existing = findEntry(e.key);
            if (existing) existing.value = e.value;
            else entries.push({ key: e.key, value: e.value });
          }
          host.markHeapModified(obj.id);
        }
        return { handled: true, value: voidVal() };
      }
      case 'get': {
        const existing = findEntry(args[0]);
        return { handled: true, value: existing ? existing.value : nullVal() };
      }
      case 'getOrDefault': {
        const existing = findEntry(args[0]);
        return { handled: true, value: existing ? existing.value : args[1] };
      }
      case 'containsKey':
        return { handled: true, value: primBoolean(Boolean(findEntry(args[0]))) };
      case 'containsValue':
        return { handled: true, value: primBoolean(entries.some((e) => javaValuesEqual(e.value, args[0], host.heap))) };
      case 'remove': {
        const idx = entries.findIndex((e) => javaValuesEqual(e.key, args[0], host.heap));
        if (idx >= 0) {
          const [rem] = entries.splice(idx, 1);
          host.markHeapModified(obj.id);
          return { handled: true, value: rem.value };
        }
        return { handled: true, value: nullVal() };
      }
      case 'size':
        return { handled: true, value: primInt(entries.length) };
      case 'isEmpty':
        return { handled: true, value: primBoolean(entries.length === 0) };
      case 'clear':
        entries.length = 0;
        host.markHeapModified(obj.id);
        return { handled: true, value: voidVal() };
      case 'keySet': {
        const id = host.allocHeapObject({ kind: 'set', className: 'Set', elements: entries.map((e) => e.key) });
        return { handled: true, value: refVal(id, 'Set') };
      }
      case 'values': {
        const id = host.allocHeapObject({ kind: 'list', className: 'List', elements: entries.map((e) => e.value) });
        return { handled: true, value: refVal(id, 'List') };
      }
      case 'forEach': {
        const fn = args[0];
        for (const e of [...entries]) {
          host.callCallable(fn, [e.key, e.value], loc);
        }
        return { handled: true, value: voidVal() };
      }
      case 'toString':
        return { handled: true, value: refVal(host.allocString(valueToJavaString(targetVal, host.heap)), 'String') };
    }
  }

  // Wrapper objects & Exception methods & fallback Object methods
  if (obj.className === 'Integer' || obj.className === 'Double' || obj.className === 'Long' || obj.className === 'Boolean' || obj.className === 'Character') {
    if (methodName === 'intValue') return { handled: true, value: primInt(toNumeric(obj.fields!.value.value)) };
    if (methodName === 'doubleValue') return { handled: true, value: primDouble(toNumeric(obj.fields!.value.value)) };
    if (methodName === 'equals') return { handled: true, value: primBoolean(javaValuesEqual(targetVal, args[0], host.heap)) };
    if (methodName === 'toString') return { handled: true, value: refVal(host.allocString(valueToJavaString(targetVal, host.heap)), 'String') };
  }

  if (isBuiltinExceptionClass(obj.className)) {
    if (methodName === 'getMessage') {
      return { handled: true, value: obj.fields?.message?.value ?? nullVal() };
    }
    if (methodName === 'toString') {
      const msg = obj.fields?.message?.value;
      const text = msg && msg.kind !== 'null'
        ? `${obj.className}: ${valueToJavaString(msg, host.heap)}`
        : obj.className;
      return { handled: true, value: refVal(host.allocString(text), 'String') };
    }
  }

  if (methodName === 'equals') {
    return { handled: true, value: primBoolean(args[0]?.kind === 'ref' && args[0].heapId === obj.id) };
  }
  if (methodName === 'hashCode') {
    return { handled: true, value: primInt(parseInt(obj.id.slice(1), 10) || 0) };
  }
  if (methodName === 'getClass') {
    return { handled: true, value: refVal(host.internString(`class ${obj.className}`), 'Class') };
  }
  if (methodName === 'name' && obj.kind === 'enum') {
    return { handled: true, value: refVal(host.internString(obj.enumConstant ?? ''), 'String') };
  }

  return { handled: false, value: voidVal() };
}
