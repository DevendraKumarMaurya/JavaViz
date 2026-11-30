import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Cpu,
  History,
  Play,
  Sparkles,
  Tag,
  WandSparkles,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  APP_VERSION,
  CHANGELOG_RELEASES,
  type ChangeCategory,
} from '../utils/changelog';
import javavizLogo from '../assets/javaviz-logo.png';

interface WhatsNewModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type ModalTab = 'latest' | 'history';
type CategoryFilter = 'All' | ChangeCategory;

function categoryBadgeClass(category: ChangeCategory): string {
  switch (category) {
    case 'New':
      return 'bg-brand/16 text-brand-bright border-brand-bright/35';
    case 'Improved':
      return 'bg-sky-500/12 text-sky-300 border-sky-500/30';
    case 'Fixed':
      return 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30';
  }
}

function categoryIcon(category: ChangeCategory) {
  switch (category) {
    case 'New':
      return Sparkles;
    case 'Improved':
      return WandSparkles;
    case 'Fixed':
      return Wrench;
  }
}

export function WhatsNewModal({ isOpen, onClose }: WhatsNewModalProps) {
  const [latest] = CHANGELOG_RELEASES;
  const [activeTab, setActiveTab] = useState<ModalTab>('latest');
  const [filter, setFilter] = useState<CategoryFilter>('All');
  const [expandedVersions, setExpandedVersions] = useState<Set<string>>(
    () => new Set(latest ? [latest.version] : []),
  );

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab('latest');
    setFilter('All');
    setExpandedVersions(new Set(latest ? [latest.version] : []));
  }, [isOpen, latest]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      All: latest?.changes.length ?? 0,
      New: 0,
      Improved: 0,
      Fixed: 0,
    };
    for (const item of latest?.changes ?? []) {
      counts[item.category]++;
    }
    return counts;
  }, [latest]);

  const filteredLatestChanges = useMemo(() => {
    if (!latest) return [];
    if (filter === 'All') return latest.changes;
    return latest.changes.filter((c) => c.category === filter);
  }, [latest, filter]);

  const toggleVersionExpanded = (version: string) => {
    setExpandedVersions((prev) => {
      const next = new Set(prev);
      if (next.has(version)) {
        next.delete(version);
      } else {
        next.add(version);
      }
      return next;
    });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="whats-new-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Version info and changelog"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
        >
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
            onClick={onClose}
            aria-hidden="true"
          />

          <motion.div
            className="relative z-10 w-full max-w-[640px] max-h-[86vh] flex flex-col rounded-xl bg-panel border border-edge-strong shadow-[0_24px_64px_rgba(0,0,0,0.6),0_0_0_1px_rgba(124,92,255,0.22)] overflow-hidden"
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-card border-b border-edge-subtle shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={javavizLogo}
                  alt=""
                  aria-hidden="true"
                  width={36}
                  height={36}
                  decoding="async"
                  className="w-9 h-9 rounded-full object-cover bg-white ring-1 ring-edge-strong shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-[15px] font-semibold text-ink">
                      What&apos;s New in JavaViz
                    </h2>
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-brand/18 text-brand-bright border border-brand-bright/35">
                      v{APP_VERSION}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-ink-faint">
                    Dual-engine Wasm tracer, release highlights &amp; full changelog
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close what's new"
                className="p-1.5 rounded-md text-ink-faint hover:text-ink hover:bg-panel border border-transparent hover:border-edge-subtle cursor-pointer transition-colors"
                title="Close (Esc)"
              >
                <X size={15} />
              </button>
            </div>

            {/* Modal Sub-navigation Tabs */}
            <div
              className="flex items-center justify-between gap-2 px-5 py-2 bg-surface border-b border-edge-subtle shrink-0"
              role="tablist"
              aria-label="Release notes view"
            >
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-panel border border-edge-subtle">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'latest'}
                  onClick={() => setActiveTab('latest')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11.5px] font-medium cursor-pointer transition-colors ${
                    activeTab === 'latest'
                      ? 'bg-brand/20 text-ink border border-brand-bright/35'
                      : 'text-ink-muted hover:text-ink border border-transparent'
                  }`}
                >
                  <Sparkles size={12} className="text-brand-bright" />
                  <span>v{APP_VERSION} Highlights</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'history'}
                  onClick={() => setActiveTab('history')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11.5px] font-medium cursor-pointer transition-colors ${
                    activeTab === 'history'
                      ? 'bg-brand/20 text-ink border border-brand-bright/35'
                      : 'text-ink-muted hover:text-ink border border-transparent'
                  }`}
                >
                  <History size={12} className="text-sky-400" />
                  <span>Full Changelog ({CHANGELOG_RELEASES.length})</span>
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 min-h-0 overflow-auto overscroll-contain p-5 flex flex-col gap-4">
              {activeTab === 'latest' && latest && (
                <>
                  {/* Hero Release Banner */}
                  <div className="rounded-xl bg-gradient-to-br from-brand/12 via-surface to-card border border-brand-bright/30 p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-emerald-400">
                        <Tag size={11} />
                        <span>Latest Release · v{latest.version}</span>
                      </span>
                      <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-panel/80 border border-edge-subtle text-ink-faint">
                        {latest.date}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-[14.5px] font-semibold text-ink">{latest.title}</h3>
                      <p className="mt-1 text-[12px] text-ink-muted leading-relaxed">
                        {latest.summary}
                      </p>
                    </div>

                    <div className="grid sm:grid-cols-3 gap-2 pt-0.5">
                      <div className="rounded-lg bg-panel/85 border border-edge-subtle p-2.5 flex flex-col gap-1">
                        <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-brand-bright">
                          <Zap size={11} />
                          <span>Auto (Default)</span>
                        </div>
                        <p className="text-[11px] text-ink-muted leading-snug">
                          Runs fast Visual VM first and switches to OpenJDK Wasm whenever needed.
                        </p>
                      </div>
                      <div className="rounded-lg bg-panel/85 border border-edge-subtle p-2.5 flex flex-col gap-1">
                        <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-emerald-400">
                          <Play size={11} />
                          <span>Visual VM</span>
                        </div>
                        <p className="text-[11px] text-ink-muted leading-snug">
                          0ms trace startup with static fields and interactive Scanner waits.
                        </p>
                      </div>
                      <div className="rounded-lg bg-panel/85 border border-edge-subtle p-2.5 flex flex-col gap-1">
                        <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-sky-400">
                          <Cpu size={11} />
                          <span>OpenJDK 25 Wasm</span>
                        </div>
                        <p className="text-[11px] text-ink-muted leading-snug">
                          Real javac + TeaVM WasmGC with live Stack, Heap &amp; Flow tracing.
                        </p>
                      </div>
                    </div>

                    {latest.highlights && latest.highlights.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 font-mono text-[10.5px]">
                        {latest.highlights.map((chip) => (
                          <span
                            key={chip}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-panel border border-edge-subtle text-ink-muted"
                          >
                            <Sparkles size={10} className="text-brand-bright" />
                            {chip}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Category Filters */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-mono text-[10.5px] uppercase tracking-wider font-semibold text-ink-faint">
                      Release Changes
                    </span>
                    <div className="inline-flex items-center gap-1">
                      {(['All', 'New', 'Improved', 'Fixed'] as const)
                        .filter((cat) => cat === 'All' || categoryCounts[cat] > 0)
                        .map((cat) => {
                          const active = filter === cat;
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setFilter(cat)}
                              className={`px-2 py-0.5 rounded font-mono text-[10.5px] border cursor-pointer transition-colors ${
                                active
                                  ? 'bg-brand/18 text-brand-bright border-brand-bright/35 font-semibold'
                                  : 'bg-surface text-ink-faint border-edge-subtle hover:text-ink'
                              }`}
                            >
                              {cat} ({categoryCounts[cat]})
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  {/* Change Cards */}
                  <div className="flex flex-col gap-2.5">
                    {filteredLatestChanges.map((chg, idx) => {
                      const ItemIcon = categoryIcon(chg.category);
                      return (
                        <div
                          key={`${chg.title}-${idx}`}
                          className="flex items-start gap-3 rounded-lg bg-surface/85 border border-edge-subtle p-3.5"
                        >
                          <div className="flex flex-col items-center gap-1.5 shrink-0 pt-0.5">
                            <span
                              className={`inline-flex items-center gap-1 font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded border ${categoryBadgeClass(
                                chg.category,
                              )}`}
                            >
                              <ItemIcon size={10} />
                              <span>{chg.category}</span>
                            </span>
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-[12.5px] font-semibold text-ink">{chg.title}</h4>
                            <p className="mt-1 text-[11.5px] text-ink-muted leading-relaxed">
                              {chg.description}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {activeTab === 'history' && (
                <div className="flex flex-col gap-2.5">
                  {CHANGELOG_RELEASES.map((rel, relIdx) => {
                    const expanded = expandedVersions.has(rel.version);
                    const isCurrent = relIdx === 0;
                    return (
                      <div
                        key={rel.version}
                        className="rounded-lg bg-surface/85 border border-edge-subtle overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => toggleVersionExpanded(rel.version)}
                          aria-expanded={expanded}
                          className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-card/60 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {expanded ? (
                              <ChevronDown size={14} className="text-ink-faint shrink-0" />
                            ) : (
                              <ChevronRight size={14} className="text-ink-faint shrink-0" />
                            )}
                            <span className="font-mono text-[11.5px] font-bold px-1.5 py-0.5 rounded bg-brand/15 text-brand-bright border border-brand-bright/30 shrink-0">
                              v{rel.version}
                            </span>
                            {isCurrent && (
                              <span className="font-mono text-[9.5px] font-semibold uppercase px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-300 border border-emerald-500/30 shrink-0">
                                Current
                              </span>
                            )}
                            <span className="text-[12.5px] font-semibold text-ink truncate">
                              {rel.title}
                            </span>
                          </div>
                          <span className="font-mono text-[10px] text-ink-faint shrink-0">
                            {rel.date}
                          </span>
                        </button>

                        {expanded && (
                          <div className="px-3.5 pb-3.5 pt-1 border-t border-edge-subtle flex flex-col gap-2">
                            <p className="text-[11.5px] text-ink-muted leading-relaxed">
                              {rel.summary}
                            </p>
                            <div className="flex flex-col gap-1.5">
                              {rel.changes.map((chg, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-start gap-2 rounded-md bg-panel/75 border border-edge-subtle p-2.5"
                                >
                                  <span
                                    className={`font-mono text-[9.5px] font-semibold px-1.5 py-0.5 rounded border shrink-0 mt-0.5 ${categoryBadgeClass(
                                      chg.category,
                                    )}`}
                                  >
                                    {chg.category}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-[11.5px] font-semibold text-ink">
                                      {chg.title}
                                    </div>
                                    <div className="text-[11px] text-ink-muted leading-relaxed">
                                      {chg.description}
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 px-5 py-3 bg-surface border-t border-edge-subtle shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] text-ink-faint">
                  Version <span className="text-ink-muted font-semibold">v{APP_VERSION}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab((t) => (t === 'latest' ? 'history' : 'latest'))}
                  className="text-[11px] font-medium text-brand-bright hover:underline cursor-pointer"
                >
                  {activeTab === 'latest' ? 'Browse Full Changelog' : 'Back to Highlights'}
                </button>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-gradient-to-r from-[#7c5cff] to-[#6366f1] text-white text-xs font-semibold cursor-pointer hover:brightness-110 whitespace-nowrap shrink-0"
              >
                <Check size={13} />
                <span>Got it</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
