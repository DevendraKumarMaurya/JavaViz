import { parse } from 'java-parser';
import type { JavaProgram } from './ast';
import { parseJavaProgram } from './parser';
import { computeMemoryEdges, computeSnapshotDiffs } from './snapshotUtils';
import type {
  EngineErrorInfo,
  ExecutionSnapshot,
  ExecutionTrace,
  FieldSnapshot,
  HeapObject,
  HeapObjectKind,
  JavaValue,
  OutputEntry,
  PrimitiveTypeName,
  ScopeSnapshot,
  SourceLocation,
  StackFrameSnapshot,
  StepEventKind,
  VariableSnapshot,
} from './types';

interface SpliceInsert {
  offset: number;
  side: 'open' | 'close';
  depth: number;
  text: string;
}

interface SpliceReplace {
  start: number;
  end: number;
  text: string;
}

export interface InstrumentedWasmProgram {
  instrumentedSource: string;
  normalizedSource: string;
  mainClass: string;
  wrappedCompactCode: boolean;
  lineOffset: number;
  visualProgram?: JavaProgram;
  classes: string[];
}

interface CstNode {
  name: string;
  children: Record<string, Array<CstNode | IToken>>;
  location?: {
    startOffset?: number;
    endOffset?: number;
    startLine?: number;
    endLine?: number;
    startColumn?: number;
    endColumn?: number;
  };
}

interface IToken {
  image: string;
  startOffset: number;
  endOffset?: number;
  startLine?: number;
  endLine?: number;
  startColumn?: number;
  endColumn?: number;
}

function isToken(node: unknown): node is IToken {
  return Boolean(node && typeof node === 'object' && 'image' in node && 'startOffset' in node);
}

function isCst(node: unknown): node is CstNode {
  return Boolean(node && typeof node === 'object' && 'children' in node && 'name' in node);
}

function first<T>(arr: T[] | undefined): T | undefined {
  return arr && arr.length > 0 ? arr[0] : undefined;
}

function getBounds(node: CstNode | IToken | undefined): {
  start: number;
  end: number;
  startLine: number;
  endLine: number;
} | null {
  if (!node) return null;
  if (isToken(node)) {
    const start = node.startOffset;
    const end = (node.endOffset ?? node.startOffset) + 1;
    const line = node.startLine ?? 1;
    return { start, end, startLine: line, endLine: node.endLine ?? line };
  }
  if (
    node.location &&
    typeof node.location.startOffset === 'number' &&
    typeof node.location.endOffset === 'number'
  ) {
    return {
      start: node.location.startOffset,
      end: node.location.endOffset + 1,
      startLine: node.location.startLine ?? 1,
      endLine: node.location.endLine ?? node.location.startLine ?? 1,
    };
  }
  let minStart = Infinity;
  let maxEnd = -1;
  let minLine = Infinity;
  let maxLine = 1;
  for (const list of Object.values(node.children)) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const b = getBounds(item as CstNode | IToken);
      if (!b) continue;
      if (b.start < minStart) {
        minStart = b.start;
        minLine = b.startLine;
      }
      if (b.end > maxEnd) {
        maxEnd = b.end;
        maxLine = b.endLine;
      }
    }
  }
  if (!Number.isFinite(minStart) || maxEnd < 0) return null;
  return { start: minStart, end: maxEnd, startLine: minLine, endLine: maxLine };
}

function javaStringLiteral(s: string): string {
  return JSON.stringify(s);
}

function hasMod(
  mods: Array<CstNode> | undefined,
  key: string,
): boolean {
  if (!mods) return false;
  return mods.some((m) => Boolean(m.children[key]));
}

function getVarTypeName(node: CstNode | undefined, source: string): string {
  if (!node) return 'Object';
  const b = getBounds(node);
  if (!b) return 'Object';
  return source.slice(b.start, b.end).replace(/\s+/g, ' ').trim();
}

function getVarDims(idNode: CstNode): string {
  const dims = idNode.children.dims?.[0] as CstNode | undefined;
  if (!dims) return '';
  const pairs = Math.max(dims.children.LSquare?.length ?? 0, 1);
  return '[]'.repeat(pairs);
}

interface DeclaredField {
  name: string;
  type: string;
  isStatic: boolean;
}

interface EnclosingMethodContext {
  className: string;
  methodName: string;
  returnType: string;
  isVoid: boolean;
  isStatic: boolean;
  isConstructor: boolean;
  isBarrier?: boolean;
}

function extractDeclarators(
  vdlNode: CstNode | undefined,
  baseType: string,
): Array<{ name: string; fullType: string; hasInit: boolean }> {
  if (!vdlNode) return [];
  const list = (vdlNode.children.variableDeclarator ?? []) as CstNode[];
  const out: Array<{ name: string; fullType: string; hasInit: boolean }> = [];
  for (const vd of list) {
    const idNode = first(vd.children.variableDeclaratorId as CstNode[] | undefined);
    if (!idNode) continue;
    const tok = first(idNode.children.Identifier as IToken[] | undefined);
    if (!tok) continue;
    const extraDims = idNode.children.dims ? getVarDims(idNode) : '';
    const hasInit = Boolean(vd.children.variableInitializer?.length);
    out.push({
      name: tok.image,
      fullType: `${baseType}${extraDims}`,
      hasInit,
    });
  }
  return out;
}

const JAVA_TRACER_RUNTIME = String.raw`
interface __JavaVizInspectable {
    void __vizCollect(java.util.List<String> _k, java.util.List<String> _t, java.util.List<Object> _v);
}

final class __JavaVizTracer {
    private static final int __MAX_STEPS = 320;
    private static final int __MAX_HEAP = 44;
    private static final int __MAX_ELEMS = 32;
    private static final int __MAX_STR = 140;

    private static java.io.PrintStream __rawOut;
    private static java.io.PrintStream __rawErr;
    private static __CapStream __capOut;
    private static __CapStream __capErr;
    private static boolean __installed = false;
    private static boolean __suppressIO = false;
    private static boolean __limitHit = false;
    private static int __stepCount = 0;
    private static int __nextFrameId = 1;
    private static int __nextScopeId = 1;
    private static int __nextHeapId = 1;

    private static final java.util.ArrayList<__Frame> __frames = new java.util.ArrayList<>();
    private static final java.util.IdentityHashMap<Object, String> __heapIds = new java.util.IdentityHashMap<>();
    private static final java.util.LinkedHashMap<String, java.util.ArrayList<__Var>> __staticClasses = new java.util.LinkedHashMap<>();

    private static final class __Var {
        final String name;
        final String type;
        Object val;
        final boolean isPrim;
        final String primKind;
        __Var(String name, String type, Object val, boolean isPrim, String primKind) {
            this.name = name;
            this.type = type;
            this.val = val;
            this.isPrim = isPrim;
            this.primKind = primKind;
        }
    }

    private static final class __Scope {
        final String id;
        final String kind;
        final String label;
        final java.util.LinkedHashMap<String, __Var> vars = new java.util.LinkedHashMap<>();
        __Scope(String id, String kind, String label) {
            this.id = id;
            this.kind = kind;
            this.label = label;
        }
    }

    private static final class __Frame {
        final String id;
        final String methodName;
        final String className;
        final String signature;
        final boolean isStatic;
        final boolean isConstructor;
        final int depth;
        final Object thisObj;
        Object returnVal;
        boolean hasReturn = false;
        boolean returnIsPrim = false;
        String returnPrimKind = null;
        final java.util.ArrayList<__Scope> scopes = new java.util.ArrayList<>();
        __Frame(String id, String methodName, String className, String signature, boolean isStatic, boolean isConstructor, int depth, Object thisObj) {
            this.id = id;
            this.methodName = methodName;
            this.className = className;
            this.signature = signature;
            this.isStatic = isStatic;
            this.isConstructor = isConstructor;
            this.depth = depth;
            this.thisObj = thisObj;
            this.scopes.add(new __Scope("sc-" + (__nextScopeId++), "method", methodName + "()"));
        }
    }

    private static final class __CapStream extends java.io.OutputStream {
        private final boolean isErr;
        private final java.io.ByteArrayOutputStream buf = new java.io.ByteArrayOutputStream();
        __CapStream(boolean isErr) {
            this.isErr = isErr;
        }
        @Override
        public void write(int b) {
            if (__suppressIO) return;
            buf.write(b);
            if (b == '\n') flushChunk();
        }
        @Override
        public void write(byte[] b, int off, int len) {
            if (__suppressIO) return;
            for (int i = off; i < off + len; i++) {
                buf.write(b[i]);
                if (b[i] == '\n') flushChunk();
            }
        }
        @Override
        public void flush() {
            if (!__suppressIO && buf.size() > 0) flushChunk();
        }
        void flushChunk() {
            if (buf.size() == 0) return;
            String txt;
            try {
                txt = buf.toString("UTF-8");
            } catch (java.io.UnsupportedEncodingException e) {
                txt = buf.toString();
            }
            buf.reset();
            __onPrint(isErr ? "err" : "out", txt);
        }
    }

    private static void __ensureInstalled() {
        if (__installed) return;
        __installed = true;
        __rawOut = System.out;
        __rawErr = System.err;
        __capOut = new __CapStream(false);
        __capErr = new __CapStream(true);
        try {
            System.setOut(new java.io.PrintStream(__capOut, true, "UTF-8"));
            System.setErr(new java.io.PrintStream(__capErr, true, "UTF-8"));
        } catch (java.io.UnsupportedEncodingException e) {
            System.setOut(new java.io.PrintStream(__capOut, true));
            System.setErr(new java.io.PrintStream(__capErr, true));
        }
    }

    private static void __flushIO() {
        if (__capOut != null) __capOut.flush();
        if (__capErr != null) __capErr.flush();
    }

    private static void __onPrint(String stream, String txt) {
        if (__suppressIO || __rawOut == null) return;
        __suppressIO = true;
        try {
            if (__stepCount < __MAX_STEPS) {
                String clean = txt.endsWith("\n") ? txt.substring(0, txt.length() - 1) : txt;
                if (clean.length() > 48) clean = clean.substring(0, 48) + "...";
                int line = __frames.isEmpty() ? 1 : __lastLine;
                __emitSnapshotJson(line, "output", "System." + stream + ".print", clean.isEmpty() ? "(newline)" : clean, stream, txt);
            } else {
                StringBuilder sb = new StringBuilder(64);
                sb.append("__VIZ_TEXT__:{\"s\":\"").append(stream).append("\",\"t\":");
                __appendJsonStr(sb, txt);
                sb.append('}');
                __rawOut.println(sb.toString());
            }
        } finally {
            __suppressIO = false;
        }
    }

    private static int __lastLine = 1;

    public static void __enter(int line, String cls, String method, String sig, boolean isStatic, boolean isCtor, Object thisObj) {
        __ensureInstalled();
        __flushIO();
        __lastLine = line;
        __Frame f = new __Frame("fr-" + (__nextFrameId++), method, cls, sig, isStatic, isCtor, __frames.size(), thisObj);
        __frames.add(f);
    }

    public static int __enterBlock(String kind, String label) {
        __ensureInstalled();
        if (__frames.isEmpty()) return 0;
        __Frame f = __frames.get(__frames.size() - 1);
        f.scopes.add(new __Scope("sc-" + (__nextScopeId++), kind, label));
        return f.scopes.size() - 1;
    }

    public static void __exitBlock(int targetDepth) {
        if (__frames.isEmpty()) return;
        __Frame f = __frames.get(__frames.size() - 1);
        while (f.scopes.size() > targetDepth && f.scopes.size() > 1) {
            f.scopes.remove(f.scopes.size() - 1);
        }
    }

    public static void __exitFrame(int line) {
        __flushIO();
        if (__frames.isEmpty()) return;
        boolean wasMain = __frames.size() == 1;
        if (wasMain) {
            __emitSnapshot(line, "program-end", "Program Finished", "main() returned", null, null);
        }
        __frames.remove(__frames.size() - 1);
    }

    public static void __emitError(int line, Throwable err) {
        __flushIO();
        String cls = err.getClass().getSimpleName();
        String msg = err.getMessage() != null ? err.getMessage() : cls;
        __emitSnapshot(line, "throw", "Exception: " + cls, msg, null, null);
    }

    public static void __step(int line, String kind, String title, String detail) {
        __flushIO();
        __lastLine = line;
        __emitSnapshot(line, kind, title, detail, null, null);
    }

    public static void __loopStep(int line, String kind) {
        __flushIO();
        __lastLine = line;
        __emitSnapshot(line, "loop", "Loop (" + kind + ")", "Iteration at line " + line, null, null);
    }

    public static void __branch(int line, boolean taken) {
        __flushIO();
        __lastLine = line;
        __emitSnapshot(line, "branch", taken ? "Branch: if (true)" : "Branch: else", "Entered at line " + line, null, null);
    }

    public static void __catchStep(int line, Throwable ex) {
        __flushIO();
        __lastLine = line;
        String name = ex != null ? ex.getClass().getSimpleName() : "Exception";
        __emitSnapshot(line, "catch", "Caught " + name, ex != null && ex.getMessage() != null ? ex.getMessage() : name, null, null);
    }

    public static void __emitReturn(int line, Object val) {
        __setFrameReturn(val, false, null);
        __flushIO();
        __lastLine = line;
        __emitSnapshot(line, "return", "Return", "Returning from frame", null, null);
    }
    public static void __emitReturn(int line, int val) { __setFrameReturn(Integer.valueOf(val), true, "int"); __flushIO(); __lastLine = line; __emitSnapshot(line, "return", "Return " + val, "Returning int " + val, null, null); }
    public static void __emitReturn(int line, long val) { __setFrameReturn(Long.valueOf(val), true, "long"); __flushIO(); __lastLine = line; __emitSnapshot(line, "return", "Return " + val + "L", "Returning long", null, null); }
    public static void __emitReturn(int line, double val) { __setFrameReturn(Double.valueOf(val), true, "double"); __flushIO(); __lastLine = line; __emitSnapshot(line, "return", "Return " + val, "Returning double", null, null); }
    public static void __emitReturn(int line, float val) { __setFrameReturn(Float.valueOf(val), true, "float"); __flushIO(); __lastLine = line; __emitSnapshot(line, "return", "Return " + val + "f", "Returning float", null, null); }
    public static void __emitReturn(int line, boolean val) { __setFrameReturn(Boolean.valueOf(val), true, "boolean"); __flushIO(); __lastLine = line; __emitSnapshot(line, "return", "Return " + val, "Returning boolean", null, null); }
    public static void __emitReturn(int line, char val) { __setFrameReturn(Character.valueOf(val), true, "char"); __flushIO(); __lastLine = line; __emitSnapshot(line, "return", "Return '" + val + "'", "Returning char", null, null); }
    public static void __emitReturnVoid(int line) { __flushIO(); __lastLine = line; __emitSnapshot(line, "return", "Return", "Returning void", null, null); }

    private static void __setFrameReturn(Object val, boolean isPrim, String primKind) {
        if (__frames.isEmpty()) return;
        __Frame f = __frames.get(__frames.size() - 1);
        f.returnVal = val;
        f.hasReturn = true;
        f.returnIsPrim = isPrim;
        f.returnPrimKind = primKind;
    }

    public static void __setVar(String name, String type, int val) { __putVar(name, type, Integer.valueOf(val), true, __narrowIntPrim(type)); }
    public static void __setVar(String name, String type, long val) { __putVar(name, type, Long.valueOf(val), true, "long"); }
    public static void __setVar(String name, String type, double val) { __putVar(name, type, Double.valueOf(val), true, "double"); }
    public static void __setVar(String name, String type, float val) { __putVar(name, type, Float.valueOf(val), true, "float"); }
    public static void __setVar(String name, String type, boolean val) { __putVar(name, type, Boolean.valueOf(val), true, "boolean"); }
    public static void __setVar(String name, String type, char val) { __putVar(name, type, Character.valueOf(val), true, "char"); }
    public static void __setVar(String name, String type, Object val) {
        if ("var".equals(type) && val != null) {
            type = __friendlyClassName(val.getClass());
        }
        __putVar(name, type, val, false, null);
    }

    private static String __narrowIntPrim(String type) {
        if ("byte".equals(type) || "short".equals(type) || "char".equals(type) || "long".equals(type)) return type;
        return "int";
    }

    private static void __putVar(String name, String type, Object val, boolean isPrim, String primKind) {
        if (__frames.isEmpty()) return;
        __Frame f = __frames.get(__frames.size() - 1);
        for (int i = f.scopes.size() - 1; i >= 0; i--) {
            __Scope s = f.scopes.get(i);
            __Var existing = s.vars.get(name);
            if (existing != null) {
                s.vars.put(name, new __Var(name, existing.type, val, isPrim, primKind));
                return;
            }
        }
        __Scope cur = f.scopes.get(f.scopes.size() - 1);
        cur.vars.put(name, new __Var(name, type, val, isPrim, primKind));
    }

    private static String __friendlyClassName(Class<?> cls) {
        String n = cls.getSimpleName();
        if (n == null || n.isEmpty()) n = cls.getName();
        int dot = n.lastIndexOf('.');
        if (dot >= 0 && dot + 1 < n.length()) n = n.substring(dot + 1);
        int dollar = n.lastIndexOf('$');
        if (dollar >= 0 && dollar + 1 < n.length()) n = n.substring(dollar + 1);
        return n;
    }

    private static String __getOrAllocHeapId(Object obj) {
        String id = __heapIds.get(obj);
        if (id == null) {
            id = "#" + (__nextHeapId++);
            __heapIds.put(obj, id);
        }
        return id;
    }

    private static void __emitSnapshot(int line, String kind, String title, String detail, String stream, String outTxt) {
        if (__suppressIO || __rawOut == null) return;
        if (__stepCount >= __MAX_STEPS) {
            if (!__limitHit) {
                __limitHit = true;
                __suppressIO = true;
                try {
                    __emitSnapshotJson(line, "step", "Trace preview limit reached (" + __MAX_STEPS + " steps)", "Program continued running in full OpenJDK Wasm until completion", null, null);
                } finally {
                    __suppressIO = false;
                }
            }
            return;
        }
        __suppressIO = true;
        try {
            __emitSnapshotJson(line, kind, title, detail, stream, outTxt);
        } finally {
            __suppressIO = false;
        }
    }

    private static void __emitSnapshotJson(int line, String kind, String title, String detail, String stream, String outTxt) {
        __stepCount++;
        java.util.ArrayDeque<Object> queue = new java.util.ArrayDeque<>();
        java.util.IdentityHashMap<Object, String> visitedInSnap = new java.util.IdentityHashMap<>();
        java.util.ArrayList<Object> heapObjs = new java.util.ArrayList<>();

        StringBuilder sb = new StringBuilder(1024);
        sb.append("__VIZ__:{\"line\":").append(line);
        sb.append(",\"kind\":"); __appendJsonStr(sb, kind);
        sb.append(",\"title\":"); __appendJsonStr(sb, title);
        sb.append(",\"detail\":"); __appendJsonStr(sb, detail);

        if (stream != null && outTxt != null) {
            sb.append(",\"io\":{\"s\":\"").append(stream).append("\",\"t\":");
            __appendJsonStr(sb, outTxt);
            sb.append('}');
        }

        sb.append(",\"frames\":[");
        for (int fi = 0; fi < __frames.size(); fi++) {
            if (fi > 0) sb.append(',');
            __Frame f = __frames.get(fi);
            String thisRef = (f.thisObj != null) ? __enqueueObj(f.thisObj, queue, visitedInSnap, heapObjs) : null;
            sb.append("{\"id\":"); __appendJsonStr(sb, f.id);
            sb.append(",\"methodName\":"); __appendJsonStr(sb, f.methodName);
            sb.append(",\"className\":"); __appendJsonStr(sb, f.className);
            sb.append(",\"signature\":"); __appendJsonStr(sb, f.signature);
            sb.append(",\"isStatic\":").append(f.isStatic);
            sb.append(",\"isConstructor\":").append(f.isConstructor);
            sb.append(",\"depth\":").append(f.depth);
            sb.append(",\"thisRef\":");
            if (thisRef != null) __appendJsonStr(sb, thisRef); else sb.append("null");
            if (f.hasReturn) {
                sb.append(",\"returnValue\":");
                __appendValJson(sb, f.returnVal, f.returnIsPrim, f.returnPrimKind, queue, visitedInSnap, heapObjs);
            }
            sb.append(",\"scopes\":[");
            for (int si = 0; si < f.scopes.size(); si++) {
                if (si > 0) sb.append(',');
                __Scope sc = f.scopes.get(si);
                sb.append("{\"id\":"); __appendJsonStr(sb, sc.id);
                sb.append(",\"kind\":"); __appendJsonStr(sb, sc.kind);
                sb.append(",\"label\":"); __appendJsonStr(sb, sc.label);
                sb.append(",\"variables\":[");
                int vi = 0;
                for (__Var v : sc.vars.values()) {
                    if (vi++ > 0) sb.append(',');
                    sb.append("{\"name\":"); __appendJsonStr(sb, v.name);
                    sb.append(",\"declaredType\":"); __appendJsonStr(sb, v.type);
                    sb.append(",\"value\":");
                    __appendValJson(sb, v.val, v.isPrim, v.primKind, queue, visitedInSnap, heapObjs);
                    sb.append('}');
                }
                sb.append("]}");
            }
            sb.append("]}");
        }
        sb.append(']');

        // Drain BFS heap queue up to __MAX_HEAP
        java.util.ArrayList<String> heapJsonList = new java.util.ArrayList<>();
        int qIdx = 0;
        while (qIdx < heapObjs.size() && qIdx < __MAX_HEAP) {
            Object obj = heapObjs.get(qIdx++);
            String id = visitedInSnap.get(obj);
            if (id != null) {
                heapJsonList.add(__serializeHeapObject(id, obj, queue, visitedInSnap, heapObjs));
            }
        }
        // Flush any newly queued sub-objects while within __MAX_HEAP
        while (!queue.isEmpty() && heapObjs.size() < __MAX_HEAP) {
            Object nextObj = queue.poll();
            if (!visitedInSnap.containsKey(nextObj)) {
                String id = __getOrAllocHeapId(nextObj);
                visitedInSnap.put(nextObj, id);
                heapObjs.add(nextObj);
            }
        }
        while (qIdx < heapObjs.size() && qIdx < __MAX_HEAP) {
            Object obj = heapObjs.get(qIdx++);
            String id = visitedInSnap.get(obj);
            if (id != null) {
                heapJsonList.add(__serializeHeapObject(id, obj, queue, visitedInSnap, heapObjs));
            }
        }

        sb.append(",\"heap\":[");
        for (int hi = 0; hi < heapJsonList.size(); hi++) {
            if (hi > 0) sb.append(',');
            sb.append(heapJsonList.get(hi));
        }
        sb.append(']');
        sb.append('}');

        __rawOut.println(sb.toString());
    }

    private static boolean __isBoxedPrimOrShortString(Object obj) {
        return (obj instanceof Integer || obj instanceof Long || obj instanceof Double
             || obj instanceof Float || obj instanceof Boolean || obj instanceof Character
             || obj instanceof Byte || obj instanceof Short);
    }

    private static String __enqueueObj(
        Object obj,
        java.util.ArrayDeque<Object> queue,
        java.util.IdentityHashMap<Object, String> visitedInSnap,
        java.util.ArrayList<Object> heapObjs
    ) {
        if (obj == null) return null;
        String id = visitedInSnap.get(obj);
        if (id != null) return id;
        if (heapObjs.size() >= __MAX_HEAP) return null;
        id = __getOrAllocHeapId(obj);
        visitedInSnap.put(obj, id);
        heapObjs.add(obj);
        return id;
    }

    private static void __appendValJson(
        StringBuilder sb,
        Object val,
        boolean isPrim,
        String primKind,
        java.util.ArrayDeque<Object> queue,
        java.util.IdentityHashMap<Object, String> visitedInSnap,
        java.util.ArrayList<Object> heapObjs
    ) {
        if (val == null) {
            sb.append("{\"kind\":\"null\"}");
            return;
        }
        if (isPrim && primKind != null) {
            sb.append("{\"kind\":\"primitive\",\"type\":\"").append(primKind).append("\",\"value\":");
            __appendPrimJsonValue(sb, primKind, val);
            sb.append('}');
            return;
        }
        if (val instanceof Character) {
            sb.append("{\"kind\":\"primitive\",\"type\":\"char\",\"value\":");
            __appendJsonStr(sb, String.valueOf(((Character) val).charValue()));
            sb.append('}');
            return;
        }
        if (val instanceof Boolean) {
            sb.append("{\"kind\":\"primitive\",\"type\":\"boolean\",\"value\":").append(((Boolean) val).booleanValue()).append('}');
            return;
        }
        if (val instanceof Integer || val instanceof Byte || val instanceof Short) {
            sb.append("{\"kind\":\"primitive\",\"type\":\"int\",\"value\":").append(((Number) val).intValue()).append('}');
            return;
        }
        if (val instanceof Long) {
            sb.append("{\"kind\":\"primitive\",\"type\":\"long\",\"value\":").append(((Long) val).longValue()).append('}');
            return;
        }
        if (val instanceof Double || val instanceof Float) {
            double d = ((Number) val).doubleValue();
            sb.append("{\"kind\":\"primitive\",\"type\":\"").append(val instanceof Float ? "float" : "double").append("\",\"value\":");
            if (Double.isNaN(d) || Double.isInfinite(d)) __appendJsonStr(sb, String.valueOf(d));
            else sb.append(d);
            sb.append('}');
            return;
        }
        String id = __enqueueObj(val, queue, visitedInSnap, heapObjs);
        if (id == null) {
            sb.append("{\"kind\":\"null\"}");
            return;
        }
        sb.append("{\"kind\":\"ref\",\"heapId\":");
        __appendJsonStr(sb, id);
        sb.append(",\"typeHint\":");
        __appendJsonStr(sb, __friendlyClassName(val.getClass()));
        sb.append('}');
    }

    private static void __appendPrimJsonValue(StringBuilder sb, String primKind, Object val) {
        if ("boolean".equals(primKind)) {
            sb.append(Boolean.TRUE.equals(val));
        } else if ("char".equals(primKind)) {
            __appendJsonStr(sb, String.valueOf(val));
        } else if ("double".equals(primKind) || "float".equals(primKind)) {
            double d = ((Number) val).doubleValue();
            if (Double.isNaN(d) || Double.isInfinite(d)) __appendJsonStr(sb, String.valueOf(d));
            else sb.append(d);
        } else {
            sb.append(((Number) val).longValue());
        }
    }

    private static String __serializeHeapObject(
        String id,
        Object obj,
        java.util.ArrayDeque<Object> queue,
        java.util.IdentityHashMap<Object, String> visitedInSnap,
        java.util.ArrayList<Object> heapObjs
    ) {
        StringBuilder sb = new StringBuilder(256);
        String clsName = __friendlyClassName(obj.getClass());
        sb.append("{\"id\":"); __appendJsonStr(sb, id);

        if (obj instanceof String) {
            String s = (String) obj;
            if (s.length() > __MAX_STR) s = s.substring(0, __MAX_STR) + "...";
            sb.append(",\"kind\":\"string\",\"className\":\"String\",\"stringValue\":");
            __appendJsonStr(sb, s);
        } else if (obj instanceof StringBuilder || obj instanceof StringBuffer) {
            String s = obj.toString();
            if (s.length() > __MAX_STR) s = s.substring(0, __MAX_STR) + "...";
            sb.append(",\"kind\":\"builder\",\"className\":"); __appendJsonStr(sb, clsName);
            sb.append(",\"stringValue\":"); __appendJsonStr(sb, s);
        } else if (obj instanceof java.util.Scanner) {
            sb.append(",\"kind\":\"scanner\",\"className\":\"Scanner\",\"scannerState\":{\"source\":\"System.in\",\"position\":0,\"remainingPreview\":\"System.in\",\"closed\":false}");
        } else if (obj instanceof java.util.Map<?, ?>) {
            java.util.Map<?, ?> m = (java.util.Map<?, ?>) obj;
            sb.append(",\"kind\":\"map\",\"className\":"); __appendJsonStr(sb, clsName);
            sb.append(",\"entries\":[");
            int idx = 0;
            for (java.util.Map.Entry<?, ?> e : m.entrySet()) {
                if (idx >= __MAX_ELEMS) break;
                if (idx++ > 0) sb.append(',');
                sb.append("{\"key\":");
                __appendValJson(sb, e.getKey(), false, null, queue, visitedInSnap, heapObjs);
                sb.append(",\"value\":");
                __appendValJson(sb, e.getValue(), false, null, queue, visitedInSnap, heapObjs);
                sb.append('}');
            }
            sb.append(']');
        } else if (obj instanceof java.util.Stack<?>) {
            java.util.List<?> list = (java.util.List<?>) obj;
            sb.append(",\"kind\":\"stack\",\"className\":\"Stack\"");
            __appendObjectElements(sb, list.toArray(), queue, visitedInSnap, heapObjs);
        } else if (obj instanceof java.util.List<?>) {
            java.util.List<?> list = (java.util.List<?>) obj;
            sb.append(",\"kind\":\"list\",\"className\":"); __appendJsonStr(sb, clsName);
            __appendObjectElements(sb, list.toArray(), queue, visitedInSnap, heapObjs);
        } else if (obj instanceof java.util.Set<?>) {
            java.util.Set<?> set = (java.util.Set<?>) obj;
            sb.append(",\"kind\":\"set\",\"className\":"); __appendJsonStr(sb, clsName);
            __appendObjectElements(sb, set.toArray(), queue, visitedInSnap, heapObjs);
        } else if (obj instanceof java.util.Queue<?>) {
            java.util.Queue<?> q = (java.util.Queue<?>) obj;
            sb.append(",\"kind\":\"queue\",\"className\":"); __appendJsonStr(sb, clsName);
            __appendObjectElements(sb, q.toArray(), queue, visitedInSnap, heapObjs);
        } else if (obj instanceof int[]) {
            int[] arr = (int[]) obj;
            sb.append(",\"kind\":\"array\",\"className\":\"int[]\",\"elementType\":\"int\",\"elements\":[");
            int lim = Math.min(arr.length, __MAX_ELEMS);
            for (int i = 0; i < lim; i++) {
                if (i > 0) sb.append(',');
                sb.append("{\"kind\":\"primitive\",\"type\":\"int\",\"value\":").append(arr[i]).append('}');
            }
            sb.append(']');
        } else if (obj instanceof long[]) {
            long[] arr = (long[]) obj;
            sb.append(",\"kind\":\"array\",\"className\":\"long[]\",\"elementType\":\"long\",\"elements\":[");
            int lim = Math.min(arr.length, __MAX_ELEMS);
            for (int i = 0; i < lim; i++) {
                if (i > 0) sb.append(',');
                sb.append("{\"kind\":\"primitive\",\"type\":\"long\",\"value\":").append(arr[i]).append('}');
            }
            sb.append(']');
        } else if (obj instanceof double[]) {
            double[] arr = (double[]) obj;
            sb.append(",\"kind\":\"array\",\"className\":\"double[]\",\"elementType\":\"double\",\"elements\":[");
            int lim = Math.min(arr.length, __MAX_ELEMS);
            for (int i = 0; i < lim; i++) {
                if (i > 0) sb.append(',');
                sb.append("{\"kind\":\"primitive\",\"type\":\"double\",\"value\":");
                __appendPrimJsonValue(sb, "double", Double.valueOf(arr[i]));
                sb.append('}');
            }
            sb.append(']');
        } else if (obj instanceof float[]) {
            float[] arr = (float[]) obj;
            sb.append(",\"kind\":\"array\",\"className\":\"float[]\",\"elementType\":\"float\",\"elements\":[");
            int lim = Math.min(arr.length, __MAX_ELEMS);
            for (int i = 0; i < lim; i++) {
                if (i > 0) sb.append(',');
                sb.append("{\"kind\":\"primitive\",\"type\":\"float\",\"value\":");
                __appendPrimJsonValue(sb, "float", Float.valueOf(arr[i]));
                sb.append('}');
            }
            sb.append(']');
        } else if (obj instanceof boolean[]) {
            boolean[] arr = (boolean[]) obj;
            sb.append(",\"kind\":\"array\",\"className\":\"boolean[]\",\"elementType\":\"boolean\",\"elements\":[");
            int lim = Math.min(arr.length, __MAX_ELEMS);
            for (int i = 0; i < lim; i++) {
                if (i > 0) sb.append(',');
                sb.append("{\"kind\":\"primitive\",\"type\":\"boolean\",\"value\":").append(arr[i]).append('}');
            }
            sb.append(']');
        } else if (obj instanceof char[]) {
            char[] arr = (char[]) obj;
            sb.append(",\"kind\":\"array\",\"className\":\"char[]\",\"elementType\":\"char\",\"elements\":[");
            int lim = Math.min(arr.length, __MAX_ELEMS);
            for (int i = 0; i < lim; i++) {
                if (i > 0) sb.append(',');
                sb.append("{\"kind\":\"primitive\",\"type\":\"char\",\"value\":");
                __appendJsonStr(sb, String.valueOf(arr[i]));
                sb.append('}');
            }
            sb.append(']');
        } else if (obj instanceof byte[]) {
            byte[] arr = (byte[]) obj;
            sb.append(",\"kind\":\"array\",\"className\":\"byte[]\",\"elementType\":\"byte\",\"elements\":[");
            int lim = Math.min(arr.length, __MAX_ELEMS);
            for (int i = 0; i < lim; i++) {
                if (i > 0) sb.append(',');
                sb.append("{\"kind\":\"primitive\",\"type\":\"byte\",\"value\":").append(arr[i]).append('}');
            }
            sb.append(']');
        } else if (obj instanceof short[]) {
            short[] arr = (short[]) obj;
            sb.append(",\"kind\":\"array\",\"className\":\"short[]\",\"elementType\":\"short\",\"elements\":[");
            int lim = Math.min(arr.length, __MAX_ELEMS);
            for (int i = 0; i < lim; i++) {
                if (i > 0) sb.append(',');
                sb.append("{\"kind\":\"primitive\",\"type\":\"short\",\"value\":").append(arr[i]).append('}');
            }
            sb.append(']');
        } else if (obj instanceof Object[]) {
            Object[] arr = (Object[]) obj;
            sb.append(",\"kind\":\"array\",\"className\":"); __appendJsonStr(sb, clsName);
            sb.append(",\"elementType\":\"Object\"");
            __appendObjectElements(sb, arr, queue, visitedInSnap, heapObjs);
        } else if (obj instanceof Enum<?>) {
            sb.append(",\"kind\":\"enum\",\"className\":"); __appendJsonStr(sb, clsName);
            sb.append(",\"enumConstant\":"); __appendJsonStr(sb, ((Enum<?>) obj).name());
        } else if (obj instanceof __JavaVizInspectable) {
            sb.append(",\"kind\":\"object\",\"className\":"); __appendJsonStr(sb, clsName);
            java.util.ArrayList<String> keys = new java.util.ArrayList<>();
            java.util.ArrayList<String> types = new java.util.ArrayList<>();
            java.util.ArrayList<Object> vals = new java.util.ArrayList<>();
            ((__JavaVizInspectable) obj).__vizCollect(keys, types, vals);
            sb.append(",\"fieldOrder\":[");
            for (int i = 0; i < keys.size(); i++) {
                if (i > 0) sb.append(',');
                __appendJsonStr(sb, keys.get(i));
            }
            sb.append("],\"fields\":{");
            for (int i = 0; i < keys.size(); i++) {
                if (i > 0) sb.append(',');
                String k = keys.get(i);
                String t = types.get(i);
                Object v = vals.get(i);
                sb.append(jsonKey(k)).append("{\"name\":"); __appendJsonStr(sb, k);
                sb.append(",\"declaredType\":"); __appendJsonStr(sb, t);
                sb.append(",\"value\":");
                boolean isPrimField = "int".equals(t) || "long".equals(t) || "double".equals(t)
                    || "float".equals(t) || "boolean".equals(t) || "char".equals(t)
                    || "byte".equals(t) || "short".equals(t);
                __appendValJson(sb, v, isPrimField, isPrimField ? t : null, queue, visitedInSnap, heapObjs);
                sb.append('}');
            }
            sb.append('}');
        } else {
            sb.append(",\"kind\":\"object\",\"className\":"); __appendJsonStr(sb, clsName);
            String str;
            try {
                str = String.valueOf(obj);
            } catch (Throwable t) {
                str = clsName;
            }
            if (str.length() > __MAX_STR) str = str.substring(0, __MAX_STR) + "...";
            sb.append(",\"stringValue\":"); __appendJsonStr(sb, str);
        }
        sb.append('}');
        return sb.toString();
    }

    private static void __appendObjectElements(
        StringBuilder sb,
        Object[] arr,
        java.util.ArrayDeque<Object> queue,
        java.util.IdentityHashMap<Object, String> visitedInSnap,
        java.util.ArrayList<Object> heapObjs
    ) {
        sb.append(",\"elements\":[");
        int lim = Math.min(arr.length, __MAX_ELEMS);
        for (int i = 0; i < lim; i++) {
            if (i > 0) sb.append(',');
            __appendValJson(sb, arr[i], false, null, queue, visitedInSnap, heapObjs);
        }
        sb.append(']');
    }

    private static String jsonKey(String k) {
        StringBuilder b = new StringBuilder(k.length() + 4);
        __appendJsonStr(b, k);
        b.append(':');
        return b.toString();
    }

    private static void __appendJsonStr(StringBuilder sb, String s) {
        if (s == null) {
            sb.append("null");
            return;
        }
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            switch (ch) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\b': sb.append("\\b"); break;
                case '\f': sb.append("\\f"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                default:
                    if (ch < 0x20) {
                        sb.append(String.format("\\u%04x", (int) ch));
                    } else {
                        sb.append(ch);
                    }
            }
        }
        sb.append('"');
    }
}
`;

export function instrumentJavaForWasmTrace(
  preparedSource: string,
  mainClass: string,
  wrappedCompactCode: boolean,
  lineOffset: number,
  originalRawSource: string,
): InstrumentedWasmProgram | null {
  let cst: CstNode;
  try {
    cst = parse(preparedSource) as unknown as CstNode;
  } catch {
    return null;
  }

  const ocu = first(cst.children.ordinaryCompilationUnit as CstNode[] | undefined);
  if (!ocu) return null;

  const inserts: SpliceInsert[] = [];
  const replaces: SpliceReplace[] = [];
  const declaredClassNames = new Set<string>();
  const classSuperNames = new Map<string, string>();
  let nextDepthId = 1;
  let nextTempId = 1;

  const toUserLine = (rawLine: number): number => Math.max(1, rawLine - lineOffset);

  // First pass: register all user type names so subclasses know when super.__vizCollect exists
  const collectUserTypeNames = (tdList: CstNode[] | undefined) => {
    if (!tdList) return;
    for (const td of tdList) {
      const cd = first(td.children.classDeclaration as CstNode[] | undefined);
      if (!cd) continue;
      if (cd.children.normalClassDeclaration?.[0]) {
        const nc = cd.children.normalClassDeclaration[0] as CstNode;
        const nameTok = first(
          (nc.children.typeIdentifier?.[0] as CstNode | undefined)?.children.Identifier as
            | IToken[]
            | undefined,
        );
        if (nameTok) {
          declaredClassNames.add(nameTok.image);
          const ext = first(nc.children.classExtends as CstNode[] | undefined);
          if (ext) {
            const supId = first(
              (ext.children.classType?.[0] as CstNode | undefined)?.children.Identifier as
                | IToken[]
                | undefined,
            );
            if (supId) classSuperNames.set(nameTok.image, supId.image);
          }
        }
        collectNestedClassNames(first(nc.children.classBody as CstNode[] | undefined));
      } else if (cd.children.enumDeclaration?.[0]) {
        const ed = cd.children.enumDeclaration[0] as CstNode;
        const nameTok = first(
          (ed.children.typeIdentifier?.[0] as CstNode | undefined)?.children.Identifier as
            | IToken[]
            | undefined,
        );
        if (nameTok) declaredClassNames.add(nameTok.image);
      } else if (cd.children.recordDeclaration?.[0]) {
        const rd = cd.children.recordDeclaration[0] as CstNode;
        const nameTok = first(
          (rd.children.typeIdentifier?.[0] as CstNode | undefined)?.children.Identifier as
            | IToken[]
            | undefined,
        );
        if (nameTok) declaredClassNames.add(nameTok.image);
      }
    }
  };

  const collectNestedClassNames = (classBody: CstNode | undefined) => {
    if (!classBody) return;
    const decls = (classBody.children.classBodyDeclaration ?? []) as CstNode[];
    for (const d of decls) {
      const mem = first(d.children.classMemberDeclaration as CstNode[] | undefined);
      const nc = first(
        (mem?.children.classDeclaration?.[0] as CstNode | undefined)?.children
          .normalClassDeclaration as CstNode[] | undefined,
      );
      if (nc) {
        const tok = first(
          (nc.children.typeIdentifier?.[0] as CstNode | undefined)?.children.Identifier as
            | IToken[]
            | undefined,
        );
        if (tok) declaredClassNames.add(tok.image);
        collectNestedClassNames(first(nc.children.classBody as CstNode[] | undefined));
      }
    }
  };

  collectUserTypeNames(ocu.children.typeDeclaration as CstNode[] | undefined);

  const methodStack: EnclosingMethodContext[] = [];
  const varScopeStack: Array<Map<string, string>> = [];

  const pushScope = () => varScopeStack.push(new Map());
  const popScope = () => varScopeStack.pop();
  const declareVar = (name: string, type: string) => {
    const top = varScopeStack[varScopeStack.length - 1];
    if (top) top.set(name, type);
  };
  const lookupVar = (name: string): string | undefined => {
    for (let i = varScopeStack.length - 1; i >= 0; i--) {
      const t = varScopeStack[i].get(name);
      if (t !== undefined) return t;
    }
    return undefined;
  };

  const injectImplements = (implNode: CstNode | undefined, bodyOpenToken: IToken | undefined) => {
    if (!bodyOpenToken) return;
    if (implNode) {
      const list = first(implNode.children.interfaceTypeList as CstNode[] | undefined);
      const b = getBounds(list ?? implNode);
      if (b) {
        inserts.push({
          offset: b.end,
          side: 'close',
          depth: 0,
          text: ', __JavaVizInspectable',
        });
      }
    } else {
      inserts.push({
        offset: bodyOpenToken.startOffset,
        side: 'open',
        depth: 0,
        text: ' implements __JavaVizInspectable ',
      });
    }
  };

  const parseParamList = (listNode: CstNode | undefined): Array<{ name: string; type: string }> => {
    if (!listNode) return [];
    const params: Array<{ name: string; type: string }> = [];
    const fps = (listNode.children.formalParameter ?? []) as CstNode[];
    for (const fp of fps) {
      const reg = first(fp.children.variableParaRegularParameter as CstNode[] | undefined);
      if (reg) {
        const typeStr = getVarTypeName(first(reg.children.unannType as CstNode[] | undefined), preparedSource);
        const idNode = first(reg.children.variableDeclaratorId as CstNode[] | undefined);
        const tok = first(idNode?.children.Identifier as IToken[] | undefined);
        if (tok && idNode) {
          params.push({ name: tok.image, type: `${typeStr}${getVarDims(idNode)}` });
        }
        continue;
      }
      const varArg = first(fp.children.variableArityParameter as CstNode[] | undefined);
      if (varArg) {
        const typeStr = getVarTypeName(first(varArg.children.unannType as CstNode[] | undefined), preparedSource);
        const tok = first(varArg.children.Identifier as IToken[] | undefined);
        if (tok) params.push({ name: tok.image, type: `${typeStr}[]` });
      }
    }
    return params;
  };

  // Detect simple assignment/update LHS local identifier so we refresh Call Stack variable value
  const detectMutatedLocalIdent = (stmtExprText: string): string | null => {
    const trimmed = stmtExprText.trim();
    const assignMatch = /^([A-Za-z_$][\w$]*)\s*(?:[+\-*/%&|^]?=|<<=|>>=|>>>=)(?!=)/.exec(trimmed);
    if (assignMatch) return assignMatch[1];
    const unaryMatch = /^(?:\+\+|--)\s*([A-Za-z_$][\w$]*)$|^([A-Za-z_$][\w$]*)\s*(?:\+\+|--)$/.exec(trimmed);
    if (unaryMatch) return unaryMatch[1] ?? unaryMatch[2] ?? null;
    return null;
  };

  const scanNonMethodSubnodes = (node: CstNode) => {
    // Only protect lambdas and anonymous classes from outer `return` rewrites
    for (const childList of Object.values(node.children)) {
      if (!Array.isArray(childList)) continue;
      for (const child of childList) {
        if (!isCst(child)) continue;
        if (child.name === 'lambdaExpression' || child.name === 'unqualifiedClassInstanceCreationExpression') {
          continue;
        }
        scanNonMethodSubnodes(child);
      }
    }
  };

  const visitStatement = (stmtNode: CstNode, insideSwitchGroup = false) => {
    const sc = stmtNode.children;

    if (sc.ifStatement?.[0]) {
      const ifs = sc.ifStatement[0] as CstNode;
      const line = toUserLine(getBounds(ifs)?.startLine ?? 1);
      const stmts = (ifs.children.statement ?? []) as CstNode[];
      const thenStmt = stmts[0];
      const elseStmt = ifs.children.Else ? stmts[1] : undefined;

      if (thenStmt) {
        wrapBranchOrLoopStmt(thenStmt, `__JavaVizTracer.__branch(${line}, true);`, false);
      }
      if (elseStmt) {
        const isElseIf = Boolean(elseStmt.children.ifStatement?.length);
        if (isElseIf) {
          visitStatement(elseStmt, false);
        } else {
          wrapBranchOrLoopStmt(elseStmt, `__JavaVizTracer.__branch(${line}, false);`, false);
        }
      }
      return;
    }

    if (sc.forStatement?.[0]) {
      const fs = sc.forStatement[0] as CstNode;
      const line = toUserLine(getBounds(fs)?.startLine ?? 1);
      const fsBounds = getBounds(fs);
      if (!fsBounds) return;

      const blkId = `__vzBlk_${nextTempId++}`;
      const depth = nextDepthId++;
      inserts.push({
        offset: fsBounds.start,
        side: 'open',
        depth,
        text: `int ${blkId} = __JavaVizTracer.__enterBlock("loop", "for"); try { `,
      });
      inserts.push({
        offset: fsBounds.end,
        side: 'close',
        depth,
        text: ` } finally { __JavaVizTracer.__exitBlock(${blkId}); }`,
      });

      pushScope();
      if (fs.children.basicForStatement?.[0]) {
        const bfs = fs.children.basicForStatement[0] as CstNode;
        const init = first(bfs.children.forInit as CstNode[] | undefined);
        const lvd = first(init?.children.localVariableDeclaration as CstNode[] | undefined);
        const loopVars: Array<{ name: string; type: string }> = [];
        if (lvd) {
          const baseType = getVarTypeName(
            first(lvd.children.localVariableType as CstNode[] | undefined) ??
              first(lvd.children.unannType as CstNode[] | undefined),
            preparedSource,
          );
          for (const d of extractDeclarators(first(lvd.children.variableDeclaratorList as CstNode[] | undefined), baseType)) {
            if (d.hasInit) {
              declareVar(d.name, d.fullType);
              loopVars.push({ name: d.name, type: d.fullType });
            }
          }
        }
        const bodyStmt = first(bfs.children.statement as CstNode[] | undefined);
        const preSync = [
          `__JavaVizTracer.__loopStep(${line}, "for");`,
          ...loopVars.map(
            (v) => `__JavaVizTracer.__setVar(${javaStringLiteral(v.name)}, ${javaStringLiteral(v.type)}, ${v.name});`,
          ),
        ].join(' ');
        if (bodyStmt) wrapBranchOrLoopStmt(bodyStmt, preSync, false);
      } else if (fs.children.enhancedForStatement?.[0]) {
        const efs = fs.children.enhancedForStatement[0] as CstNode;
        const lvd = first(efs.children.localVariableDeclaration as CstNode[] | undefined);
        const loopVars: Array<{ name: string; type: string }> = [];
        if (lvd) {
          const baseType = getVarTypeName(
            first(lvd.children.localVariableType as CstNode[] | undefined) ??
              first(lvd.children.unannType as CstNode[] | undefined),
            preparedSource,
          );
          for (const d of extractDeclarators(first(lvd.children.variableDeclaratorList as CstNode[] | undefined), baseType)) {
            declareVar(d.name, d.fullType);
            loopVars.push({ name: d.name, type: d.fullType });
          }
        }
        const bodyStmt = first(efs.children.statement as CstNode[] | undefined);
        const preSync = [
          `__JavaVizTracer.__loopStep(${line}, "for-each");`,
          ...loopVars.map(
            (v) => `__JavaVizTracer.__setVar(${javaStringLiteral(v.name)}, ${javaStringLiteral(v.type)}, ${v.name});`,
          ),
        ].join(' ');
        if (bodyStmt) wrapBranchOrLoopStmt(bodyStmt, preSync, false);
      }
      popScope();
      return;
    }

    if (sc.whileStatement?.[0]) {
      const ws = sc.whileStatement[0] as CstNode;
      const line = toUserLine(getBounds(ws)?.startLine ?? 1);
      const bodyStmt = first(ws.children.statement as CstNode[] | undefined);
      if (bodyStmt) {
        wrapBranchOrLoopStmt(bodyStmt, `__JavaVizTracer.__loopStep(${line}, "while");`, false);
      }
      return;
    }

    const swt = first(sc.statementWithoutTrailingSubstatement as CstNode[] | undefined);
    if (!swt) return;
    const swtc = swt.children;

    if (swtc.block?.[0]) {
      visitBlock(swtc.block[0] as CstNode, null);
      return;
    }

    if (swtc.doStatement?.[0]) {
      const ds = swtc.doStatement[0] as CstNode;
      const line = toUserLine(getBounds(ds)?.startLine ?? 1);
      const bodyStmt = first(ds.children.statement as CstNode[] | undefined);
      if (bodyStmt) {
        wrapBranchOrLoopStmt(bodyStmt, `__JavaVizTracer.__loopStep(${line}, "do-while");`, false);
      }
      return;
    }

    if (swtc.tryStatement?.[0]) {
      const ts = swtc.tryStatement[0] as CstNode;
      const twr = first(ts.children.tryWithResourcesStatement as CstNode[] | undefined);
      const tryNode = twr ?? ts;
      const tryBlk = first(tryNode.children.block as CstNode[] | undefined);
      if (tryBlk) visitBlock(tryBlk, null);
      const catches = first(tryNode.children.catches as CstNode[] | undefined);
      if (catches) {
        for (const cc of (catches.children.catchClause ?? []) as CstNode[]) {
          const fp = first(cc.children.catchFormalParameter as CstNode[] | undefined);
          const tok = first(
            (fp?.children.variableDeclaratorId?.[0] as CstNode | undefined)?.children.Identifier as
              | IToken[]
              | undefined,
          );
          const catchLine = toUserLine(getBounds(cc)?.startLine ?? 1);
          const blk = first(cc.children.block as CstNode[] | undefined);
          if (blk) {
            const pre = tok
              ? `__JavaVizTracer.__catchStep(${catchLine}, ${tok.image}); __JavaVizTracer.__setVar(${javaStringLiteral(tok.image)}, "Throwable", ${tok.image});`
              : `__JavaVizTracer.__catchStep(${catchLine}, null);`;
            visitBlock(blk, pre);
          }
        }
      }
      const fin = first(tryNode.children.finally as CstNode[] | undefined);
      const finBlk = first(fin?.children.block as CstNode[] | undefined);
      if (finBlk) visitBlock(finBlk, null);
      return;
    }

    if (swtc.switchStatement?.[0]) {
      const ss = swtc.switchStatement[0] as CstNode;
      const sb = first(ss.children.switchBlock as CstNode[] | undefined);
      for (const grp of (sb?.children.switchBlockStatementGroup ?? []) as CstNode[]) {
        const bss = first(grp.children.blockStatements as CstNode[] | undefined);
        if (bss) {
          pushScope();
          visitBlockStatements(bss, true);
          popScope();
        }
      }
      return;
    }

    if (swtc.returnStatement?.[0]) {
      const rs = swtc.returnStatement[0] as CstNode;
      const enclosing = methodStack[methodStack.length - 1];
      if (!enclosing || enclosing.isBarrier) return;
      const rb = getBounds(rs);
      if (!rb) return;
      const line = toUserLine(rb.startLine);
      const exprNode = first(rs.children.expression as CstNode[] | undefined);

      if (!exprNode || enclosing.isVoid || enclosing.isConstructor) {
        replaces.push({
          start: rb.start,
          end: rb.end,
          text: `{ __JavaVizTracer.__emitReturnVoid(${line}); return; }`,
        });
      } else {
        const eb = getBounds(exprNode);
        if (!eb) return;
        const exprSlice = preparedSource.slice(eb.start, eb.end);
        const tmpName = `__vzRet_${nextTempId++}`;
        replaces.push({
          start: rb.start,
          end: rb.end,
          text: `{ ${enclosing.returnType} ${tmpName} = ${exprSlice}; __JavaVizTracer.__emitReturn(${line}, ${tmpName}); return ${tmpName}; }`,
        });
      }
      return;
    }

    if (swtc.throwStatement?.[0] || swtc.breakStatement?.[0] || swtc.continueStatement?.[0] || swtc.emptyStatement?.[0]) {
      return;
    }

    if (swtc.expressionStatement?.[0]) {
      const es = swtc.expressionStatement[0] as CstNode;
      const eb = getBounds(es);
      if (!eb) return;
      const line = toUserLine(eb.startLine);
      const rawExpr = preparedSource.slice(eb.start, eb.end).replace(/;\s*$/, '').trim();
      scanNonMethodSubnodes(es);

      // Avoid emitting extra `step` after System.out/err prints (PrintStream capture emits output step)
      const isSysPrint = /^System\.(out|err)\./.test(rawExpr);
      const mutated = detectMutatedLocalIdent(rawExpr);
      const knownType = mutated ? lookupVar(mutated) : undefined;
      const syncVar =
        mutated && knownType
          ? ` __JavaVizTracer.__setVar(${javaStringLiteral(mutated)}, ${javaStringLiteral(knownType)}, ${mutated});`
          : '';
      const stepKind = /\.[\w$]+\s*(?:[+\-*/%&|^]?=|\+\+|--)/.test(rawExpr)
        ? 'field-write'
        : /\]\s*(?:[+\-*/%&|^]?=|\+\+|--)/.test(rawExpr)
          ? 'array-write'
          : mutated
            ? 'var-assign'
            : 'step';
      const detailPreview = rawExpr.length > 56 ? `${rawExpr.slice(0, 53)}...` : rawExpr;
      const stepEmit = isSysPrint
        ? ''
        : ` __JavaVizTracer.__step(${line}, ${javaStringLiteral(stepKind)}, ${javaStringLiteral(
            stepKind === 'field-write'
              ? 'Field Update'
              : stepKind === 'array-write'
                ? 'Array Update'
                : stepKind === 'var-assign'
                  ? `Assign ${mutated}`
                  : 'Execute',
          )}, ${javaStringLiteral(detailPreview)});`;

      if (syncVar || stepEmit) {
        inserts.push({
          offset: eb.end,
          side: 'close',
          depth: insideSwitchGroup ? 0 : nextDepthId++,
          text: `${syncVar}${stepEmit}`,
        });
      }
    }
  };

  const wrapBranchOrLoopStmt = (stmtNode: CstNode, preInject: string, insideSwitch: boolean) => {
    const swt = first(stmtNode.children.statementWithoutTrailingSubstatement as CstNode[] | undefined);
    const blk = first(swt?.children.block as CstNode[] | undefined);
    if (blk) {
      visitBlock(blk, preInject);
      return;
    }
    const b = getBounds(stmtNode);
    if (!b) return;
    const depth = nextDepthId++;
    inserts.push({ offset: b.start, side: 'open', depth, text: `{ ${preInject} ` });
    inserts.push({ offset: b.end, side: 'close', depth, text: ` }` });
    pushScope();
    visitStatement(stmtNode, insideSwitch);
    popScope();
  };

  const visitBlockStatements = (bss: CstNode, insideSwitchGroup = false) => {
    const items = (bss.children.blockStatement ?? []) as CstNode[];
    for (const bs of items) {
      if (bs.children.localVariableDeclarationStatement?.[0]) {
        const lvds = bs.children.localVariableDeclarationStatement[0] as CstNode;
        const lb = getBounds(lvds);
        if (!lb) continue;
        const lvd = first(lvds.children.localVariableDeclaration as CstNode[] | undefined);
        const typeStr = getVarTypeName(
          first(lvd?.children.localVariableType as CstNode[] | undefined) ??
            first(lvd?.children.unannType as CstNode[] | undefined),
          preparedSource,
        );
        const decls = extractDeclarators(
          first(lvd?.children.variableDeclaratorList as CstNode[] | undefined),
          typeStr,
        );
        const initCalls: string[] = [];
        for (const d of decls) {
          declareVar(d.name, d.fullType);
          if (d.hasInit) {
            initCalls.push(
              `__JavaVizTracer.__setVar(${javaStringLiteral(d.name)}, ${javaStringLiteral(d.fullType)}, ${d.name});`,
            );
          }
        }
        const line = toUserLine(lb.startLine);
        const namesLabel = decls.map((d) => d.name).join(', ');
        const syncCode =
          initCalls.length > 0
            ? ` ${initCalls.join(' ')} __JavaVizTracer.__step(${line}, "var-declare", ${javaStringLiteral(
                `Declare ${typeStr} ${namesLabel}`,
              )}, ${javaStringLiteral(`Line ${line}`)});`
            : ` __JavaVizTracer.__step(${line}, "var-declare", ${javaStringLiteral(
                `Declare ${typeStr} ${namesLabel}`,
              )}, ${javaStringLiteral(`Uninitialized ${namesLabel}`)});`;
        inserts.push({
          offset: lb.end,
          side: 'close',
          depth: nextDepthId++,
          text: syncCode,
        });
      } else if (bs.children.statement?.[0]) {
        visitStatement(bs.children.statement[0] as CstNode, insideSwitchGroup);
      }
    }
  };

  const visitBlock = (blk: CstNode, preInject: string | null) => {
    const lCurly = first(blk.children.LCurly as IToken[] | undefined);
    const rCurly = first(blk.children.RCurly as IToken[] | undefined);
    if (!lCurly || !rCurly) return;

    const depth = nextDepthId++;
    if (preInject) {
      inserts.push({
        offset: lCurly.startOffset + 1,
        side: 'open',
        depth,
        text: ` ${preInject}`,
      });
    }
    const bss = first(blk.children.blockStatements as CstNode[] | undefined);
    if (bss) {
      pushScope();
      visitBlockStatements(bss, false);
      popScope();
    }
  };

  const instrumentExecutableBody = (
    bodyNode: CstNode,
    ctx: EnclosingMethodContext,
    params: Array<{ name: string; type: string }>,
    hasExplicitCtorCall: boolean,
  ) => {
    const lCurly = first(bodyNode.children.LCurly as IToken[] | undefined);
    const rCurly = first(bodyNode.children.RCurly as IToken[] | undefined);
    if (!lCurly || !rCurly) return;

    const bodyBounds = getBounds(bodyNode);
    const line = toUserLine(bodyBounds?.startLine ?? 1);
    const explicitCtor = hasExplicitCtorCall
      ? first(bodyNode.children.explicitConstructorInvocation as CstNode[] | undefined)
      : undefined;
    const explicitBounds = explicitCtor ? getBounds(explicitCtor) : null;
    const tryOpenOffset = explicitBounds ? explicitBounds.end : lCurly.startOffset + 1;

    const sig = `${ctx.methodName}(${params.map((p) => p.type).join(', ')})`;
    const thisArg = ctx.isStatic ? 'null' : 'this';
    const paramCalls = params
      .map(
        (p) =>
          `__JavaVizTracer.__setVar(${javaStringLiteral(p.name)}, ${javaStringLiteral(p.type)}, ${p.name});`,
      )
      .join(' ');
    const callEventTitle = ctx.isConstructor
      ? `new ${ctx.className}(...)`
      : `${ctx.className}.${ctx.methodName}()`;

    const tryDepth = nextDepthId++;
    const enterCode =
      ` __JavaVizTracer.__enter(${line}, ${javaStringLiteral(ctx.className)}, ${javaStringLiteral(
        ctx.methodName,
      )}, ${javaStringLiteral(sig)}, ${ctx.isStatic}, ${ctx.isConstructor}, ${thisArg}); ` +
      `${paramCalls} ` +
      `__JavaVizTracer.__step(${line}, ${javaStringLiteral(
        ctx.isConstructor ? 'constructor' : 'call',
      )}, ${javaStringLiteral(callEventTitle)}, ${javaStringLiteral(`Entered ${sig}`)}); `;

    if (tryOpenOffset >= rCurly.startOffset) {
      inserts.push({
        offset: tryOpenOffset,
        side: 'open',
        depth: tryDepth,
        text: `${enterCode} __JavaVizTracer.__exitFrame(${line}); `,
      });
      return;
    }

    inserts.push({
      offset: tryOpenOffset,
      side: 'open',
      depth: tryDepth,
      text: `${enterCode}try { `,
    });
    inserts.push({
      offset: rCurly.startOffset,
      side: 'close',
      depth: tryDepth,
      text: ` } catch (RuntimeException | Error __vzEx) { __JavaVizTracer.__emitError(${line}, __vzEx); throw __vzEx; } finally { __JavaVizTracer.__exitFrame(${line}); } `,
    });

    methodStack.push(ctx);
    pushScope();
    for (const p of params) {
      declareVar(p.name, p.type);
    }

    if (hasExplicitCtorCall) {
      const bss = first(bodyNode.children.blockStatements as CstNode[] | undefined);
      if (bss) visitBlockStatements(bss, false);
    } else {
      const bss = first(bodyNode.children.blockStatements as CstNode[] | undefined);
      if (bss) visitBlockStatements(bss, false);
    }

    popScope();
    methodStack.pop();
  };

  const appendVizCollectMethod = (
    bodyCloseTok: IToken | undefined,
    fields: DeclaredField[],
    superClassName: string | undefined,
    needsLeadingSemi = false,
  ) => {
    if (!bodyCloseTok) return;
    const superCall =
      superClassName && declaredClassNames.has(superClassName)
        ? 'super.__vizCollect(_k, _t, _v); '
        : '';
    const fieldAdds = fields
      .filter((f) => !f.isStatic)
      .map(
        (f) =>
          `_k.add(${javaStringLiteral(f.name)}); _t.add(${javaStringLiteral(f.type)}); _v.add(this.${f.name});`,
      )
      .join(' ');
    const recordAdds = '';
    const semi = needsLeadingSemi ? '; ' : '';
    inserts.push({
      offset: bodyCloseTok.startOffset,
      side: 'close',
      depth: 0,
      text: `\n${semi}@Override public void __vizCollect(java.util.List<String> _k, java.util.List<String> _t, java.util.List<Object> _v) { ${superCall}${fieldAdds}${recordAdds} }\n`,
    });
  };

  const processClassDeclaration = (cd: CstNode) => {
    if (cd.children.normalClassDeclaration?.[0]) {
      const nc = cd.children.normalClassDeclaration[0] as CstNode;
      const clsName =
        first(
          (nc.children.typeIdentifier?.[0] as CstNode | undefined)?.children.Identifier as
            | IToken[]
            | undefined,
        )?.image ?? 'Class';
      const classBody = first(nc.children.classBody as CstNode[] | undefined);
      const bodyOpenTok = first(classBody?.children.LCurly as IToken[] | undefined);
      const bodyCloseTok = first(classBody?.children.RCurly as IToken[] | undefined);
      injectImplements(first(nc.children.classImplements as CstNode[] | undefined), bodyOpenTok);

      const fields: DeclaredField[] = [];
      for (const decl of (classBody?.children.classBodyDeclaration ?? []) as CstNode[]) {
        const mem = first(decl.children.classMemberDeclaration as CstNode[] | undefined);
        const ctor = first(decl.children.constructorDeclaration as CstNode[] | undefined);

        if (ctor) {
          const cDecl = first(ctor.children.constructorDeclarator as CstNode[] | undefined);
          const params = parseParamList(first(cDecl?.children.formalParameterList as CstNode[] | undefined));
          const cBody = first(ctor.children.constructorBody as CstNode[] | undefined);
          if (cBody) {
            instrumentExecutableBody(
              cBody,
              {
                className: clsName,
                methodName: clsName,
                returnType: 'void',
                isVoid: true,
                isStatic: false,
                isConstructor: true,
              },
              params,
              Boolean(cBody.children.explicitConstructorInvocation?.length),
            );
          }
          continue;
        }

        if (!mem) continue;
        if (mem.children.fieldDeclaration?.[0]) {
          const fd = mem.children.fieldDeclaration[0] as CstNode;
          const isStatic = hasMod(fd.children.fieldModifier as CstNode[] | undefined, 'Static');
          const baseType = getVarTypeName(first(fd.children.unannType as CstNode[] | undefined), preparedSource);
          for (const d of extractDeclarators(first(fd.children.variableDeclaratorList as CstNode[] | undefined), baseType)) {
            fields.push({ name: d.name, type: d.fullType, isStatic });
          }
        } else if (mem.children.methodDeclaration?.[0]) {
          const md = mem.children.methodDeclaration[0] as CstNode;
          const mMods = md.children.methodModifier as CstNode[] | undefined;
          const isStatic = hasMod(mMods, 'Static');
          const mHeader = first(md.children.methodHeader as CstNode[] | undefined);
          const mBody = first(md.children.methodBody as CstNode[] | undefined);
          const blk = first(mBody?.children.block as CstNode[] | undefined);
          if (!mHeader || !blk) continue;

          const res = first(mHeader.children.result as CstNode[] | undefined);
          const isVoid = Boolean(res?.children.Void?.length);
          const returnType = isVoid
            ? 'void'
            : getVarTypeName(first(res?.children.unannType as CstNode[] | undefined), preparedSource);
          // Skip nested `record Name(...) {}` misparsed as a method returning `record`
          if (returnType === 'record') {
            const mhBounds = getBounds(mHeader);
            if (mhBounds && /\brecord\s+/.test(preparedSource.slice(mhBounds.start, mhBounds.end))) {
              continue;
            }
          }
          const decl = first(mHeader.children.methodDeclarator as CstNode[] | undefined);
          const mName = first(decl?.children.Identifier as IToken[] | undefined)?.image ?? 'method';
          const params = parseParamList(first(decl?.children.formalParameterList as CstNode[] | undefined));

          instrumentExecutableBody(
            blk,
            {
              className: clsName,
              methodName: mName,
              returnType,
              isVoid,
              isStatic,
              isConstructor: false,
            },
            params,
            false,
          );
        } else if (mem.children.classDeclaration?.[0]) {
          processClassDeclaration(mem.children.classDeclaration[0] as CstNode);
        }
      }

      appendVizCollectMethod(bodyCloseTok, fields, classSuperNames.get(clsName), false);
    } else if (cd.children.enumDeclaration?.[0]) {
      const ed = cd.children.enumDeclaration[0] as CstNode;
      const enumBody = first(ed.children.enumBody as CstNode[] | undefined);
      const bodyOpenTok = first(enumBody?.children.LCurly as IToken[] | undefined);
      const bodyCloseTok = first(enumBody?.children.RCurly as IToken[] | undefined);
      injectImplements(first(ed.children.classImplements as CstNode[] | undefined), bodyOpenTok);
      const hasBodyDecls = Boolean(enumBody?.children.enumBodyDeclarations?.length);
      appendVizCollectMethod(bodyCloseTok, [], undefined, !hasBodyDecls);
    } else if (cd.children.recordDeclaration?.[0]) {
      const rd = cd.children.recordDeclaration[0] as CstNode;
      const recName =
        first(
          (rd.children.typeIdentifier?.[0] as CstNode | undefined)?.children.Identifier as
            | IToken[]
            | undefined,
        )?.image ?? 'Record';
      const recHeader = first(rd.children.recordHeader as CstNode[] | undefined);
      const recBody = first(rd.children.recordBody as CstNode[] | undefined);
      const bodyOpenTok = first(recBody?.children.LCurly as IToken[] | undefined);
      const bodyCloseTok = first(recBody?.children.RCurly as IToken[] | undefined);
      injectImplements(first(rd.children.classImplements as CstNode[] | undefined), bodyOpenTok);

      const recFields: DeclaredField[] = [];
      const compList = first(recHeader?.children.recordComponentList as CstNode[] | undefined);
      for (const rc of (compList?.children.recordComponent ?? []) as CstNode[]) {
        const typeStr = getVarTypeName(first(rc.children.unannType as CstNode[] | undefined), preparedSource);
        const tok =
          first(rc.children.Identifier as IToken[] | undefined) ??
          first(
            (rc.children.variableArityRecordComponent?.[0] as CstNode | undefined)?.children
              .Identifier as IToken[] | undefined,
          );
        if (tok) recFields.push({ name: `${tok.image}()`, type: typeStr, isStatic: false });
      }
      if (bodyCloseTok) {
        const adds = recFields
          .map(
            (f) =>
              `_k.add(${javaStringLiteral(f.name.replace('()', ''))}); _t.add(${javaStringLiteral(
                f.type,
              )}); _v.add(this.${f.name});`,
          )
          .join(' ');
        inserts.push({
          offset: bodyCloseTok.startOffset,
          side: 'close',
          depth: 0,
          text: `\n@Override public void __vizCollect(java.util.List<String> _k, java.util.List<String> _t, java.util.List<Object> _v) { ${adds} }\n`,
        });
      }
      // Also instrument record methods if any
      for (const rbd of (recBody?.children.recordBodyDeclaration ?? []) as CstNode[]) {
        const mem = first(
          (rbd.children.classBodyDeclaration?.[0] as CstNode | undefined)?.children
            .classMemberDeclaration as CstNode[] | undefined,
        );
        if (mem?.children.methodDeclaration?.[0]) {
          const md = mem.children.methodDeclaration[0] as CstNode;
          const mHeader = first(md.children.methodHeader as CstNode[] | undefined);
          const mBody = first(md.children.methodBody as CstNode[] | undefined);
          const blk = first(mBody?.children.block as CstNode[] | undefined);
          if (!mHeader || !blk) continue;
          const isStatic = hasMod(md.children.methodModifier as CstNode[] | undefined, 'Static');
          const res = first(mHeader.children.result as CstNode[] | undefined);
          const isVoid = Boolean(res?.children.Void?.length);
          const returnType = isVoid
            ? 'void'
            : getVarTypeName(first(res?.children.unannType as CstNode[] | undefined), preparedSource);
          // Skip nested `record Name(...) {}` misparsed as a method returning `record`
          if (returnType === 'record') {
            const mhBounds = getBounds(mHeader);
            if (mhBounds && /\brecord\s+/.test(preparedSource.slice(mhBounds.start, mhBounds.end))) {
              continue;
            }
          }
          const decl = first(mHeader.children.methodDeclarator as CstNode[] | undefined);
          const mName = first(decl?.children.Identifier as IToken[] | undefined)?.image ?? 'method';
          const params = parseParamList(first(decl?.children.formalParameterList as CstNode[] | undefined));
          instrumentExecutableBody(
            blk,
            { className: recName, methodName: mName, returnType, isVoid, isStatic, isConstructor: false },
            params,
            false,
          );
        }
      }
    }
  };

  for (const td of (ocu.children.typeDeclaration ?? []) as CstNode[]) {
    if (td.children.classDeclaration?.[0]) {
      processClassDeclaration(td.children.classDeclaration[0] as CstNode);
    }
  }

  // Apply replacements & insertions without offset collisions
  type TextOp =
    | { kind: 'replace'; start: number; end: number; text: string }
    | { kind: 'insert'; offset: number; side: 'open' | 'close'; depth: number; text: string };

  const ops: TextOp[] = [
    ...replaces.map((r) => ({ kind: 'replace' as const, start: r.start, end: r.end, text: r.text })),
    ...inserts.map((ins) => ({
      kind: 'insert' as const,
      offset: ins.offset,
      side: ins.side,
      depth: ins.depth,
      text: ins.text,
    })),
  ];

  // For clean ordering: apply slices from end to start, grouping inserts by offset
  const insertGroups = new Map<number, SpliceInsert[]>();
  for (const ins of inserts) {
    const arr = insertGroups.get(ins.offset) ?? [];
    arr.push(ins);
    insertGroups.set(ins.offset, arr);
  }

  // Combine replaces (disjoint return statements) and insert points in one left-to-right walk
  const sortedReplaces = [...replaces].sort((a, b) => a.start - b.start);
  const sortedInsertOffsets = [...insertGroups.keys()].sort((a, b) => a - b);

  const renderInsertsAt = (offset: number): string => {
    const grp = insertGroups.get(offset);
    if (!grp) return '';
    // Closing wrappers flush innermost-first (higher depth first), BEFORE opening wrappers (lower depth first)
    const closes = grp.filter((g) => g.side === 'close').sort((a, b) => b.depth - a.depth);
    const opens = grp.filter((g) => g.side === 'open').sort((a, b) => a.depth - b.depth);
    return [...closes, ...opens].map((g) => g.text).join('');
  };

  let out = '';
  let cursor = 0;
  let rIdx = 0;
  let iIdx = 0;

  while (cursor < preparedSource.length || iIdx < sortedInsertOffsets.length) {
    const nextReplace = sortedReplaces[rIdx];
    const nextInsOffset = sortedInsertOffsets[iIdx];

    if (
      nextReplace &&
      (nextInsOffset === undefined || nextReplace.start < nextInsOffset)
    ) {
      out += preparedSource.slice(cursor, nextReplace.start);
      out += nextReplace.text;
      cursor = nextReplace.end;
      // Drop any inserts strictly inside replaced span
      while (iIdx < sortedInsertOffsets.length && sortedInsertOffsets[iIdx] < nextReplace.end) {
        iIdx++;
      }
      rIdx++;
      continue;
    }

    if (nextInsOffset !== undefined) {
      if (nextInsOffset >= cursor) {
        out += preparedSource.slice(cursor, nextInsOffset);
        out += renderInsertsAt(nextInsOffset);
        cursor = nextInsOffset;
      }
      iIdx++;
      continue;
    }

    break;
  }

  out += preparedSource.slice(cursor);
  out += '\n' + JAVA_TRACER_RUNTIME;

  let visualProgram: JavaProgram | undefined;
  try {
    const parsed = parseJavaProgram(originalRawSource);
    if (parsed.program) {
      visualProgram = parsed.program;
    }
  } catch {
    visualProgram = undefined;
  }

  void ops;
  return {
    instrumentedSource: out,
    normalizedSource: preparedSource,
    mainClass,
    wrappedCompactCode,
    lineOffset,
    visualProgram,
    classes: [...declaredClassNames],
  };
}

interface RawTraceFrame {
  id: string;
  methodName: string;
  className: string;
  signature: string;
  isStatic: boolean;
  isConstructor: boolean;
  depth: number;
  thisRef: string | null;
  returnValue?: JavaValue;
  scopes: Array<{
    id: string;
    kind: ScopeSnapshot['kind'];
    label: string;
    variables: VariableSnapshot[];
  }>;
}

interface RawTracePayload {
  line: number;
  kind: StepEventKind;
  title: string;
  detail: string;
  io?: { s: 'out' | 'err'; t: string };
  frames: RawTraceFrame[];
  heap: HeapObject[];
}

export function sanitizeRawVal(val: unknown): JavaValue {
  if (!val || typeof val !== 'object') return { kind: 'null' };
  const v = val as Record<string, unknown>;
  if (v.kind === 'primitive') {
    return {
      kind: 'primitive',
      type: (v.type as PrimitiveTypeName) ?? 'int',
      value: v.value as number | boolean | string,
    };
  }
  if (v.kind === 'ref' && typeof v.heapId === 'string') {
    return {
      kind: 'ref',
      heapId: v.heapId,
      typeHint: typeof v.typeHint === 'string' ? v.typeHint : undefined,
    };
  }
  return { kind: 'null' };
}

export function sanitizeHeapObject(raw: unknown, stepIndex: number): HeapObject | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string') return null;
  const kind = (typeof o.kind === 'string' ? o.kind : 'object') as HeapObjectKind;
  const fieldsRaw = o.fields as Record<string, Record<string, unknown>> | undefined;
  const fields: Record<string, FieldSnapshot> | undefined = fieldsRaw
    ? Object.fromEntries(
        Object.entries(fieldsRaw).map(([k, f]) => [
          k,
          {
            name: typeof f.name === 'string' ? f.name : k,
            declaredType: typeof f.declaredType === 'string' ? f.declaredType : 'Object',
            value: sanitizeRawVal(f.value),
          },
        ]),
      )
    : undefined;

  return {
    id: o.id,
    kind,
    className: typeof o.className === 'string' ? o.className : 'Object',
    elementType: typeof o.elementType === 'string' ? o.elementType : undefined,
    fieldOrder: Array.isArray(o.fieldOrder) ? (o.fieldOrder as string[]) : undefined,
    fields,
    elements: Array.isArray(o.elements) ? o.elements.map(sanitizeRawVal) : undefined,
    entries: Array.isArray(o.entries)
      ? (o.entries as Array<{ key: unknown; value: unknown }>).map((e) => ({
          key: sanitizeRawVal(e.key),
          value: sanitizeRawVal(e.value),
        }))
      : undefined,
    stringValue: typeof o.stringValue === 'string' ? o.stringValue : undefined,
    enumConstant: typeof o.enumConstant === 'string' ? o.enumConstant : undefined,
    scannerState:
      o.scannerState && typeof o.scannerState === 'object'
        ? (o.scannerState as HeapObject['scannerState'])
        : undefined,
    createdAtStep: stepIndex,
    lastModifiedStep: stepIndex,
  };
}

export interface ParsedWasmTraceOutput {
  cleanStdout: string;
  trace: ExecutionTrace | null;
}

export function buildExecutionTraceFromWasmOutput(
  originalRawSource: string,
  meta: {
    program?: JavaProgram;
    classes: string[];
    mainClass: string;
  },
  rawStdout: string,
  rawStderr: string,
  ok: boolean,
  errorInfo: EngineErrorInfo | null,
  timings: { compileMs?: number; generateMs?: number; runMs?: number },
): ParsedWasmTraceOutput {
  const lines = rawStdout.split(/\r?\n/);
  const cleanOutChunks: string[] = [];
  const snapshots: ExecutionSnapshot[] = [];
  const outputEntries: OutputEntry[] = [];
  let runningStdout = '';
  let maxDepth = 0;
  const seenHeapIds = new Set<string>();
  const heapFirstStep = new Map<string, number>();
  const methodsSeen = new Set<string>();
  let nextOutId = 1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('__VIZ__:')) {
      const jsonStr = line.slice('__VIZ__:'.length);
      let payload: RawTracePayload;
      try {
        payload = JSON.parse(jsonStr) as RawTracePayload;
      } catch {
        continue;
      }

      const stepIdx = snapshots.length;
      if (payload.io) {
        runningStdout += payload.io.s === 'out' ? payload.io.t : '';
        cleanOutChunks.push(payload.io.t);
        outputEntries.push({
          id: `wasm-io-${nextOutId++}`,
          text: payload.io.t,
          stream: payload.io.s,
          stepIndex: stepIdx,
          line: payload.line || 1,
        });
      }

      const callStack: StackFrameSnapshot[] = (payload.frames ?? []).map((f) => {
        methodsSeen.add(f.id);
        return {
          id: f.id,
          methodName: f.methodName,
          className: f.className,
          signature: f.signature,
          isStatic: f.isStatic,
          isConstructor: f.isConstructor,
          depth: f.depth,
          thisRef: f.thisRef,
          returnValue: f.returnValue ? sanitizeRawVal(f.returnValue) : undefined,
          scopes: (f.scopes ?? []).map((s) => ({
            id: s.id,
            kind: s.kind || 'block',
            label: s.label || s.kind,
            variables: (s.variables ?? []).map((v) => ({
              name: v.name,
              declaredType: v.declaredType,
              value: sanitizeRawVal(v.value),
              scopeDepth: 0,
            })),
          })),
        };
      });
      maxDepth = Math.max(maxDepth, callStack.length);

      const heap: Record<string, HeapObject> = {};
      const heapOrder: string[] = [];
      for (const hRaw of payload.heap ?? []) {
        const obj = sanitizeHeapObject(hRaw, stepIdx);
        if (!obj) continue;
        seenHeapIds.add(obj.id);
        if (!heapFirstStep.has(obj.id)) {
          heapFirstStep.set(obj.id, stepIdx);
        }
        obj.createdAtStep = heapFirstStep.get(obj.id) ?? stepIdx;
        heap[obj.id] = obj;
        heapOrder.push(obj.id);
      }

      const prevSnap = snapshots[snapshots.length - 1];
      const statics: Record<string, Record<string, FieldSnapshot>> = {};
      const { changedHeapIds, changedVarKeys, changedStaticKeys } = computeSnapshotDiffs(
        prevSnap,
        callStack,
        statics,
        heap,
        heapOrder,
      );

      const lineNum = typeof payload.line === 'number' && payload.line > 0 ? payload.line : 1;
      const loc: SourceLocation = {
        startLine: lineNum,
        startColumn: 1,
        endLine: lineNum,
        endColumn: 1,
        startOffset: 0,
        endOffset: 0,
      };

      snapshots.push({
        stepIndex: stepIdx,
        event: {
          kind: payload.kind || 'step',
          title: payload.title || 'Step',
          detail: payload.detail || '',
          loc,
        },
        activeLine: lineNum,
        activeRange: loc,
        callStack,
        heap,
        heapOrder,
        statics,
        stdout: runningStdout,
        outputEntries: outputEntries.map((e) => ({ ...e })),
        changedHeapIds,
        changedVarKeys,
        changedStaticKeys,
        edges: computeMemoryEdges(callStack, statics, heap),
      });
    } else if (line.startsWith('__VIZ_TEXT__:')) {
      try {
        const chunk = JSON.parse(line.slice('__VIZ_TEXT__:'.length)) as {
          s: 'out' | 'err';
          t: string;
        };
        if (chunk.t) {
          if (chunk.s === 'out') runningStdout += chunk.t;
          cleanOutChunks.push(chunk.t);
          outputEntries.push({
            id: `wasm-io-${nextOutId++}`,
            text: chunk.t,
            stream: chunk.s,
            stepIndex: Math.max(0, snapshots.length - 1),
            line: snapshots[snapshots.length - 1]?.activeLine ?? 1,
          });
        }
      } catch {
        // ignore malformed marker
      }
    } else if (line.length > 0 || (i < lines.length - 1 && !lines[i + 1]?.startsWith('__VIZ_'))) {
      if (line.length > 0) {
        const text = `${line}\n`;
        runningStdout += text;
        cleanOutChunks.push(text);
        outputEntries.push({
          id: `wasm-raw-${nextOutId++}`,
          text,
          stream: 'out',
          stepIndex: Math.max(0, snapshots.length - 1),
          line: 1,
        });
      }
    }
  }

  // Update final snapshot with complete stdout/outputEntries emitted after trace cap
  if (snapshots.length > 0) {
    const last = snapshots[snapshots.length - 1];
    last.stdout = runningStdout;
    last.outputEntries = outputEntries.map((e) => ({ ...e }));
  }

  if (snapshots.length === 0) {
    return { cleanStdout: rawStdout, trace: null };
  }

  if (!ok && rawStderr.trim()) {
    const errLine = errorInfo?.line ?? snapshots[snapshots.length - 1]?.activeLine ?? 1;
    const errStep = snapshots.length;
    const errEntries: OutputEntry[] = [
      ...outputEntries,
      {
        id: `wasm-err-${nextOutId++}`,
        text: rawStderr,
        stream: 'err',
        stepIndex: errStep,
        line: errLine,
      },
    ];
    const prev = snapshots[snapshots.length - 1];
    const loc: SourceLocation = {
      startLine: errLine,
      startColumn: 1,
      endLine: errLine,
      endColumn: 1,
      startOffset: 0,
      endOffset: 0,
    };
    snapshots.push({
      ...prev,
      stepIndex: errStep,
      event: {
        kind: 'error',
        title: errorInfo?.type ?? 'RuntimeError',
        detail: errorInfo?.message ?? rawStderr,
        loc,
      },
      activeLine: errLine,
      activeRange: loc,
      outputEntries: errEntries,
      changedHeapIds: [],
      changedVarKeys: [],
      changedStaticKeys: [],
    });
  }

  const totalTimeMs = Math.round(
    (timings.compileMs ?? 0) + (timings.generateMs ?? 0) + (timings.runMs ?? 0),
  );

  return {
    cleanStdout: cleanOutChunks.join(''),
    trace: {
      code: originalRawSource,
      status: ok ? 'completed' : 'runtime-error',
      program: meta.program,
      snapshots,
      error: ok ? undefined : errorInfo ?? undefined,
      classes: meta.classes,
      entryPoint: `${meta.mainClass}.main`,
      stats: {
        totalSteps: snapshots.length,
        maxStackDepth: maxDepth,
        objectsAllocated: seenHeapIds.size,
        methodsCalled: methodsSeen.size,
        executionTimeMs: totalTimeMs,
      },
    },
  };
}
