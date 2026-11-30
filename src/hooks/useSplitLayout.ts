import { useEffect, useRef, useState } from 'react';
import type { BottomDockTab, StackBlockSize, VizViewMode } from '../utils/storage';

export interface SplitLayoutInitial {
  leftPanePct: number;
  blocksPanePct: number;
  stackPanePct: number;
  stackBlockSizes: Record<string, StackBlockSize>;
  viewMode: VizViewMode;
  bottomTab: BottomDockTab;
  consoleExpanded: boolean;
  consoleHeightPx: number;
  consoleHidden: boolean;
}

/**
 * Manages resizable split-pane percentages, bottom console dock dimensions,
 * and pointer drag listeners for the workbench layout.
 */
export function useSplitLayout(initial: SplitLayoutInitial) {
  const [leftPanePct, setLeftPanePct] = useState(initial.leftPanePct);
  const [blocksPanePct, setBlocksPanePct] = useState(initial.blocksPanePct);
  const [stackPanePct, setStackPanePct] = useState(initial.stackPanePct);
  const [stackBlockSizes, setStackBlockSizes] = useState<Record<string, StackBlockSize>>(
    initial.stackBlockSizes,
  );
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [isDraggingBlocksSplit, setIsDraggingBlocksSplit] = useState(false);
  const [isDraggingConsoleSplit, setIsDraggingConsoleSplit] = useState(false);
  const [viewMode, setViewMode] = useState<VizViewMode>(initial.viewMode);
  const [bottomTab, setBottomTab] = useState<BottomDockTab>(initial.bottomTab);
  const [consoleExpanded, setConsoleExpanded] = useState(initial.consoleExpanded);
  const [consoleHeightPx, setConsoleHeightPx] = useState(initial.consoleHeightPx);
  const [consoleHidden, setConsoleHidden] = useState(initial.consoleHidden);

  const workspaceRef = useRef<HTMLElement>(null);
  const rightStageRef = useRef<HTMLDivElement>(null);
  const consoleDragStartRef = useRef<{ startY: number; startHeight: number } | null>(null);

  useEffect(() => {
    if (!isDraggingSplit) return;
    const onMove = (e: PointerEvent) => {
      const rect = workspaceRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftPanePct(Math.max(24, Math.min(60, pct)));
    };
    const onUp = () => setIsDraggingSplit(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDraggingSplit]);

  useEffect(() => {
    if (!isDraggingBlocksSplit) return;
    const onMove = (e: PointerEvent) => {
      const rect = rightStageRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setBlocksPanePct(Math.max(22, Math.min(75, pct)));
    };
    const onUp = () => setIsDraggingBlocksSplit(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDraggingBlocksSplit]);

  useEffect(() => {
    if (!isDraggingConsoleSplit) return;
    const onMove = (e: PointerEvent) => {
      const drag = consoleDragStartRef.current;
      if (!drag) return;
      const deltaY = drag.startY - e.clientY;
      const nextH = Math.max(84, Math.min(440, Math.round(drag.startHeight + deltaY)));
      setConsoleHeightPx(nextH);
      setConsoleExpanded(nextH >= 180);
    };
    const onUp = () => {
      consoleDragStartRef.current = null;
      setIsDraggingConsoleSplit(false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDraggingConsoleSplit]);

  return {
    leftPanePct,
    setLeftPanePct,
    blocksPanePct,
    setBlocksPanePct,
    stackPanePct,
    setStackPanePct,
    stackBlockSizes,
    setStackBlockSizes,
    isDraggingSplit,
    setIsDraggingSplit,
    isDraggingBlocksSplit,
    setIsDraggingBlocksSplit,
    isDraggingConsoleSplit,
    setIsDraggingConsoleSplit,
    viewMode,
    setViewMode,
    bottomTab,
    setBottomTab,
    consoleExpanded,
    setConsoleExpanded,
    consoleHeightPx,
    setConsoleHeightPx,
    consoleHidden,
    setConsoleHidden,
    workspaceRef,
    rightStageRef,
    consoleDragStartRef,
  };
}
