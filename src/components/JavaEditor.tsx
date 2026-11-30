import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Compartment, EditorState, Prec, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  GutterMarker,
  gutter,
  keymap,
  lineNumbers,
  tooltips,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  acceptCompletion,
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  startCompletion,
} from '@codemirror/autocomplete';
import { bracketMatching, indentUnit } from '@codemirror/language';
import { java } from '@codemirror/lang-java';
import { Check, Code2, Cpu, RotateCcw, WandSparkles } from 'lucide-react';
import type { EngineErrorInfo, ExecutionEngineMode, SourceLocation } from '../engine';
import { formatJavaCode } from '../utils/javaFormatter';
import { javaCompletionSource } from '../utils/javaSuggestions';
import { getCodeMirrorThemeExtension, type AppThemeId } from '../utils/themes';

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
  theme?: AppThemeId;
  engineMode?: ExecutionEngineMode;
  usingWasm?: boolean;
  onRunWithWasm?: () => void;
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
  theme = 'obsidian',
  engineMode = 'auto',
  usingWasm = false,
  onRunWithWasm,
}: JavaEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const themeCompartmentRef = useRef<Compartment>(new Compartment());
  const onChangeRef = useRef(onChange);
  const onToggleBpRef = useRef(onToggleBreakpoint);
  const onRunRef = useRef(onRunShortcut);
  const formatTimerRef = useRef<number | null>(null);
  const [justFormatted, setJustFormatted] = useState(false);

  onChangeRef.current = onChange;
  onToggleBpRef.current = onToggleBreakpoint;
  onRunRef.current = onRunShortcut;

  const handleBeautify = useCallback(() => {
    const view = viewRef.current;
    const raw = view ? view.state.doc.toString() : code;
    const formatted = formatJavaCode(raw);

    if (view && formatted !== raw) {
      const prevHead = view.state.selection.main.head;
      const clampedHead = Math.min(prevHead, formatted.length);
      view.dispatch({
        changes: { from: 0, to: raw.length, insert: formatted },
        selection: { anchor: clampedHead },
      });
    } else if (!view && formatted !== code) {
      onChangeRef.current(formatted);
    }

    if (formatTimerRef.current !== null) {
      window.clearTimeout(formatTimerRef.current);
    }
    setJustFormatted(true);
    formatTimerRef.current = window.setTimeout(() => {
      setJustFormatted(false);
      formatTimerRef.current = null;
    }, 1200);
  }, [code]);

  const handleBeautifyRef = useRef(handleBeautify);
  handleBeautifyRef.current = handleBeautify;

  useEffect(() => {
    return () => {
      if (formatTimerRef.current !== null) {
        window.clearTimeout(formatTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!hostRef.current) return;

    const completionAcceptKeymap = Prec.highest(
      keymap.of([
        {
          key: 'Ctrl-Space',
          run: startCompletion,
        },
        {
          key: 'Tab',
          run: acceptCompletion,
        },
        {
          key: 'Shift-Alt-f',
          run: () => {
            handleBeautifyRef.current();
            return true;
          },
        },
      ]),
    );

    const state = EditorState.create({
      doc: code,
      extensions: [
        history(),
        indentUnit.of('    '),
        closeBrackets(),
        bracketMatching(),
        tooltips({
          position: 'fixed',
          parent: typeof document !== 'undefined' ? document.body : undefined,
        }),
        completionAcceptKeymap,
        autocompletion({
          override: [javaCompletionSource],
          activateOnTyping: true,
          activateOnTypingDelay: 30,
          selectOnOpen: true,
          interactionDelay: 0,
          closeOnBlur: true,
          maxRenderedOptions: 12,
        }),
        keymap.of([
          {
            key: 'Mod-Enter',
            run: () => {
              onRunRef.current();
              return true;
            },
          },
          ...closeBracketsKeymap,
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
        themeCompartmentRef.current.of(getCodeMirrorThemeExtension(theme)),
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
    view.dispatch({
      effects: themeCompartmentRef.current.reconfigure(getCodeMirrorThemeExtension(theme)),
    });
  }, [theme]);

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
          <button
            type="button"
            onClick={handleBeautify}
            className={`inline-flex items-center gap-1 font-mono text-[10px] px-2 py-0.5 rounded border cursor-pointer transition-colors ${
              justFormatted
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                : 'bg-card text-ink-muted border-edge-subtle hover:text-ink hover:border-edge-strong'
            }`}
            title="Beautify / Format Java code (Shift+Alt+F)"
            aria-label="Beautify Java code"
          >
            {justFormatted ? <Check size={10} /> : <WandSparkles size={10} />}
            <span>{justFormatted ? 'Beautified' : 'Beautify'}</span>
          </button>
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
            {usingWasm || engineMode === 'wasm' ? 'OPENJDK 25' : 'JAVA 21'}
          </span>
        </div>
      </div>

      <div
        ref={hostRef}
        className="codemirror-host flex-1 min-h-0 overflow-hidden flex flex-col font-mono text-[13px]"
      />

      <AnimatePresence initial={false}>
        {error && (
          <motion.div
            key={`${engineMode}-${usingWasm}-${error.message}`}
            className="px-3 py-2 bg-rose-500/10 border-t border-rose-500/35 text-rose-200 text-xs shrink-0"
            role="alert"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <strong className="text-rose-400">{error.type ?? 'Error'}</strong>
                {error.line ? ` (line ${error.line}${error.column ? `:${error.column}` : ''})` : ''}:{' '}
                {error.message}
              </div>
              {!usingWasm && engineMode !== 'wasm' && onRunWithWasm && (
                <button
                  type="button"
                  onClick={onRunWithWasm}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-brand-bright/45 bg-brand/20 hover:bg-brand/30 text-ink font-semibold text-[11px] cursor-pointer transition-colors shrink-0"
                  title="Compile and run full Java syntax, lambdas, collections, and libraries directly in your browser via OpenJDK 25 Wasm"
                >
                  <Cpu size={12} className="text-brand-bright" />
                  <span>Compile &amp; Run with OpenJDK (Wasm)</span>
                </button>
              )}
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
        <div className="flex items-center gap-2.5">
          <span className="hidden md:inline text-ink-faint/80">Auto ()</span>
          <span className="hidden sm:inline text-ink-faint/80">Shift+Alt+F beautify</span>
          <span className="hidden sm:inline text-ink-faint/80">Ctrl+Space suggest</span>
          <span>
            Ln {activeLine ?? 1}, Col {activeRange?.startColumn ?? 1} &nbsp; UTF-8
          </span>
        </div>
      </div>
    </section>
  );
}
