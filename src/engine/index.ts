export * from './types';
export * from './ast';
export { parseJavaProgram } from './parser';
export { visualizeJava } from './interpreter';
export { JAVA_PRESETS, type CodePreset } from './presets';
export { formatJavaValue, valueToJavaString } from './values';
export {
  runJavaInWasm,
  prepareJavaSourceForWasm,
  parseWasmError,
  buildWasmOutputEntries,
  disposeJavaWasmRuntime,
  type ExecutionEngineMode,
  type WasmJavaProgress,
  type WasmExecutionResult,
  type PreparedJavaWasmSource,
} from './javaWasmRunner';
export {
  instrumentJavaForWasmTrace,
  buildExecutionTraceFromWasmOutput,
  type InstrumentedWasmProgram,
} from './javaWasmTracer';

