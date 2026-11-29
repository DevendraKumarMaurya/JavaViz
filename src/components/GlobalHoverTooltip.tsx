import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

interface ActiveTooltip {
  text: string;
  target: Element;
}

interface ParsedTooltipParts {
  primary: string;
  secondary: string | null;
  shortcut: string | null;
}

const SHORTCUT_PAREN_RE =
  /^(.*?)\s*\(((?:Ctrl|Cmd|Ctrl\/Cmd|Shift|Alt|Esc|Space|Left Arrow|Right Arrow|Enter|Backspace)[^)]*)\)$/;

function parseTooltipText(raw: string): ParsedTooltipParts {
  let working = raw.trim();
  let shortcut: string | null = null;

  const shortcutMatch = SHORTCUT_PAREN_RE.exec(working);
  if (shortcutMatch) {
    working = shortcutMatch[1].trim();
    shortcut = shortcutMatch[2].trim();
  }

  const dotIdx = working.indexOf(' · ');
  if (dotIdx !== -1) {
    return {
      primary: working.slice(0, dotIdx).trim(),
      secondary: working.slice(dotIdx + 3).trim(),
      shortcut,
    };
  }

  return {
    primary: working,
    secondary: null,
    shortcut,
  };
}

function readTooltipFromElement(el: Element): string | null {
  const nativeTitle = el.getAttribute('title');
  if (nativeTitle && nativeTitle.trim().length > 0) {
    el.setAttribute('data-tooltip', nativeTitle);
    el.removeAttribute('title');
    return nativeTitle.trim();
  }
  const stored = el.getAttribute('data-tooltip');
  return stored && stored.trim().length > 0 ? stored.trim() : null;
}

function findTooltipHost(startNode: EventTarget | null): Element | null {
  if (!(startNode instanceof Element)) return null;
  return startNode.closest('[title], [data-tooltip]');
}

/**
 * Replaces native browser `title` popups globally with a theme-aware floating tooltip
 * featuring formatted secondary hints and keyboard shortcut badges.
 */
export function GlobalHoverTooltip() {
  const [active, setActive] = useState<ActiveTooltip | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; placement: 'top' | 'bottom' }>({
    top: -9999,
    left: -9999,
    placement: 'top',
  });
  const tipRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const currentTargetRef = useRef<Element | null>(null);

  useEffect(() => {
    const clearPending = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const hideAll = () => {
      clearPending();
      currentTargetRef.current = null;
      setActive(null);
    };

    const scheduleShow = (el: Element, text: string, delayMs: number) => {
      clearPending();
      setActive(null);
      currentTargetRef.current = el;
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (!document.contains(el)) return;
        const latestText = readTooltipFromElement(el) ?? text;
        if (!latestText) return;
        setActive({ text: latestText, target: el });
      }, delayMs);
    };

    const handleMouseOver = (e: MouseEvent) => {
      const host = findTooltipHost(e.target);
      if (!host) {
        if (currentTargetRef.current) hideAll();
        return;
      }
      const text = readTooltipFromElement(host);
      if (!text) return;

      if (currentTargetRef.current === host) {
        setActive((prev) => (prev && prev.target === host && prev.text !== text ? { text, target: host } : prev));
        return;
      }

      scheduleShow(host, text, 140);
    };

    const handleMouseOut = (e: MouseEvent) => {
      const host = currentTargetRef.current;
      if (!host) return;
      const related = e.relatedTarget;
      if (related instanceof Node && host.contains(related)) return;
      hideAll();
    };

    const handleFocusIn = (e: FocusEvent) => {
      const host = findTooltipHost(e.target);
      if (!host) return;
      // Do not show tooltip on clicked controls that aren't keyboard focus-visible if unsupported cleanly
      try {
        if (!host.matches(':focus-visible')) return;
      } catch {
        return;
      }
      const text = readTooltipFromElement(host);
      if (text) scheduleShow(host, text, 180);
    };

    const handleFocusOut = () => hideAll();

    document.addEventListener('mouseover', handleMouseOver, true);
    document.addEventListener('mouseout', handleMouseOut, true);
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    document.addEventListener('pointerdown', hideAll, true);
    document.addEventListener('keydown', hideAll, true);
    document.addEventListener('scroll', hideAll, true);

    return () => {
      clearPending();
      document.removeEventListener('mouseover', handleMouseOver, true);
      document.removeEventListener('mouseout', handleMouseOut, true);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      document.removeEventListener('pointerdown', hideAll, true);
      document.removeEventListener('keydown', hideAll, true);
      document.removeEventListener('scroll', hideAll, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (!active || !tipRef.current) return;
    const rect = active.target.getBoundingClientRect();
    const tipRect = tipRef.current.getBoundingClientRect();
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

    const tipW = tipRect.width || 180;
    const tipH = tipRect.height || 30;
    const gap = 8;

    const centerX = rect.left + rect.width / 2;
    const clampedLeft = Math.max(8, Math.min(centerX - tipW / 2, vw - tipW - 8));

    const fitsAbove = rect.top - tipH - gap >= 8;
    const placement: 'top' | 'bottom' = fitsAbove ? 'top' : 'bottom';
    const top = fitsAbove
      ? rect.top - tipH - gap
      : Math.min(rect.bottom + gap, vh - tipH - 8);

    setCoords({
      top: Math.max(8, top),
      left: clampedLeft,
      placement,
    });
  }, [active]);

  const parts = active ? parseTooltipText(active.text) : null;

  return (
    <AnimatePresence>
      {active && parts && (
        <motion.div
          ref={tipRef}
          role="tooltip"
          initial={{ opacity: 0, y: coords.placement === 'top' ? 3 : -3, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97 }}
          transition={{ duration: 0.12, ease: 'easeOut' }}
          style={{ top: coords.top, left: coords.left }}
          className="fixed z-[120] pointer-events-none max-w-[340px] px-2.5 py-1.5 rounded-lg bg-panel/95 backdrop-blur-md border border-edge-strong shadow-[0_10px_28px_rgba(0,0,0,0.42),0_0_0_1px_color-mix(in_srgb,var(--color-brand)_22%,transparent)] flex items-center gap-1.5 text-[11px] leading-snug text-ink"
        >
          <span className="font-medium break-words">{parts.primary}</span>
          {parts.secondary && (
            <>
              <span className="text-ink-faint shrink-0">·</span>
              <span className="text-ink-muted shrink-0">{parts.secondary}</span>
            </>
          )}
          {parts.shortcut && (
            <kbd className="ml-0.5 px-1.5 py-0.2 rounded bg-card border border-edge-subtle font-mono text-[9.5px] font-semibold text-brand-bright shrink-0">
              {parts.shortcut}
            </kbd>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
