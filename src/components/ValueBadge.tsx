import { motion } from 'framer-motion';
import type { HeapObject, JavaValue } from '../engine';

interface ValueBadgeProps {
  value: JavaValue;
  heap: Record<string, HeapObject>;
  sourceId?: string;
  activeHeapId: string | null;
  pinnedHeapId?: string | null;
  onHoverHeap: (heapId: string | null) => void;
  onSelectHeap?: (heapId: string) => void;
}

const pillBase =
  'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] font-mono text-[11px] font-medium whitespace-nowrap';

export function ValueBadge({
  value,
  heap,
  sourceId,
  activeHeapId,
  pinnedHeapId,
  onHoverHeap,
  onSelectHeap,
}: ValueBadgeProps) {
  if (value.kind === 'null') {
    return (
      <motion.span
        key="null"
        className={`${pillBase} bg-[#181822] border border-edge-subtle/80 text-amber-200/75 italic`}
        initial={{ scale: 0.9, opacity: 0.55 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.16 }}
      >
        null
      </motion.span>
    );
  }
  if (value.kind === 'void') {
    return (
      <span className={`${pillBase} bg-[#181822] border border-edge-subtle/80 text-ink-faint italic`}>
        void
      </span>
    );
  }
  if (value.kind === 'uninitialized') {
    return (
      <span className={`${pillBase} bg-[#181822] border border-edge-subtle/80 text-ink-faint italic`}>
        uninit
      </span>
    );
  }
  if (value.kind === 'primitive') {
    const display =
      value.type === 'char'
        ? `'${value.value}'`
        : value.type === 'double' && Number.isInteger(Number(value.value)) && Number.isFinite(Number(value.value))
          ? `${value.value}.0`
          : String(value.value);
    const primColor =
      value.type === 'boolean'
        ? value.value
          ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25'
          : 'text-rose-300 bg-rose-500/10 border-rose-500/25'
        : 'text-ink bg-[#181822] border-edge-subtle';
    return (
      <motion.span
        key={`${value.type}:${display}`}
        className={`${pillBase} border ${primColor}`}
        initial={{ scale: 0.88, opacity: 0.6 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 480, damping: 24 }}
      >
        {display}
      </motion.span>
    );
  }

  const obj = heap[value.heapId];
  if (!obj) {
    return (
      <span className={`${pillBase} bg-[#181822] border border-edge-subtle text-ink-faint italic`}>
        {value.heapId}
      </span>
    );
  }

  if (obj.kind === 'enum') {
    return (
      <motion.span
        key={`enum:${obj.className}.${obj.enumConstant}`}
        className={`${pillBase} bg-[#181822] border border-edge-subtle text-sky-300`}
        initial={{ scale: 0.9, opacity: 0.6 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.16 }}
      >
        {obj.className}.{obj.enumConstant}
      </motion.span>
    );
  }

  const isActive = activeHeapId === obj.id;
  const isPinned = pinnedHeapId === obj.id;

  if (obj.kind === 'string') {
    const text = obj.stringValue ?? '';
    const short = text.length > 18 ? `${text.slice(0, 18)}…` : text;
    return (
      <motion.button
        key={`str:${obj.id}:${text}`}
        type="button"
        className={`${pillBase} bg-emerald-500/10 text-emerald-300 border cursor-pointer transition-[border-color,background-color,box-shadow] duration-150 ${
          isActive ? 'border-emerald-400 bg-emerald-500/18' : 'border-emerald-500/30 hover:border-emerald-400/70'
        } ${isPinned ? 'ring-2 ring-emerald-400/35' : ''}`}
        initial={{ scale: 0.9, opacity: 0.6 }}
        animate={{ scale: 1, opacity: 1 }}
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 440, damping: 24 }}
        data-ptr-source={sourceId}
        data-ptr-target={obj.id}
        onMouseEnter={() => onHoverHeap(obj.id)}
        onMouseLeave={() => onHoverHeap(null)}
        onClick={(e) => {
          e.stopPropagation();
          onSelectHeap?.(obj.id);
        }}
        title={`String ${obj.id}: "${text}" (click to focus/pin)`}
      >
        <span>"{short}"</span>
        <span className="opacity-60 text-[10px]">{obj.id}</span>
      </motion.button>
    );
  }

  return (
    <motion.button
      key={`ref:${obj.id}`}
      type="button"
      className={`${pillBase} bg-[#1c1830] text-violet-300 border cursor-pointer transition-[border-color,background-color,box-shadow] duration-150 ${
        isPinned
          ? 'border-violet-400 ring-2 ring-violet-400/45 bg-violet-500/20'
          : isActive
            ? 'border-violet-400 bg-violet-500/20'
            : 'border-violet-500/35 hover:border-violet-400/70 hover:bg-violet-500/18'
      }`}
      data-ptr-source={sourceId}
      data-ptr-target={obj.id}
      initial={{ scale: 0.88, opacity: 0.6 }}
      animate={{ scale: 1, opacity: 1 }}
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
      onMouseEnter={() => onHoverHeap(obj.id)}
      onMouseLeave={() => onHoverHeap(null)}
      onClick={(e) => {
        e.stopPropagation();
        onSelectHeap?.(obj.id);
      }}
      title={`Click to focus/pin ${obj.className} ${obj.id}`}
    >
      <span className="text-violet-300/80">{obj.className}</span>
      <span className="font-semibold text-violet-200">{obj.id}</span>
      <span className="text-violet-400 text-[10px]">→</span>
    </motion.button>
  );
}
