import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { EditorState, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  GutterMarker,
  gutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { java } from '@codemirror/lang-java';
import { oneDark } from '@codemirror/theme-one-dark';
import { Code2, RotateCcw } from 'lucide-react';
import type { EngineErrorInfo, SourceLocation } from '../engine';

const setActiveLineEffect = StateEffect.define<number | null>();
const setBreakpointsEffect = StateEffect.define<number[]>();

class ExecLineMarker extends GutterMarker {
  toDOM() {
    const el = document.createElement('span');
    el.className = 'cm-exec-gutter-marker';
    el.textContent = '▶';
    el.title = 'Current execution line';
    return el;
  }
}

class BreakpointMarker extends GutterMarker {
  toDOM() {
    const el = document.createElement('span');
    el.className = 'cm-bp-gutter-marker';
    el.title = 'Breakpoint (click to remove)';
    return el;
  }
}

const execMarker = new ExecLineMarker();
const bpMarker = new BreakpointMarker();

const activeLineDecorField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    for (const eff of tr.effects) {
      if (eff.is(setActiveLineEffect)) {
        if (eff.value === null || eff.value < 1 || eff.value > tr.state.doc.lines) {
          return Decoration.none;
        }
        const line = tr.state.doc.line(eff.value);
        return Decoration.set([
          Decoration.line({ attributes: { class: 'cm-active-exec-line' } }).range(line.from),
        ]);
      }
    }
    return decorations.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

const activeGutterField = StateField.define<RangeSetBuilder<GutterMarker> | any>({
  create() {
    return new RangeSetBuilder<GutterMarker>().finish();
  },
  update(set, tr) {
    for (const eff of tr.effects) {
      if (eff.is(setActiveLineEffect)) {
        const builder = new RangeSetBuilder<GutterMarker>();
        if (eff.value !== null && eff.value >= 1 && eff.value <= tr.state.doc.lines) {
          const line = tr.state.doc.line(eff.value);
          builder.add(line.from, line.from, execMarker);
        }
        return builder.finish();
      }
    }
    return set.map(tr.changes);
  },
});

const breakpointsField = StateField.define<any>({
  create() {
    return new RangeSetBuilder<GutterMarker>().finish();
  },
  update(set, tr) {
    for (const eff of tr.effects) {
      if (eff.is(setBreakpointsEffect)) {
        const builder = new RangeSetBuilder<GutterMarker>();
        const sorted = [...eff.value].sort((a, b) => a - b);
        for (const ln of sorted) {
          if (ln >= 1 && ln <= tr.state.doc.lines) {
            const line = tr.state.doc.line(ln);
            builder.add(line.from, line.from, bpMarker);
          }
        }
        return builder.finish();
      }
    }
    return set.map(tr.changes);
  },
});

interface JavaEditorProps {
  code: string;
  onChange: (code: string) => void;
  activeLine: number | null;
  activeRange?: SourceLocation | null;
  breakpoints: number[];
  onToggleBreakpoint: (line: number) => void;
  onRunShortcut: () => void;
  error?: EngineErrorInfo;
  isDirty: boolean;
  isPresetCustomized?: boolean;
  onRevertPreset?: () => void;
}

export function JavaEditor({
  code,
  onChange,
  activeLine,
  activeRange,
  breakpoints,
  onToggleBreakpoint,
  onRunShortcut,
  error,
  isDirty,
  isPresetCustomized = false,
  onRevertPreset,
}: JavaEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onToggleBpRef = useRef(onToggleBreakpoint);
  const onRunRef = useRef(onRunShortcut);

  onChangeRef.current = onChange;
  onToggleBpRef.current = onToggleBreakpoint;
  onRunRef.current = onRunShortcut;

  useEffect(() => {
    if (!hostRef.current) return;

    const state = EditorState.create({
      doc: code,
      extensions: [
        history(),
        keymap.of([
          {
            key: 'Mod-Enter',
            run: () => {
              onRunRef.current();
              return true;
            },
          },
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        gutter({
          class: 'cm-bp-gutter',
          markers: (v) => v.state.field(breakpointsField),
          initialSpacer: () => bpMarker,
          domEventHandlers: {
            mousedown(view, line) {
              const lineNum = view.state.doc.lineAt(line.from).number;
              onToggleBpRef.current(lineNum);
              return true;
            },
          },
        }),
        gutter({
          class: 'cm-exec-gutter',
          markers: (v) => v.state.field(activeGutterField),
          initialSpacer: () => execMarker,
        }),
        lineNumbers(),
        java(),
        oneDark,
        activeLineDecorField,
        activeGutterField,
        breakpointsField,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: hostRef.current,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const currentDoc = view.state.doc.toString();
    if (currentDoc !== code) {
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: code },
      });
    }
  }, [code]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: setActiveLineEffect.of(activeLine),
    });
    if (activeLine !== null && activeLine >= 1 && activeLine <= view.state.doc.lines) {
      try {
        const line = view.state.doc.line(activeLine);
        view.dispatch({
          effects: EditorView.scrollIntoView(line.from, { y: 'nearest' }),
        });
      } catch {
        // Ignore in headless/jsdom environments
      }
    }
  }, [activeLine]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: setBreakpointsEffect.of(breakpoints),
    });
  }, [breakpoints]);

  return (
    <section
      className="flex-1 min-h-[200px] flex flex-col relative overflow-hidden bg-surface"
      aria-label="Java source code editor"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-panel border-b border-edge-subtle text-xs shrink-0">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 text-ink-muted font-medium">
            <Code2 size={13} />
            <span>Source</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-t-md bg-card border border-edge-subtle text-ink font-mono text-[11.5px]">
            Main.java
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {isPresetCustomized && onRevertPreset && (
            <button
              type="button"
              onClick={onRevertPreset}
              className="inline-flex items-center gap-1 font-mono text-[10px] px-2 py-0.5 rounded bg-card text-ink-muted border border-edge-subtle hover:text-ink hover:border-edge-strong cursor-pointer transition-colors"
              title="Revert source and input back to preset template"
              aria-label="Revert to preset template"
            >
              <RotateCcw size={10} />
              <span>Revert</span>
            </button>
          )}
          {isDirty && (
            <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30">
              Modified
            </span>
          )}
          <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded bg-card text-ink-faint border border-edge-subtle">
            JAVA 21
          </span>
        </div>
      </div>

      <div ref={hostRef} className="codemirror-host flex-1 min-h-0 overflow-hidden flex flex-col font-mono text-[13px]" />

      <AnimatePresence initial={false}>
        {error && (
          <motion.div
            key={error.message}
            className="px-3 py-2 bg-rose-500/10 border-t border-rose-500/35 text-rose-200 text-xs shrink-0"
            role="alert"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div>
              <strong className="text-rose-400">{error.type ?? 'Error'}</strong>
              {error.line ? ` (line ${error.line}${error.column ? `:${error.column}` : ''})` : ''}:{' '}
              {error.message}
            </div>
            {error.stackTrace && error.stackTrace.length > 0 && (
              <div className="mt-1 font-mono text-[11px] text-rose-300 flex flex-col gap-0.5">
                {error.stackTrace.map((line, i) => (
                  <span key={i}>{line}</span>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Source Status Bar */}
      <div className="flex items-center justify-between px-3 py-1 bg-canvas border-t border-edge-subtle text-[11px] font-mono text-ink-faint shrink-0">
        <div className="flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${error ? 'bg-rose-400' : 'bg-emerald-400'}`} />
          <span>{error ? error.type ?? 'Error' : 'No errors'}</span>
          <span className="text-edge-strong">|</span>
          <span>Java source</span>
        </div>
        <span>
          Ln {activeLine ?? 1}, Col {activeRange?.startColumn ?? 1} &nbsp; UTF-8
        </span>
      </div>
    </section>
  );
}
