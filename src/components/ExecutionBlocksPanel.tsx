import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowRight,
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  GitBranch,
  Keyboard,
  Repeat,
  ShieldAlert,
  Sparkles,
  Variable,
} from 'lucide-react';
import {
  formatJavaValue,
  type ExecutionSnapshot,
  type JavaClassDecl,
  type JavaConstructorDecl,
  type JavaExpr,
  type JavaMethodDecl,
  type JavaProgram,
  type JavaStmt,
  type JavaTypeRef,
  type JavaVarInitializer,
  type SourceLocation,
} from '../engine';

interface ExecutionBlocksPanelProps {
  program?: JavaProgram;
  snapshots: ExecutionSnapshot[];
  currentSnapshot?: ExecutionSnapshot;
  stepIndex: number;
  onStepTo: (idx: number) => void;
  isSplitMode?: boolean;
}

function fmtType(t: JavaTypeRef): string {
  return `${t.name}${'[]'.repeat(t.dimensions)}`;
}

function fmtInit(init: JavaVarInitializer): string {
  if (init.kind === 'expr') return fmtExpr(init.expr);
  return `{ ${init.elements.map(fmtInit).join(', ')} }`;
}

function fmtExpr(expr: JavaExpr): string {
  switch (expr.kind) {
    case 'literal':
      return expr.raw;
    case 'ident':
      return expr.name;
    case 'this':
      return 'this';
    case 'super':
      return 'super';
    case 'member':
      return `${fmtExpr(expr.object)}.${expr.property}`;
    case 'arrayAccess':
      return `${fmtExpr(expr.array)}[${fmtExpr(expr.index)}]`;
    case 'methodCall': {
      const target = expr.target ? `${fmtExpr(expr.target)}.` : '';
      return `${target}${expr.methodName}(${expr.args.map(fmtExpr).join(', ')})`;
    }
    case 'newObject':
      return `new ${expr.className}(${expr.args.map(fmtExpr).join(', ')})`;
    case 'newArray':
      if (expr.initializer) {
        return `new ${fmtType(expr.elementType)}${'[]'.repeat(expr.totalDims)} ${fmtInit(expr.initializer)}`;
      }
      return `new ${fmtType(expr.elementType)}${expr.dimExprs.map((d) => `[${fmtExpr(d)}]`).join('')}`;
    case 'cast':
      return `(${fmtType(expr.targetType)}) ${fmtExpr(expr.expr)}`;
    case 'unary':
      return expr.prefix ? `${expr.operator}${fmtExpr(expr.operand)}` : `${fmtExpr(expr.operand)}${expr.operator}`;
    case 'binary':
      return `${fmtExpr(expr.left)} ${expr.operator} ${fmtExpr(expr.right)}`;
    case 'assign':
      return `${fmtExpr(expr.target)} ${expr.operator} ${fmtExpr(expr.value)}`;
    case 'ternary':
      return `${fmtExpr(expr.condition)} ? ${fmtExpr(expr.consequent)} : ${fmtExpr(expr.alternate)}`;
    case 'instanceof':
      return `${fmtExpr(expr.expr)} instanceof ${fmtType(expr.targetType)}${expr.patternVar ? ` ${expr.patternVar}` : ''}`;
    case 'lambda':
      return `(${expr.params.join(', ')}) -> ${expr.bodyExpr ? fmtExpr(expr.bodyExpr) : '{ ... }'}`;
    case 'methodRef':
      return `${'name' in expr.target ? expr.target.name : fmtExpr(expr.target)}::${expr.methodName}`;
    case 'switchExpr':
      return `switch (${fmtExpr(expr.selector)})`;
  }
}

function locContains(outer: SourceLocation | undefined, inner: SourceLocation | null | undefined): boolean {
  if (!outer || !inner) return false;
  return inner.startLine >= outer.startLine && inner.endLine <= outer.endLine;
}

function isLineActive(loc: SourceLocation | undefined, activeLine: number | null): boolean {
  if (!loc || activeLine === null) return false;
  return loc.startLine === activeLine;
}

function findVarValue(snapshot: ExecutionSnapshot | undefined, name: string): string | undefined {
  if (!snapshot) return undefined;
  for (let f = snapshot.callStack.length - 1; f >= 0; f--) {
    const frame = snapshot.callStack[f];
    for (let s = frame.scopes.length - 1; s >= 0; s--) {
      const found = frame.scopes[s].variables.find((v) => v.name === name);
      if (found) return formatJavaValue(found.value, snapshot.heap);
    }
    if (frame.thisRef) {
      const obj = snapshot.heap[frame.thisRef];
      if (obj?.fields?.[name]) {
        return formatJavaValue(obj.fields[name].value, snapshot.heap);
      }
    }
  }
  return undefined;
}

function isPrintStmt(stmt: JavaStmt): boolean {
  if (stmt.kind !== 'exprStmt') return false;
  const exprText = fmtExpr(stmt.expr);
  return exprText.startsWith('System.out.') || exprText.startsWith('System.err.');
}

function padLine(line: number | undefined): string {
  return line ? String(line).padStart(2, '0') : '--';
}

export function ExecutionBlocksPanel({
  program,
  snapshots,
  currentSnapshot,
  stepIndex,
  onStepTo,
  isSplitMode = false,
}: ExecutionBlocksPanelProps) {
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement>(null);

  const lineToSteps = useMemo(() => {
    const map = new Map<number, number[]>();
    for (const snap of snapshots) {
      if (snap.activeLine === null) continue;
      const list = map.get(snap.activeLine) ?? [];
      if (list[list.length - 1] !== snap.stepIndex) {
        list.push(snap.stepIndex);
      }
      map.set(snap.activeLine, list);
    }
    return map;
  }, [snapshots]);

  const visitedLinesUpToNow = useMemo(() => {
    const set = new Set<number>();
    for (let i = 0; i <= stepIndex && i < snapshots.length; i++) {
      const ln = snapshots[i].activeLine;
      if (ln !== null) set.add(ln);
    }
    return set;
  }, [snapshots, stepIndex]);

  useEffect(() => {
    const activeEl = scrollRef.current?.querySelector('.jblock-is-active');
    if (activeEl && typeof (activeEl as HTMLElement).scrollIntoView === 'function') {
      try {
        (activeEl as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } catch {
        // Ignore in jsdom
      }
    }
  }, [stepIndex]);

  const jumpToLine = (line: number | undefined) => {
    if (!line) return;
    const steps = lineToSteps.get(line);
    if (!steps || steps.length === 0) return;
    const nextAfterCurrent = steps.find((s) => s > stepIndex);
    onStepTo(nextAfterCurrent ?? steps[0]);
  };

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const activeLine = currentSnapshot?.activeLine ?? null;
  const activeFrame = currentSnapshot?.callStack[currentSnapshot.callStack.length - 1];
  let layoutClaimed = false;
  const claimLayout = (active: boolean): boolean => {
    if (!active || layoutClaimed) return false;
    layoutClaimed = true;
    return true;
  };

  const renderActiveOutline = (show: boolean) =>
    show ? (
      <motion.div
        layoutId="active-exec-block"
        className="absolute inset-0 rounded-lg border border-brand-bright/70 bg-brand/10 pointer-events-none z-[1]"
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      />
    ) : null;

  const renderStmtList = (stmts: JavaStmt[], keyPrefix: string) =>
    stmts
      .filter((s) => s.kind !== 'empty' && !isPrintStmt(s))
      .map((s, idx) => renderStmt(s, `${keyPrefix}-${idx}`));

  const renderBlockOrStmt = (s: JavaStmt, key: string) => {
    if (s.kind === 'block') {
      return renderStmtList(s.statements, key);
    }
    return renderStmt(s, key);
  };

  const renderStmt = (stmt: JavaStmt, key: string): React.ReactNode => {
    if (stmt.kind === 'empty' || isPrintStmt(stmt)) {
      return null;
    }
    if (stmt.kind === 'block') {
      return <div key={key} className="flex flex-col gap-1.5">{renderStmtList(stmt.statements, key)}</div>;
    }

    const line = stmt.loc?.startLine;
    const isActive = isLineActive(stmt.loc, activeLine);
    const isVisited = line ? visitedLinesUpToNow.has(line) : false;

    if (stmt.kind === 'if') {
      const condText = fmtExpr(stmt.condition);
      const isCondActive =
        isLineActive(stmt.condition.loc ?? stmt.loc, activeLine) &&
        (!stmt.thenBranch.loc ||
          stmt.thenBranch.loc.startLine !== activeLine ||
          currentSnapshot?.event.kind === 'branch');
      const showOutline = claimLayout(isCondActive);
      const lastBranchSnap = [...snapshots.slice(0, stepIndex + 1)]
        .reverse()
        .find((s) => s.event.kind === 'branch' && s.activeLine === line);
      const branchTaken =
        lastBranchSnap?.event.title.includes('true')
          ? 'true'
          : lastBranchSnap?.event.title.includes('false')
            ? 'false'
            : null;
      const inThen = locContains(stmt.thenBranch.loc, currentSnapshot?.activeRange);
      const inElse = locContains(stmt.elseBranch?.loc, currentSnapshot?.activeRange);

      return (
        <motion.div
          key={key}
          layout
          className={`relative rounded-lg border bg-panel border-edge-subtle overflow-hidden ${
            isCondActive ? 'jblock-is-active border-brand-bright/60' : ''
          } ${!isVisited && !isCondActive ? 'opacity-75' : ''}`}
        >
          {renderActiveOutline(showOutline)}
          <div
            className="relative z-[2] flex items-center justify-between gap-2 px-3 py-2 bg-card/65 border-b border-edge-subtle cursor-pointer hover:bg-card-hover/60"
            onClick={() => jumpToLine(line)}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-6 h-6 rounded-md grid place-items-center bg-brand/15 text-brand-bright border border-brand/30 shrink-0">
                <GitBranch size={13} />
              </div>
              <div className="min-w-0">
                <code className="font-mono text-xs font-semibold text-ink block truncate">
                  if ({condText})
                </code>
                <span className="text-[10.5px] font-mono text-ink-faint">branch condition</span>
              </div>
            </div>
            {branchTaken && (
              <span
                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border shrink-0 ${
                  branchTaken === 'true'
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                }`}
              >
                {branchTaken === 'true' ? 'TRUE' : 'FALSE'}
              </span>
            )}
          </div>

          <div className="p-2 flex flex-col gap-1.5">
            <div className={`pl-2 border-l-2 ${inThen ? 'border-emerald-400' : 'border-edge-subtle'} flex flex-col gap-1`}>
              <span className="font-mono text-[9.5px] uppercase tracking-wider text-ink-faint">then</span>
              {renderBlockOrStmt(stmt.thenBranch, `${key}-then`)}
            </div>
            {stmt.elseBranch && (
              <div className={`pl-2 border-l-2 ${inElse ? 'border-rose-400' : 'border-edge-subtle'} flex flex-col gap-1`}>
                <span className="font-mono text-[9.5px] uppercase tracking-wider text-ink-faint">else</span>
                {renderBlockOrStmt(stmt.elseBranch, `${key}-else`)}
              </div>
            )}
          </div>
        </motion.div>
      );
    }

    if (stmt.kind === 'while' || stmt.kind === 'doWhile' || stmt.kind === 'for' || stmt.kind === 'enhancedFor') {
      const condText =
        stmt.kind === 'while' || stmt.kind === 'doWhile'
          ? `while (${fmtExpr(stmt.condition)})`
          : stmt.kind === 'for'
            ? `for (${stmt.initVar ? stmt.initVar.declarators.map((d) => `${d.name} = ${d.initializer ? fmtInit(d.initializer) : '?'}`).join(', ') : ''}; ${stmt.condition ? fmtExpr(stmt.condition) : 'true'}; ${stmt.updates.map(fmtExpr).join(', ')})`
            : `for (${fmtType(stmt.varType)} ${stmt.varName} : ${fmtExpr(stmt.iterable)})`;
      const loopTag =
        stmt.kind === 'for'
          ? 'FOR LOOP'
          : stmt.kind === 'enhancedFor'
            ? 'FOR-EACH'
            : stmt.kind === 'doWhile'
              ? 'DO-WHILE'
              : 'WHILE LOOP';
      const loopSteps = line ? lineToSteps.get(line) ?? [] : [];
      const totalIters = loopSteps.filter((s) => snapshots[s]?.event.kind === 'loop').length;
      const iterNum = loopSteps.filter((s) => s <= stepIndex && snapshots[s]?.event.kind === 'loop').length;
      const showLoopOutline = claimLayout(isActive);

      return (
        <motion.div
          key={key}
          layout
          className={`relative rounded-lg border bg-panel border-edge-subtle overflow-hidden ${
            isActive ? 'jblock-is-active border-amber-400/50' : ''
          } ${!isVisited && !isActive ? 'opacity-75' : ''}`}
        >
          {renderActiveOutline(showLoopOutline)}
          <div
            className="relative z-[2] flex items-center justify-between gap-2 px-3 py-2 bg-card/65 border-b border-edge-subtle cursor-pointer hover:bg-card-hover/60"
            onClick={() => jumpToLine(line)}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-6 h-6 rounded-md grid place-items-center bg-amber-500/15 text-amber-400 border border-amber-500/30 shrink-0">
                <Repeat size={13} />
              </div>
              <div className="min-w-0">
                <code className="font-mono text-xs font-semibold text-ink block truncate">{condText}</code>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="text-[10.5px] font-mono text-ink-faint">{loopTag}</span>
                  {iterNum > 0 && (
                    <span className="font-mono text-[10px] px-1.5 py-0 rounded bg-amber-500/15 text-amber-300 border border-amber-500/25">
                      iteration {iterNum}{totalIters > 0 ? ` of ${totalIters}` : ''}
                    </span>
                  )}
                </div>
              </div>
            </div>
            {iterNum > 0 && (
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
                TRUE
              </span>
            )}
          </div>

          <div className="p-2 flex flex-col gap-1">{renderBlockOrStmt(stmt.body, `${key}-body`)}</div>
        </motion.div>
      );
    }

    if (stmt.kind === 'try') {
      return (
        <motion.div key={key} layout className="rounded-lg border border-edge-subtle bg-panel overflow-hidden">
          <div className="flex items-center gap-2.5 px-3 py-2 bg-card/65 border-b border-edge-subtle">
            <div className="w-6 h-6 rounded-md grid place-items-center bg-rose-500/15 text-rose-400 border border-rose-500/30">
              <ShieldAlert size={13} />
            </div>
            <span className="font-mono text-xs font-semibold text-ink">try / catch</span>
          </div>
          <div className="p-2 flex flex-col gap-1.5">
            {renderStmtList(stmt.tryBlock.statements, `${key}-try`)}
            {stmt.catches.map((c, ci) => (
              <div key={ci} className="pl-2 border-l-2 border-rose-400/40 flex flex-col gap-1">
                <span className="font-mono text-[10px] text-rose-300">
                  catch ({c.types.join('|')} {c.varName})
                </span>
                {renderStmtList(c.body.statements, `${key}-c${ci}`)}
              </div>
            ))}
            {stmt.finallyBlock && (
              <div className="pl-2 border-l-2 border-emerald-400/40 flex flex-col gap-1">
                <span className="font-mono text-[10px] text-emerald-300">finally</span>
                {renderStmtList(stmt.finallyBlock.statements, `${key}-fin`)}
              </div>
            )}
          </div>
        </motion.div>
      );
    }

    if (stmt.kind === 'switch') {
      return (
        <motion.div key={key} layout className="rounded-lg border border-edge-subtle bg-panel overflow-hidden">
          <div
            className="flex items-center gap-2 px-3 py-2 bg-card/65 border-b border-edge-subtle cursor-pointer"
            onClick={() => jumpToLine(line)}
          >
            <GitBranch size={13} className="text-brand-bright" />
            <code className="font-mono text-xs font-semibold text-ink">switch ({fmtExpr(stmt.selector)})</code>
          </div>
          <div className="p-2 flex flex-col gap-1.5">
            {stmt.cases.map((c, ci) => (
              <div key={ci} className="pl-2 border-l-2 border-edge-subtle flex flex-col gap-1">
                <span className="font-mono text-[10px] text-ink-faint">
                  {c.isDefault ? 'default' : `case ${c.labels.map(fmtExpr).join(', ')}`}
                </span>
                {renderStmtList(c.statements, `${key}-sc${ci}`)}
              </div>
            ))}
          </div>
        </motion.div>
      );
    }

    // Leaf statement row (Numbered execution row style matching reference)
    let codeLabel = '';
    let liveHint: string | undefined;
    let leafKind: 'var' | 'return' | 'input' | 'step' = 'step';

    if (stmt.kind === 'varDecl') {
      leafKind = 'var';
      codeLabel = `${fmtType(stmt.type)} ${stmt.declarators
        .map((d) => `${d.name}${d.initializer ? ` = ${fmtInit(d.initializer)}` : ''}`)
        .join(', ')};`;
      const vals = stmt.declarators
        .map((d) => {
          const val = findVarValue(currentSnapshot, d.name);
          return val !== undefined ? `${d.name}=${val}` : null;
        })
        .filter(Boolean);
      if (vals.length > 0) liveHint = vals.join(', ');
    } else if (stmt.kind === 'return') {
      leafKind = 'return';
      codeLabel = `return${stmt.value ? ` ${fmtExpr(stmt.value)}` : ''};`;
      if (isActive && activeFrame?.returnValue) {
        liveHint = formatJavaValue(activeFrame.returnValue, currentSnapshot?.heap ?? {});
      }
    } else if (stmt.kind === 'throw') {
      codeLabel = `throw ${fmtExpr(stmt.expr)};`;
    } else if (stmt.kind === 'exprStmt') {
      codeLabel = `${fmtExpr(stmt.expr)};`;
      if (/\.(next|nextLine|nextInt|nextDouble|nextLong|nextBoolean|hasNext)\b/.test(codeLabel)) {
        leafKind = 'input';
      }
      if (stmt.expr.kind === 'assign' && stmt.expr.target.kind === 'ident') {
        const v = findVarValue(currentSnapshot, stmt.expr.target.name);
        if (v !== undefined) liveHint = `${stmt.expr.target.name}=${v}`;
      }
    } else {
      codeLabel = `${stmt.kind};`;
    }

    const showOutline = claimLayout(isActive);

    if (leafKind === 'return') {
      return (
        <motion.div
          key={key}
          layout
          className={`relative flex items-center justify-between gap-2 px-3 py-2 rounded-lg border bg-panel cursor-pointer transition-colors ${
            isActive
              ? 'jblock-is-active border-brand-bright/65 bg-brand/10'
              : 'border-edge-subtle hover:bg-card'
          } ${!isVisited && !isActive ? 'opacity-70' : ''}`}
          onClick={() => jumpToLine(line)}
        >
          {renderActiveOutline(showOutline)}
          <div className="relative z-[2] flex items-center gap-2.5 min-w-0">
            <div className="w-6 h-6 rounded-md grid place-items-center bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
              <ArrowRight size={13} />
            </div>
            <div className="min-w-0">
              <code className="font-mono text-xs font-semibold text-ink block truncate">{codeLabel}</code>
              <span className="text-[10.5px] font-mono text-ink-faint">
                {liveHint ? `returns ${liveHint}` : isVisited ? 'returned' : 'pending'}
              </span>
            </div>
          </div>
          {isActive ? (
            <span className="relative z-[2] font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-brand text-white shrink-0">
              NOW
            </span>
          ) : (
            <span className="w-1.5 h-1.5 rounded-full bg-edge-strong shrink-0" />
          )}
        </motion.div>
      );
    }

    return (
      <motion.div
        key={key}
        layout
        className={`relative flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border cursor-pointer transition-colors ${
          isActive
            ? 'jblock-is-active border-brand-bright/60 bg-brand/15'
            : 'border-transparent bg-surface/65 hover:bg-card hover:border-edge-subtle'
        } ${!isVisited && !isActive ? 'opacity-65' : ''}`}
        onClick={() => jumpToLine(line)}
      >
        {renderActiveOutline(showOutline)}
        <div className="relative z-[2] flex items-center gap-2 min-w-0">
          <span className="font-mono text-[10.5px] text-ink-faint w-5 shrink-0">{padLine(line)}</span>
          {leafKind === 'input' && <Keyboard size={12} className="text-amber-400 shrink-0" />}
          {leafKind === 'var' && <Variable size={12} className="text-ink-faint shrink-0" />}
          <code className="font-mono text-[11.5px] text-ink truncate">{codeLabel}</code>
        </div>

        <div className="relative z-[2] flex items-center gap-1.5 shrink-0">
          {liveHint && (
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-card border border-edge-subtle text-emerald-400">
              {liveHint}
            </span>
          )}
          {isActive ? (
            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-brand text-white">
              NOW
            </span>
          ) : isVisited ? (
            <Check size={12} className="text-emerald-400" />
          ) : null}
        </div>
      </motion.div>
    );
  };

  const renderMethodOrCtor = (
    clsName: string,
    item: JavaMethodDecl | JavaConstructorDecl,
    isCtor: boolean,
    key: string,
  ) => {
    const id = `${clsName}:${key}`;
    const isCollapsed = Boolean(collapsedIds[id]);
    const isTopActive =
      activeFrame?.className === clsName &&
      (isCtor ? activeFrame.isConstructor : activeFrame.methodName === item.name);
    const activeDepth = activeFrame?.depth ?? 1;
    const paramList = item.parameters.map((p) => `${fmtType(p.type)} ${p.name}`).join(', ');
    const stmts = item.body?.statements ?? [];

    return (
      <div
        key={id}
        className={`rounded-lg border bg-panel overflow-hidden ${
          isTopActive ? 'border-brand-bright/50' : 'border-edge-subtle'
        }`}
      >
        <div
          className="flex items-center justify-between gap-2 px-3 py-2 bg-card/70 border-b border-edge-subtle cursor-pointer hover:bg-card-hover/60"
          onClick={() => toggleCollapse(id)}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-6 h-6 rounded-md grid place-items-center bg-brand/15 text-brand-bright border border-brand/30 shrink-0">
              <Code2 size={13} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                {isCollapsed ? <ChevronRight size={12} className="text-ink-faint" /> : <ChevronDown size={12} className="text-ink-faint" />}
                <code className="font-mono text-xs font-semibold text-ink truncate">
                  {item.name}({paramList})
                </code>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[10.5px] font-mono text-ink-faint">
                  {isCtor ? 'constructor' : 'method call'}
                </span>
                {isTopActive && (
                  <span className="font-mono text-[10px] px-1.5 rounded bg-surface border border-edge-subtle text-ink-muted">
                    depth {activeDepth}
                  </span>
                )}
              </div>
            </div>
          </div>

          {isTopActive && (
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-surface border border-edge-strong text-ink shrink-0">
              ACTIVE
            </span>
          )}
        </div>

        <AnimatePresence initial={false}>
          {!isCollapsed && (
            <motion.div
              className="p-2 flex flex-col gap-2"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
            >
              {renderStmtList(stmts, id)}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  const renderClass = (cls: JavaClassDecl) => (
    <div key={cls.name} className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <span className="font-mono text-[11px] font-semibold text-ink-faint">
          {cls.kind} {cls.name}
          {cls.superClass ? ` extends ${cls.superClass}` : ''}
        </span>
      </div>
      <div className="flex flex-col gap-2.5 shrink-0">
        {cls.constructors.map((c, idx) => renderMethodOrCtor(cls.name, c, true, `ctor-${idx}`))}
        {cls.methods.map((m, idx) => renderMethodOrCtor(cls.name, m, false, `m-${m.name}-${idx}`))}
      </div>
    </div>
  );

  return (
    <section
      data-tour-id="blocks"
      className={`flex flex-col min-h-0 overflow-hidden bg-canvas ${
        isSplitMode ? 'max-[1180px]:border-b border-edge-subtle' : ''
      }`}
      aria-label="Interactive Execution Blocks"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-surface border-b border-edge-subtle shrink-0">
        <span className="flex items-center gap-1.5 text-[10.5px] font-mono font-semibold uppercase tracking-wider text-ink-faint">
          <Boxes size={12} />
          <span>CONTROL FLOW</span>
        </span>
        <span className="font-mono text-[11px] text-ink-faint truncate">
          {activeFrame ? `${activeFrame.className}.${activeFrame.methodName}()` : 'Click any block'}
        </span>
      </div>

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-auto overscroll-contain p-3 flex flex-col gap-3">
        {!program || program.classes.length === 0 ? (
          <div className="p-5 text-center text-ink-faint text-xs border border-dashed border-edge-subtle rounded-lg shrink-0">
            Fix syntax errors in the Java editor to inspect interactive execution blocks.
          </div>
        ) : (
          <div className="flex flex-col gap-4 shrink-0">
            {program.classes.map((cls, ci) => (
              <div key={cls.name} className="flex flex-col gap-2">
                {ci > 0 && (
                  <div className="flex justify-center py-0.5 text-edge-strong">
                    <ArrowDown size={13} />
                  </div>
                )}
                {renderClass(cls)}
              </div>
            ))}
          </div>
        )}

        {/* "What just happened?" Sparkle Callout */}
        {currentSnapshot && (
          <motion.div
            key={`explain-${stepIndex}`}
            className="mt-auto rounded-lg border border-brand/35 bg-brand/10 px-3 py-2.5 flex items-start gap-2"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16 }}
          >
            <Sparkles size={14} className="text-brand-bright shrink-0 mt-0.5" />
            <div className="text-[11.5px] leading-snug text-ink-muted">
              <strong className="text-ink font-semibold">What just happened?</strong>{' '}
              <span className="font-mono text-brand-bright">{currentSnapshot.event.title}</span> —{' '}
              {currentSnapshot.event.detail}
            </div>
          </motion.div>
        )}
      </div>
    </section>
  );
}
