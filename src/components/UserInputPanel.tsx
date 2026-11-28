import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CornerDownLeft, Keyboard, Trash2 } from 'lucide-react';
import type { PendingInputRequest } from '../engine';

interface UserInputPanelProps {
  stdin: string;
  onChangeStdin: (nextStdin: string, restartAtZero: boolean) => void;
  onSubmitInteractiveLine: (lineText: string) => void;
  pendingInput?: PendingInputRequest;
  hasScannerInCode: boolean;
}

export function UserInputPanel({
  stdin,
  onChangeStdin,
  onSubmitInteractiveLine,
  pendingInput,
  hasScannerInCode,
}: UserInputPanelProps) {
  const [draftLine, setDraftLine] = useState('');
  const [showBufferEditor, setShowBufferEditor] = useState(false);
  const [bufferDraft, setBufferDraft] = useState(stdin);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setBufferDraft(stdin);
  }, [stdin]);

  useEffect(() => {
    if (pendingInput) {
      inputRef.current?.focus();
    }
  }, [pendingInput]);

  const visible = Boolean(pendingInput || hasScannerInCode || stdin.length > 0);

  const handleSendLine = (e: React.FormEvent) => {
    e.preventDefault();
    const val = draftLine;
    setDraftLine('');
    onSubmitInteractiveLine(val);
  };

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.section
          key="stdin-panel"
          className={`px-3.5 py-2 flex flex-col gap-1.5 shrink-0 border-b ${
            pendingInput
              ? 'bg-amber-500/10 border-amber-500/35'
              : 'bg-surface border-edge-subtle'
          }`}
          aria-label="Program Standard Input (Scanner)"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[11px] font-semibold text-ink">
              <Keyboard size={13} className={pendingInput ? 'text-amber-400' : 'text-brand-bright'} />
              <span className="font-mono uppercase tracking-[0.04em] text-ink-muted">
                Scanner Input (System.in)
              </span>
              {pendingInput && (
                <motion.span
                  className="font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35"
                  animate={{ scale: [1, 1.03, 1] }}
                  transition={{ duration: 1.6, repeat: Infinity }}
                >
                  Waiting for {pendingInput.methodName}() · line {pendingInput.line}
                </motion.span>
              )}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="inline-flex items-center px-2 py-0.5 rounded-[5px] border border-edge-subtle bg-panel text-ink-muted hover:text-ink hover:border-edge-strong text-[10.5px] font-medium cursor-pointer"
                onClick={() => setShowBufferEditor((v) => !v)}
              >
                {showBufferEditor ? 'Hide Buffer' : 'Edit All Input'}
              </button>
              {stdin.length > 0 && (
                <button
                  type="button"
                  className="inline-flex items-center justify-center p-1 rounded-[5px] border border-edge-subtle bg-panel text-ink-muted hover:text-ink hover:border-edge-strong cursor-pointer"
                  onClick={() => onChangeStdin('', true)}
                  title="Clear stdin buffer and restart"
                  aria-label="Clear stdin buffer"
                >
                  <Trash2 size={11} />
                </button>
              )}
            </div>
          </div>

          <form className="flex items-center gap-2" onSubmit={handleSendLine}>
            <input
              ref={inputRef}
              type="text"
              className={`flex-1 min-w-0 bg-canvas text-ink rounded-[6px] px-2.5 py-1.5 font-mono text-[12px] outline-none border ${
                pendingInput
                  ? 'border-amber-400/60 shadow-[0_0_0_2px_rgba(251,191,36,0.12)]'
                  : 'border-edge-strong focus:border-brand-bright'
              }`}
              aria-label="User input for Scanner"
              value={draftLine}
              onChange={(e) => setDraftLine(e.target.value)}
              placeholder={
                pendingInput
                  ? `Enter ${pendingInput.expectedType} for sc.${pendingInput.methodName}() and press Enter…`
                  : 'Type an input line for Scanner and press Enter…'
              }
            />
            <motion.button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-brand-bright/50 bg-gradient-to-br from-brand to-brand-bright text-white text-xs font-semibold cursor-pointer hover:brightness-110"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
            >
              <CornerDownLeft size={12} />
              <span>Send</span>
            </motion.button>
          </form>

          <AnimatePresence initial={false}>
            {showBufferEditor && (
              <motion.div
                className="flex flex-col"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.18 }}
              >
                <textarea
                  className="w-full resize-y bg-canvas text-ink border border-edge-subtle rounded-[6px] px-2.5 py-1.5 font-mono text-[11.5px] outline-none focus:border-brand-bright"
                  aria-label="Full stdin buffer"
                  rows={3}
                  value={bufferDraft}
                  onChange={(e) => setBufferDraft(e.target.value)}
                  placeholder="Pre-fill multi-line inputs here (one line per nextLine/nextInt)…"
                />
                <div className="flex justify-end gap-1.5 mt-1.5">
                  <button
                    type="button"
                    className="inline-flex items-center px-2.5 py-1 rounded-[5px] border border-edge-subtle bg-panel text-ink text-[11px] font-semibold cursor-pointer hover:bg-card-hover"
                    onClick={() => onChangeStdin(bufferDraft, true)}
                  >
                    Apply &amp; Run from Step 1
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
