import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';

export interface CustomSelectOption<T extends string | number = string> {
  value: T;
  label: string;
  triggerLabel?: string;
  badge?: string;
  swatch?: { bg: string; accent: string };
}

interface CustomSelectProps<T extends string | number> {
  ariaLabel: string;
  value: T;
  options: readonly CustomSelectOption<T>[];
  onChange: (value: T) => void;
  leadingIcon?: ReactNode;
  title?: string;
  align?: 'left' | 'right';
  buttonClassName?: string;
  menuClassName?: string;
  optionTextClassName?: string;
}

/**
 * Theme-aware accessible custom dropdown menu replacing native OS `<select>` controls.
 */
export function CustomSelect<T extends string | number>({
  ariaLabel,
  value,
  options,
  onChange,
  leadingIcon,
  title,
  align = 'left',
  buttonClassName = '',
  menuClassName = '',
  optionTextClassName = 'text-xs font-medium',
}: CustomSelectProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();

  const selectedOption = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const curIdx = options.findIndex((o) => o.value === value);
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx =
          curIdx === -1 ? 0 : (curIdx + delta + options.length) % options.length;
        onChange(options[nextIdx].value);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onChange, options, value]);

  return (
    <div ref={rootRef} className="relative inline-flex items-center">
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        data-value={String(value)}
        title={title}
        onClick={() => setIsOpen((o) => !o)}
        className={`inline-flex items-center justify-between gap-1.5 cursor-pointer outline-none select-none transition-colors ${buttonClassName} ${
          isOpen ? 'border-brand-bright ring-1 ring-brand-bright/30' : ''
        }`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          {leadingIcon && <span className="shrink-0 inline-flex items-center">{leadingIcon}</span>}
          <span className="truncate">
            {selectedOption?.triggerLabel ?? selectedOption?.label ?? String(value)}
          </span>
        </span>
        <ChevronDown
          size={12}
          className={`shrink-0 text-ink-faint transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-brand-bright' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            id={listboxId}
            role="listbox"
            aria-label={`${ariaLabel} options`}
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.12, ease: 'easeOut' }}
            className={`absolute top-[calc(100%+6px)] ${
              align === 'right' ? 'right-0' : 'left-0'
            } z-50 rounded-xl bg-panel border border-edge-strong shadow-[0_16px_42px_rgba(0,0,0,0.45),0_0_0_1px_color-mix(in_srgb,var(--color-brand)_20%,transparent)] overflow-hidden p-1 flex flex-col gap-0.5 max-h-[290px] overflow-y-auto ${menuClassName}`}
          >
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  data-option-value={String(opt.value)}
                  onClick={() => {
                    onChange(opt.value);
                    setIsOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2.5 text-left cursor-pointer transition-colors ${
                    selected
                      ? 'bg-brand/18 text-ink border border-brand-bright/30'
                      : 'text-ink-muted hover:bg-card-hover hover:text-ink border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {opt.swatch && (
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-edge-strong shrink-0 flex items-center justify-center"
                        style={{ backgroundColor: opt.swatch.bg }}
                        aria-hidden="true"
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: opt.swatch.accent }}
                        />
                      </span>
                    )}
                    <span className="min-w-0 flex flex-col">
                      {opt.badge && (
                        <span className="font-mono text-[9.5px] uppercase tracking-wider text-ink-faint leading-tight">
                          {opt.badge}
                        </span>
                      )}
                      <span className={`truncate ${optionTextClassName} ${selected ? 'text-ink font-semibold' : ''}`}>
                        {opt.label}
                      </span>
                    </span>
                  </span>
                  {selected && <Check size={12} className="text-brand-bright shrink-0" />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
