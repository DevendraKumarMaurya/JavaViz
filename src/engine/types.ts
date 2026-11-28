import type { JavaProgram } from './ast';

export interface SourceLocation {
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
  startOffset: number;
  endOffset: number;
}

export type PrimitiveTypeName =
  | 'int'
  | 'long'
  | 'double'
  | 'float'
  | 'short'
  | 'byte'
  | 'char'
  | 'boolean';

export type JavaValue =
  | {
      kind: 'primitive';
      type: PrimitiveTypeName;
      value: number | boolean | string;
    }
  | {
      kind: 'ref';
      heapId: string;
      typeHint?: string;
    }
  | {
      kind: 'null';
    }
  | {
      kind: 'void';
    }
  | {
      kind: 'uninitialized';
      declaredType: string;
    };

export type HeapObjectKind =
  | 'object'
  | 'array'
  | 'string'
  | 'list'
  | 'map'
  | 'set'
  | 'stack'
  | 'queue'
  | 'builder'
  | 'enum'
  | 'lambda'
  | 'scanner';

export interface FieldSnapshot {
  name: string;
  declaredType: string;
  value: JavaValue;
  isFinal?: boolean;
  isStatic?: boolean;
}

export interface MapEntrySnapshot {
  key: JavaValue;
  value: JavaValue;
}

export interface HeapObject {
  id: string;
  kind: HeapObjectKind;
  className: string;
  elementType?: string;
  fields?: Record<string, FieldSnapshot>;
  fieldOrder?: string[];
  elements?: JavaValue[];
  entries?: MapEntrySnapshot[];
  stringValue?: string;
  isInternedString?: boolean;
  enumConstant?: string;
  lambdaSignature?: string;
  scannerState?: {
    source: 'System.in' | 'String';
    position: number;
    remainingPreview: string;
    closed: boolean;
  };
  createdAtStep: number;
  lastModifiedStep: number;
}

export interface VariableSnapshot {
  name: string;
  declaredType: string;
  value: JavaValue;
  isFinal?: boolean;
  isParam?: boolean;
  scopeDepth: number;
}

export interface ScopeSnapshot {
  id: string;
  kind: 'method' | 'block' | 'loop' | 'catch';
  label: string;
  variables: VariableSnapshot[];
}

export interface StackFrameSnapshot {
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

export interface OutputEntry {
  id: string;
  text: string;
  stream: 'out' | 'err';
  stepIndex: number;
  line: number;
}

export type StepEventKind =
  | 'program-start'
  | 'step'
  | 'call'
  | 'constructor'
  | 'return'
  | 'var-declare'
  | 'var-assign'
  | 'field-write'
  | 'array-write'
  | 'alloc'
  | 'branch'
  | 'loop'
  | 'output'
  | 'input'
  | 'throw'
  | 'catch'
  | 'program-end'
  | 'error';

export interface StepEvent {
  kind: StepEventKind;
  title: string;
  detail: string;
  loc?: SourceLocation;
}

export interface MemoryEdge {
  fromKind: 'var' | 'this' | 'static' | 'field' | 'array' | 'mapKey' | 'mapVal';
  fromId: string;
  fromLabel: string;
  toHeapId: string;
}

export interface ExecutionSnapshot {
  stepIndex: number;
  event: StepEvent;
  activeLine: number | null;
  activeRange: SourceLocation | null;
  callStack: StackFrameSnapshot[];
  heap: Record<string, HeapObject>;
  heapOrder: string[];
  statics: Record<string, Record<string, FieldSnapshot>>;
  stdout: string;
  outputEntries: OutputEntry[];
  changedHeapIds: string[];
  changedVarKeys: string[];
  changedStaticKeys: string[];
  edges: MemoryEdge[];
}

export interface EngineErrorInfo {
  message: string;
  type?: string;
  line?: number;
  column?: number;
  stackTrace?: string[];
}

export interface ExecutionStats {
  totalSteps: number;
  maxStackDepth: number;
  objectsAllocated: number;
  methodsCalled: number;
  executionTimeMs: number;
}

export interface PendingInputRequest {
  scannerId: string;
  methodName: string;
  expectedType: string;
  line: number;
  promptPreview: string;
  stepIndex: number;
}

export interface ExecutionTrace {
  code: string;
  status: 'completed' | 'compile-error' | 'runtime-error' | 'step-limit' | 'waiting-input';
  program?: JavaProgram;
  snapshots: ExecutionSnapshot[];
  error?: EngineErrorInfo;
  pendingInput?: PendingInputRequest;
  classes: string[];
  entryPoint?: string;
  stats: ExecutionStats;
}

export interface EngineOptions {
  maxSteps?: number;
  maxCallDepth?: number;
  maxArraySize?: number;
  entryClass?: string;
  args?: string[];
  stdin?: string;
}
