import type {
  ExecutionSnapshot,
  FieldSnapshot,
  HeapObject,
  MemoryEdge,
  StackFrameSnapshot,
} from './types';

export function serializeJavaValueForDiff(
  v: { kind: string; type?: string; value?: unknown; heapId?: string } | undefined,
): string {
  if (!v) return 'undefined';
  if (v.kind === 'primitive') return `p:${v.type}:${String(v.value)}`;
  if (v.kind === 'ref') return `r:${v.heapId}`;
  return v.kind;
}

export function computeMemoryEdges(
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

export function computeSnapshotDiffs(
  prev: ExecutionSnapshot | undefined,
  callStack: StackFrameSnapshot[],
  statics: Record<string, Record<string, FieldSnapshot>>,
  heap: Record<string, HeapObject>,
  heapOrder: string[],
): {
  changedHeapIds: string[];
  changedVarKeys: string[];
  changedStaticKeys: string[];
} {
  const changedHeapIds: string[] = [];
  for (const id of heapOrder) {
    const curObj = heap[id];
    const prevObj = prev?.heap[id];
    if (!curObj) continue;
    if (!prevObj || JSON.stringify(curObj) !== JSON.stringify(prevObj)) {
      changedHeapIds.push(id);
    }
  }

  const changedVarKeys: string[] = [];
  const prevVars = new Map<string, string>();
  if (prev) {
    for (const f of prev.callStack) {
      f.scopes.forEach((s, sIdx) => {
        for (const v of s.variables) {
          prevVars.set(`${f.id}:${sIdx}:${v.name}`, serializeJavaValueForDiff(v.value));
        }
      });
    }
  }
  for (const f of callStack) {
    f.scopes.forEach((s, sIdx) => {
      for (const v of s.variables) {
        const key = `${f.id}:${sIdx}:${v.name}`;
        if (prevVars.get(key) !== serializeJavaValueForDiff(v.value)) {
          changedVarKeys.push(key);
        }
      }
    });
  }

  const changedStaticKeys: string[] = [];
  for (const [cls, fields] of Object.entries(statics)) {
    for (const [fName, field] of Object.entries(fields)) {
      const key = `${cls}:${fName}`;
      const prevVal = prev?.statics[cls]?.[fName]?.value;
      if (!prevVal || serializeJavaValueForDiff(prevVal) !== serializeJavaValueForDiff(field.value)) {
        changedStaticKeys.push(key);
      }
    }
  }

  return { changedHeapIds, changedVarKeys, changedStaticKeys };
}
