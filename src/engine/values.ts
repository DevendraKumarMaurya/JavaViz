import type { JavaTypeRef } from './ast';
import type { HeapObject, JavaValue, PrimitiveTypeName } from './types';

export function primInt(n: number): JavaValue {
  return { kind: 'primitive', type: 'int', value: n | 0 };
}

export function primLong(n: number): JavaValue {
  return { kind: 'primitive', type: 'long', value: Math.trunc(n) };
}

export function primDouble(n: number): JavaValue {
  return { kind: 'primitive', type: 'double', value: n };
}

export function primFloat(n: number): JavaValue {
  return { kind: 'primitive', type: 'float', value: Math.fround(n) };
}

export function primShort(n: number): JavaValue {
  const v = (n << 16) >> 16;
  return { kind: 'primitive', type: 'short', value: v };
}

export function primByte(n: number): JavaValue {
  const v = (n << 24) >> 24;
  return { kind: 'primitive', type: 'byte', value: v };
}

export function primChar(ch: string | number): JavaValue {
  if (typeof ch === 'number') {
    const code = ((ch % 65536) + 65536) % 65536;
    return { kind: 'primitive', type: 'char', value: String.fromCharCode(code) };
  }
  return { kind: 'primitive', type: 'char', value: ch.charAt(0) || '\0' };
}

export function primBoolean(b: boolean): JavaValue {
  return { kind: 'primitive', type: 'boolean', value: Boolean(b) };
}

export function nullVal(): JavaValue {
  return { kind: 'null' };
}

export function voidVal(): JavaValue {
  return { kind: 'void' };
}

export function refVal(heapId: string, typeHint?: string): JavaValue {
  return { kind: 'ref', heapId, typeHint };
}

export function formatTypeRef(t: JavaTypeRef): string {
  const args = t.typeArgs && t.typeArgs.length > 0 ? `<${t.typeArgs.map(formatTypeRef).join(', ')}>` : '';
  return `${t.name}${args}${'[]'.repeat(t.dimensions)}`;
}

export function defaultValueForType(type: JavaTypeRef): JavaValue {
  if (type.dimensions > 0 || !type.isPrimitive) {
    return nullVal();
  }
  switch (type.name as PrimitiveTypeName) {
    case 'int':
      return primInt(0);
    case 'long':
      return primLong(0);
    case 'short':
      return primShort(0);
    case 'byte':
      return primByte(0);
    case 'double':
      return primDouble(0.0);
    case 'float':
      return primFloat(0.0);
    case 'char':
      return primChar(0);
    case 'boolean':
      return primBoolean(false);
    default:
      return nullVal();
  }
}

export function isNumericValue(v: JavaValue): boolean {
  return v.kind === 'primitive' && v.type !== 'boolean';
}

export function toNumeric(v: JavaValue): number {
  if (v.kind !== 'primitive') {
    throw new Error(`Expected numeric primitive, got ${v.kind}`);
  }
  if (v.type === 'char') {
    return String(v.value).charCodeAt(0);
  }
  if (typeof v.value === 'number') {
    return v.value;
  }
  throw new Error(`Cannot convert ${v.type} to number`);
}

export function toBoolean(v: JavaValue): boolean {
  if (v.kind === 'primitive' && v.type === 'boolean') {
    return Boolean(v.value);
  }
  throw new Error(`Expected boolean, got ${v.kind}`);
}

export function coerceToPrimitiveType(val: JavaValue, target: PrimitiveTypeName): JavaValue {
  if (target === 'boolean') {
    if (val.kind === 'primitive' && val.type === 'boolean') return val;
    throw new Error(`Cannot cast ${val.kind} to boolean`);
  }
  const num = toNumeric(val);
  switch (target) {
    case 'byte':
      return primByte(num);
    case 'short':
      return primShort(num);
    case 'char':
      return primChar(num);
    case 'int':
      return primInt(Math.trunc(num));
    case 'long':
      return primLong(num);
    case 'float':
      return primFloat(num);
    case 'double':
      return primDouble(num);
  }
}

export function promotedType(a: PrimitiveTypeName, b: PrimitiveTypeName): PrimitiveTypeName {
  if (a === 'double' || b === 'double') return 'double';
  if (a === 'float' || b === 'float') return 'float';
  if (a === 'long' || b === 'long') return 'long';
  return 'int';
}

export function unboxIfNeeded(val: JavaValue, heap: Record<string, HeapObject>): JavaValue {
  if (val.kind !== 'ref') return val;
  const obj = heap[val.heapId];
  if (!obj) return val;
  if (obj.className === 'Integer' && obj.fields?.value) return obj.fields.value.value;
  if (obj.className === 'Double' && obj.fields?.value) return obj.fields.value.value;
  if (obj.className === 'Long' && obj.fields?.value) return obj.fields.value.value;
  if (obj.className === 'Boolean' && obj.fields?.value) return obj.fields.value.value;
  if (obj.className === 'Character' && obj.fields?.value) return obj.fields.value.value;
  return val;
}

export function formatJavaValue(val: JavaValue, heap: Record<string, HeapObject>): string {
  switch (val.kind) {
    case 'null':
      return 'null';
    case 'void':
      return 'void';
    case 'uninitialized':
      return `<uninitialized ${val.declaredType}>`;
    case 'primitive':
      if (val.type === 'char') return `'${val.value}'`;
      if (val.type === 'long') return `${val.value}L`;
      if (val.type === 'float') return `${val.value}f`;
      if (val.type === 'double') {
        const num = Number(val.value);
        if (Number.isInteger(num) && Number.isFinite(num)) return `${num}.0`;
        return String(num);
      }
      return String(val.value);
    case 'ref': {
      const obj = heap[val.heapId];
      if (!obj) return val.heapId;
      if (obj.kind === 'string') {
        return `"${obj.stringValue ?? ''}"`;
      }
      if (obj.kind === 'enum') {
        return `${obj.className}.${obj.enumConstant}`;
      }
      return `${obj.className} (${obj.id})`;
    }
  }
}

export function valueToJavaString(val: JavaValue, heap: Record<string, HeapObject>): string {
  if (val.kind === 'null') return 'null';
  if (val.kind === 'void') return '';
  if (val.kind === 'uninitialized') return 'undefined';
  if (val.kind === 'primitive') {
    if (val.type === 'double') {
      const n = Number(val.value);
      return Number.isInteger(n) && Number.isFinite(n) ? `${n}.0` : String(n);
    }
    return String(val.value);
  }
  const obj = heap[val.heapId];
  if (!obj) return 'null';
  if (obj.kind === 'string' || obj.kind === 'builder') return obj.stringValue ?? '';
  if (obj.kind === 'enum') return obj.enumConstant ?? '';
  if (obj.kind === 'array') return `[${obj.className}@${obj.id.slice(1)}]`;
  if (obj.kind === 'list' || obj.kind === 'stack' || obj.kind === 'queue' || obj.kind === 'set') {
    const items = (obj.elements ?? []).map((el) => valueToJavaString(el, heap));
    return `[${items.join(', ')}]`;
  }
  if (obj.kind === 'map') {
    const items = (obj.entries ?? []).map(
      (e) => `${valueToJavaString(e.key, heap)}=${valueToJavaString(e.value, heap)}`,
    );
    return `{${items.join(', ')}}`;
  }
  if (obj.className === 'Integer' || obj.className === 'Double' || obj.className === 'Long' || obj.className === 'Boolean' || obj.className === 'Character') {
    return obj.fields?.value ? valueToJavaString(obj.fields.value.value, heap) : obj.id;
  }
  return `${obj.className}@${obj.id.slice(1)}`;
}

export function javaValuesEqual(a: JavaValue, b: JavaValue, heap: Record<string, HeapObject>): boolean {
  if (a.kind === 'null' && b.kind === 'null') return true;
  if (a.kind === 'null' || b.kind === 'null') return false;
  if (a.kind === 'ref' && b.kind === 'ref') {
    if (a.heapId === b.heapId) return true;
    const objA = heap[a.heapId];
    const objB = heap[b.heapId];
    if (objA?.kind === 'string' && objB?.kind === 'string') {
      return objA.stringValue === objB.stringValue;
    }
    const ua = unboxIfNeeded(a, heap);
    const ub = unboxIfNeeded(b, heap);
    if (ua.kind === 'primitive' && ub.kind === 'primitive') {
      return ua.value === ub.value;
    }
    return false;
  }
  const ua = unboxIfNeeded(a, heap);
  const ub = unboxIfNeeded(b, heap);
  if (ua.kind === 'primitive' && ub.kind === 'primitive') {
    if (ua.type === 'char' && ub.type === 'char') return ua.value === ub.value;
    if (ua.type === 'boolean' || ub.type === 'boolean') {
      return ua.type === ub.type && ua.value === ub.value;
    }
    return toNumeric(ua) === toNumeric(ub);
  }
  return false;
}
