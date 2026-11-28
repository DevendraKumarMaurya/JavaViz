import { parse, type CstNode, type IToken } from 'java-parser';
import type {
  ArrayCreationExpressionCstNode,
  ArrayInitializerCstNode,
  BasicForStatementCstNode,
  BinaryExpressionCstNode,
  BlockCstNode,
  BlockStatementCstNode,
  CastExpressionCstNode,
  CatchClauseCstNode,
  ClassBodyCstNode,
  ClassDeclarationCstNode,
  ClassOrInterfaceTypeCstNode,
  ConditionalExpressionCstNode,
  ConstructorDeclarationCstNode,
  DimsCstNode,
  EnhancedForStatementCstNode,
  EnumDeclarationCstNode,
  ExplicitConstructorInvocationCstNode,
  ExpressionCstNode,
  FieldDeclarationCstNode,
  FormalParameterListCstNode,
  FqnOrRefTypeCstNode,
  IfStatementCstNode,
  InterfaceDeclarationCstNode,
  LambdaExpressionCstNode,
  LiteralCstNode,
  LocalVariableDeclarationCstNode,
  MethodDeclarationCstNode,
  NewExpressionCstNode,
  NormalClassDeclarationCstNode,
  PrimaryCstNode,
  RecordDeclarationCstNode,
  ReferenceTypeCstNode,
  StatementCstNode,
  SwitchStatementCstNode,
  TryStatementCstNode,
  UnaryExpressionCstNode,
  UnannTypeCstNode,
  UnqualifiedClassInstanceCreationExpressionCstNode,
  VariableDeclaratorCstNode,
  VariableInitializerCstNode,
} from 'java-parser';
import type {
  JavaBlockStmt,
  JavaCatchClause,
  JavaClassDecl,
  JavaConstructorDecl,
  JavaEnumConstant,
  JavaExpr,
  JavaFieldDecl,
  JavaMethodDecl,
  JavaParameter,
  JavaProgram,
  JavaStmt,
  JavaSwitchCase,
  JavaTypeRef,
  JavaVarDeclarator,
  JavaVarDeclStmt,
  JavaVarInitializer,
} from './ast';
import type { EngineErrorInfo, SourceLocation } from './types';

function isToken(x: unknown): x is IToken {
  return Boolean(x && typeof x === 'object' && 'image' in x && 'startOffset' in x);
}

function isCstNode(x: unknown): x is CstNode {
  return Boolean(x && typeof x === 'object' && 'children' in x && 'name' in x);
}

function collectTokenBounds(node: CstNode | IToken): SourceLocation | undefined {
  if (isToken(node)) {
    return {
      startLine: node.startLine ?? 1,
      startColumn: node.startColumn ?? 1,
      endLine: node.endLine ?? node.startLine ?? 1,
      endColumn: node.endColumn ?? node.startColumn ?? 1,
      startOffset: node.startOffset,
      endOffset: node.endOffset ?? node.startOffset,
    };
  }
  if (node.location && typeof node.location.startLine === 'number') {
    return {
      startLine: node.location.startLine,
      startColumn: node.location.startColumn ?? 1,
      endLine: node.location.endLine ?? node.location.startLine,
      endColumn: node.location.endColumn ?? node.location.startColumn ?? 1,
      startOffset: node.location.startOffset,
      endOffset: node.location.endOffset ?? node.location.startOffset,
    };
  }

  let best: SourceLocation | undefined;
  for (const val of Object.values(node.children)) {
    if (!Array.isArray(val)) continue;
    for (const item of val) {
      if (!isToken(item) && !isCstNode(item)) continue;
      const b = collectTokenBounds(item);
      if (!b) continue;
      if (!best) {
        best = { ...b };
      } else {
        if (b.startOffset < best.startOffset) {
          best.startOffset = b.startOffset;
          best.startLine = b.startLine;
          best.startColumn = b.startColumn;
        }
        if (b.endOffset > best.endOffset) {
          best.endOffset = b.endOffset;
          best.endLine = b.endLine;
          best.endColumn = b.endColumn;
        }
      }
    }
  }
  return best;
}

function getLoc(node: CstNode | IToken | undefined): SourceLocation | undefined {
  if (!node) return undefined;
  return collectTokenBounds(node);
}

function first<T>(arr: T[] | undefined): T | undefined {
  return arr && arr.length > 0 ? arr[0] : undefined;
}

function unescapeJavaString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    i++;
    if (i >= raw.length) break;
    const esc = raw[i];
    switch (esc) {
      case 'n':
        out += '\n';
        break;
      case 'r':
        out += '\r';
        break;
      case 't':
        out += '\t';
        break;
      case 'b':
        out += '\b';
        break;
      case 'f':
        out += '\f';
        break;
      case '\\':
        out += '\\';
        break;
      case "'":
        out += "'";
        break;
      case '"':
        out += '"';
        break;
      case 's':
        out += ' ';
        break;
      case 'u': {
        while (i + 1 < raw.length && raw[i + 1] === 'u') i++;
        const hex = raw.slice(i + 1, i + 5);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += String.fromCharCode(parseInt(hex, 16));
          i += 4;
        }
        break;
      }
      default: {
        if (esc >= '0' && esc <= '7') {
          let oct = esc;
          if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') {
            oct += raw[++i];
            if (esc <= '3' && i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') {
              oct += raw[++i];
            }
          }
          out += String.fromCharCode(parseInt(oct, 8));
        } else {
          out += esc;
        }
        break;
      }
    }
  }
  return out;
}

function parseTextBlock(raw: string): string {
  let inner = raw.slice(3, -3);
  if (inner.startsWith('\r\n')) inner = inner.slice(2);
  else if (inner.startsWith('\n') || inner.startsWith('\r')) inner = inner.slice(1);
  const lines = inner.split(/\r?\n/);
  let minIndent = Infinity;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed.length === 0 && i < lines.length - 1) continue;
    const indent = line.match(/^[ \t]*/)?.[0].length ?? 0;
    if (indent < minIndent) minIndent = indent;
  }
  const stripped =
    minIndent === Infinity
      ? lines
      : lines.map((l) => (l.length >= minIndent ? l.slice(minIndent) : ''));
  return unescapeJavaString(stripped.join('\n'));
}

function countDims(dimsList: DimsCstNode[] | undefined): number {
  if (!dimsList) return 0;
  let count = 0;
  for (const d of dimsList) {
    count += d.children.LSquare?.length ?? 0;
  }
  return count;
}

function lowerClassOrInterfaceType(node: ClassOrInterfaceTypeCstNode): JavaTypeRef {
  const parts = node.children.classType.map((ct) => ct.children.Identifier.map((t) => t.image).join('.'));
  const fullName = parts.join('.');
  const lastCt = node.children.classType[node.children.classType.length - 1];
  const typeArgsNode = first(lastCt?.children.typeArguments);
  const typeArgs = typeArgsNode?.children.typeArgumentList?.[0]?.children.typeArgument.map((ta) => {
    if (ta.children.referenceType?.[0]) {
      return lowerReferenceType(ta.children.referenceType[0]);
    }
    return { name: 'Object', dimensions: 0, isPrimitive: false };
  });
  return {
    name: fullName,
    dimensions: 0,
    typeArgs,
    isPrimitive: false,
    loc: getLoc(node),
  };
}

function lowerPrimitiveName(node: { children: { numericType?: any[]; Boolean?: IToken[] } }): string {
  if (node.children.Boolean) return 'boolean';
  const num = first(node.children.numericType) as { children: { integralType?: any[]; floatingPointType?: any[] } } | undefined;
  if (!num) return 'int';
  const intg = first(num.children.integralType) as { children: Record<string, unknown> } | undefined;
  if (intg) {
    if (intg.children.Byte) return 'byte';
    if (intg.children.Short) return 'short';
    if (intg.children.Int) return 'int';
    if (intg.children.Long) return 'long';
    if (intg.children.Char) return 'char';
  }
  const fp = first(num.children.floatingPointType) as { children: Record<string, unknown> } | undefined;
  if (fp) {
    if (fp.children.Float) return 'float';
    if (fp.children.Double) return 'double';
  }
  return 'int';
}

function lowerReferenceType(node: ReferenceTypeCstNode): JavaTypeRef {
  const dims = countDims(node.children.dims);
  if (node.children.primitiveType?.[0]) {
    return {
      name: lowerPrimitiveName(node.children.primitiveType[0]),
      dimensions: dims,
      isPrimitive: dims === 0,
      loc: getLoc(node),
    };
  }
  const cit = first(node.children.classOrInterfaceType);
  if (cit) {
    const base = lowerClassOrInterfaceType(cit);
    return {
      ...base,
      dimensions: dims,
      isPrimitive: false,
      loc: getLoc(node),
    };
  }
  return { name: 'Object', dimensions: dims, isPrimitive: false, loc: getLoc(node) };
}

function lowerUnannType(node: UnannTypeCstNode): JavaTypeRef {
  const primWithDims = first(node.children.unannPrimitiveTypeWithOptionalDimsSuffix);
  if (primWithDims) {
    const base = lowerPrimitiveName(primWithDims.children.unannPrimitiveType[0]);
    const dims = countDims(primWithDims.children.dims);
    return {
      name: base,
      dimensions: dims,
      isPrimitive: dims === 0,
      loc: getLoc(node),
    };
  }
  const ref = first(node.children.unannReferenceType);
  if (ref) {
    const cit = ref.children.unannClassOrInterfaceType[0];
    const ct = cit.children.unannClassType[0];
    const name = ct.children.Identifier.map((t) => t.image).join('.');
    const dims = countDims(ref.children.dims);
    const typeArgsNode = first(ct.children.typeArguments);
    const typeArgs = typeArgsNode?.children.typeArgumentList?.[0]?.children.typeArgument.map((ta) => {
      if (ta.children.referenceType?.[0]) {
        return lowerReferenceType(ta.children.referenceType[0]);
      }
      return { name: 'Object', dimensions: 0, isPrimitive: false };
    });
    return {
      name,
      dimensions: dims,
      typeArgs,
      isPrimitive: false,
      loc: getLoc(node),
    };
  }
  return { name: 'Object', dimensions: 0, isPrimitive: false, loc: getLoc(node) };
}

function extractVisibility(modifiers: { children: { Public?: IToken[]; Protected?: IToken[]; Private?: IToken[] } }[] | undefined): 'public' | 'protected' | 'private' | 'package' {
  if (!modifiers) return 'package';
  for (const m of modifiers) {
    if (m.children.Public) return 'public';
    if (m.children.Protected) return 'protected';
    if (m.children.Private) return 'private';
  }
  return 'package';
}

function hasModifier(modifiers: { children: Record<string, unknown> }[] | undefined, key: string): boolean {
  if (!modifiers) return false;
  return modifiers.some((m) => Boolean(m.children[key]));
}

function lowerVariableInitializer(node: VariableInitializerCstNode): JavaVarInitializer {
  if (node.children.expression?.[0]) {
    return {
      kind: 'expr',
      expr: lowerExpression(node.children.expression[0]),
      loc: getLoc(node),
    };
  }
  const arrInit = first(node.children.arrayInitializer);
  return lowerArrayInitializer(arrInit!);
}

function lowerArrayInitializer(node: ArrayInitializerCstNode): JavaVarInitializer {
  const list = first(node.children.variableInitializerList);
  const elements = list ? list.children.variableInitializer.map(lowerVariableInitializer) : [];
  return {
    kind: 'arrayInit',
    elements,
    loc: getLoc(node),
  };
}

function lowerVarDeclarator(node: VariableDeclaratorCstNode): JavaVarDeclarator {
  const idNode = node.children.variableDeclaratorId[0];
  const name = idNode.children.Identifier?.[0]?.image ?? '_';
  const extraDims = countDims(idNode.children.dims);
  const initNode = first(node.children.variableInitializer);
  return {
    name,
    extraDims,
    initializer: initNode ? lowerVariableInitializer(initNode) : undefined,
    loc: getLoc(node),
  };
}

function lowerFormalParameters(listNode: FormalParameterListCstNode | undefined): JavaParameter[] {
  if (!listNode) return [];
  return listNode.children.formalParameter.map((fp) => {
    const reg = first(fp.children.variableParaRegularParameter);
    if (reg) {
      const idNode = reg.children.variableDeclaratorId[0];
      const baseType = lowerUnannType(reg.children.unannType[0]);
      const extraDims = countDims(idNode.children.dims);
      return {
        name: idNode.children.Identifier?.[0]?.image ?? '_',
        type: {
          ...baseType,
          dimensions: baseType.dimensions + extraDims,
          isPrimitive: baseType.isPrimitive && extraDims === 0,
        },
        isFinal: hasModifier(reg.children.variableModifier, 'Final'),
        isVarArgs: false,
        loc: getLoc(fp),
      };
    }
    const varArg = fp.children.variableArityParameter![0];
    const baseType = lowerUnannType(varArg.children.unannType[0]);
    return {
      name: varArg.children.Identifier[0].image,
      type: {
        ...baseType,
        dimensions: baseType.dimensions + 1,
        isPrimitive: false,
      },
      isFinal: hasModifier(varArg.children.variableModifier, 'Final'),
      isVarArgs: true,
      loc: getLoc(fp),
    };
  });
}

function lowerLocalVarDecl(node: LocalVariableDeclarationCstNode): JavaVarDeclStmt {
  const isFinal = hasModifier(node.children.variableModifier, 'Final');
  const typeNode = node.children.localVariableType[0];
  const type: JavaTypeRef = typeNode.children.Var
    ? { name: 'var', dimensions: 0, isPrimitive: false, isVar: true, loc: getLoc(typeNode) }
    : lowerUnannType(typeNode.children.unannType![0]);

  const declarators = node.children.variableDeclaratorList[0].children.variableDeclarator.map(lowerVarDeclarator);
  return {
    kind: 'varDecl',
    type,
    isFinal,
    declarators,
    loc: getLoc(node),
  };
}

function lowerBlock(node: BlockCstNode): JavaBlockStmt {
  const stmtsNode = first(node.children.blockStatements);
  const statements: JavaStmt[] = [];
  if (stmtsNode) {
    for (const bs of stmtsNode.children.blockStatement) {
      statements.push(...lowerBlockStatement(bs));
    }
  }
  return {
    kind: 'block',
    statements,
    loc: getLoc(node),
  };
}

function lowerBlockStatement(node: BlockStatementCstNode): JavaStmt[] {
  if (node.children.localVariableDeclarationStatement?.[0]) {
    const lvd = node.children.localVariableDeclarationStatement[0].children.localVariableDeclaration[0];
    return [lowerLocalVarDecl(lvd)];
  }
  if (node.children.statement?.[0]) {
    return [lowerStatement(node.children.statement[0])];
  }
  return [];
}

function lowerStatement(node: StatementCstNode): JavaStmt {
  if (node.children.ifStatement?.[0]) {
    return lowerIfStatement(node.children.ifStatement[0]);
  }
  if (node.children.whileStatement?.[0]) {
    const w = node.children.whileStatement[0];
    return {
      kind: 'while',
      condition: lowerExpression(w.children.expression[0]),
      body: lowerStatement(w.children.statement[0]),
      loc: getLoc(w),
    };
  }
  if (node.children.forStatement?.[0]) {
    const f = node.children.forStatement[0];
    if (f.children.basicForStatement?.[0]) {
      return lowerBasicFor(f.children.basicForStatement[0]);
    }
    return lowerEnhancedFor(f.children.enhancedForStatement![0]);
  }
  if (node.children.labeledStatement?.[0]) {
    const lb = node.children.labeledStatement[0];
    return {
      kind: 'labeled',
      label: lb.children.Identifier[0].image,
      statement: lowerStatement(lb.children.statement[0]),
      loc: getLoc(lb),
    };
  }

  const sub = node.children.statementWithoutTrailingSubstatement![0];
  if (sub.children.block?.[0]) {
    return lowerBlock(sub.children.block[0]);
  }
  if (sub.children.emptyStatement?.[0]) {
    return { kind: 'empty', loc: getLoc(sub) };
  }
  if (sub.children.expressionStatement?.[0]) {
    const expr = sub.children.expressionStatement[0].children.statementExpression[0].children.expression[0];
    return {
      kind: 'exprStmt',
      expr: lowerExpression(expr),
      loc: getLoc(sub),
    };
  }
  if (sub.children.returnStatement?.[0]) {
    const r = sub.children.returnStatement[0];
    return {
      kind: 'return',
      value: r.children.expression?.[0] ? lowerExpression(r.children.expression[0]) : undefined,
      loc: getLoc(r),
    };
  }
  if (sub.children.doStatement?.[0]) {
    const d = sub.children.doStatement[0];
    return {
      kind: 'doWhile',
      body: lowerStatement(d.children.statement[0]),
      condition: lowerExpression(d.children.expression[0]),
      loc: getLoc(d),
    };
  }
  if (sub.children.breakStatement?.[0]) {
    const b = sub.children.breakStatement[0];
    return {
      kind: 'break',
      label: b.children.Identifier?.[0]?.image,
      loc: getLoc(b),
    };
  }
  if (sub.children.continueStatement?.[0]) {
    const c = sub.children.continueStatement[0];
    return {
      kind: 'continue',
      label: c.children.Identifier?.[0]?.image,
      loc: getLoc(c),
    };
  }
  if (sub.children.throwStatement?.[0]) {
    const t = sub.children.throwStatement[0];
    return {
      kind: 'throw',
      expr: lowerExpression(t.children.expression[0]),
      loc: getLoc(t),
    };
  }
  if (sub.children.switchStatement?.[0]) {
    return lowerSwitchStatement(sub.children.switchStatement[0]);
  }
  if (sub.children.tryStatement?.[0]) {
    return lowerTryStatement(sub.children.tryStatement[0]);
  }
  if (sub.children.assertStatement?.[0]) {
    const a = sub.children.assertStatement[0];
    return {
      kind: 'assert',
      condition: lowerExpression(a.children.expression[0]),
      message: a.children.expression[1] ? lowerExpression(a.children.expression[1]) : undefined,
      loc: getLoc(a),
    };
  }
  if (sub.children.yieldStatement?.[0]) {
    const y = sub.children.yieldStatement[0];
    return {
      kind: 'yield',
      value: lowerExpression(y.children.expression[0]),
      loc: getLoc(y),
    };
  }
  if (sub.children.synchronizedStatement?.[0]) {
    const s = sub.children.synchronizedStatement[0];
    return lowerBlock(s.children.block[0]);
  }
  return { kind: 'empty', loc: getLoc(node) };
}

function lowerIfStatement(node: IfStatementCstNode): JavaStmt {
  return {
    kind: 'if',
    condition: lowerExpression(node.children.expression[0]),
    thenBranch: lowerStatement(node.children.statement[0]),
    elseBranch: node.children.statement[1] ? lowerStatement(node.children.statement[1]) : undefined,
    loc: getLoc(node),
  };
}

function lowerBasicFor(node: BasicForStatementCstNode): JavaStmt {
  let initVar: JavaVarDeclStmt | undefined;
  let initExprs: JavaExpr[] | undefined;
  const initNode = first(node.children.forInit);
  if (initNode) {
    if (initNode.children.localVariableDeclaration?.[0]) {
      initVar = lowerLocalVarDecl(initNode.children.localVariableDeclaration[0]);
    } else if (initNode.children.statementExpressionList?.[0]) {
      initExprs = initNode.children.statementExpressionList[0].children.statementExpression.map((se) =>
        lowerExpression(se.children.expression[0]),
      );
    }
  }
  const updateNode = first(node.children.forUpdate);
  const updates = updateNode
    ? updateNode.children.statementExpressionList[0].children.statementExpression.map((se) =>
        lowerExpression(se.children.expression[0]),
      )
    : [];

  return {
    kind: 'for',
    initVar,
    initExprs,
    condition: node.children.expression?.[0] ? lowerExpression(node.children.expression[0]) : undefined,
    updates,
    body: lowerStatement(node.children.statement[0]),
    loc: getLoc(node),
  };
}

function lowerEnhancedFor(node: EnhancedForStatementCstNode): JavaStmt {
  const decl = lowerLocalVarDecl(node.children.localVariableDeclaration[0]);
  const varName = decl.declarators[0]?.name ?? '_';
  return {
    kind: 'enhancedFor',
    varName,
    varType: decl.type,
    iterable: lowerExpression(node.children.expression[0]),
    body: lowerStatement(node.children.statement[0]),
    loc: getLoc(node),
  };
}

function lowerSwitchStatement(node: SwitchStatementCstNode): JavaStmt {
  const selector = lowerExpression(node.children.expression[0]);
  const sb = node.children.switchBlock[0];
  const cases: JavaSwitchCase[] = [];

  if (sb.children.switchBlockStatementGroup) {
    for (const grp of sb.children.switchBlockStatementGroup) {
      let isDefault = false;
      const labels: JavaExpr[] = [];
      for (const lbl of grp.children.switchLabel) {
        if (lbl.children.Default) isDefault = true;
        if (lbl.children.caseConstant) {
          for (const cc of lbl.children.caseConstant) {
            labels.push(lowerConditionalExpression(cc.children.conditionalExpression[0]));
          }
        }
        if (lbl.children.Null) {
          labels.push({ kind: 'literal', literalType: 'null', value: null, raw: 'null', loc: getLoc(lbl) });
        }
      }
      const stmts: JavaStmt[] = [];
      const bsNode = first(grp.children.blockStatements);
      if (bsNode) {
        for (const bs of bsNode.children.blockStatement) {
          stmts.push(...lowerBlockStatement(bs));
        }
      }
      cases.push({
        isDefault,
        labels,
        isArrow: false,
        statements: stmts,
        loc: getLoc(grp),
      });
    }
  }

  if (sb.children.switchRule) {
    for (const rule of sb.children.switchRule) {
      let isDefault = false;
      const labels: JavaExpr[] = [];
      for (const lbl of rule.children.switchLabel) {
        if (lbl.children.Default) isDefault = true;
        if (lbl.children.caseConstant) {
          for (const cc of lbl.children.caseConstant) {
            labels.push(lowerConditionalExpression(cc.children.conditionalExpression[0]));
          }
        }
        if (lbl.children.Null) {
          labels.push({ kind: 'literal', literalType: 'null', value: null, raw: 'null', loc: getLoc(lbl) });
        }
      }
      const stmts: JavaStmt[] = [];
      if (rule.children.block?.[0]) {
        stmts.push(lowerBlock(rule.children.block[0]));
      } else if (rule.children.expression?.[0]) {
        const expr = lowerExpression(rule.children.expression[0]);
        stmts.push({ kind: 'yield', value: expr, loc: getLoc(rule) });
      } else if (rule.children.throwStatement?.[0]) {
        const t = rule.children.throwStatement[0];
        stmts.push({ kind: 'throw', expr: lowerExpression(t.children.expression[0]), loc: getLoc(t) });
      }
      cases.push({
        isDefault,
        labels,
        isArrow: true,
        statements: stmts,
        loc: getLoc(rule),
      });
    }
  }

  return {
    kind: 'switch',
    selector,
    cases,
    loc: getLoc(node),
  };
}

function lowerCatchClause(node: CatchClauseCstNode): JavaCatchClause {
  const param = node.children.catchFormalParameter[0];
  const varName = param.children.variableDeclaratorId[0].children.Identifier?.[0]?.image ?? 'e';
  const catchType = param.children.catchType[0];
  const types: string[] = [];
  for (const u of catchType.children.unannClassType) {
    types.push(u.children.Identifier.map((t) => t.image).join('.'));
  }
  if (catchType.children.classType) {
    for (const c of catchType.children.classType) {
      types.push(c.children.Identifier.map((t) => t.image).join('.'));
    }
  }
  return {
    types,
    varName,
    body: lowerBlock(node.children.block[0]),
    loc: getLoc(node),
  };
}

function lowerTryStatement(node: TryStatementCstNode): JavaStmt {
  if (node.children.tryWithResourcesStatement?.[0]) {
    const twr = node.children.tryWithResourcesStatement[0];
    const resources: JavaVarDeclStmt[] = [];
    for (const res of twr.children.resourceSpecification[0].children.resourceList[0].children.resource) {
      if (res.children.localVariableDeclaration?.[0]) {
        resources.push(lowerLocalVarDecl(res.children.localVariableDeclaration[0]));
      }
    }
    return {
      kind: 'try',
      resources,
      tryBlock: lowerBlock(twr.children.block[0]),
      catches: twr.children.catches?.[0]?.children.catchClause.map(lowerCatchClause) ?? [],
      finallyBlock: twr.children.finally?.[0] ? lowerBlock(twr.children.finally[0].children.block[0]) : undefined,
      loc: getLoc(twr),
    };
  }
  return {
    kind: 'try',
    resources: [],
    tryBlock: lowerBlock(node.children.block![0]),
    catches: node.children.catches?.[0]?.children.catchClause.map(lowerCatchClause) ?? [],
    finallyBlock: node.children.finally?.[0] ? lowerBlock(node.children.finally[0].children.block[0]) : undefined,
    loc: getLoc(node),
  };
}

function lowerExpression(node: ExpressionCstNode): JavaExpr {
  if (node.children.lambdaExpression?.[0]) {
    return lowerLambda(node.children.lambdaExpression[0]);
  }
  return lowerConditionalExpression(node.children.conditionalExpression![0]);
}

function lowerLambda(node: LambdaExpressionCstNode): JavaExpr {
  const paramsNode = node.children.lambdaParameters[0];
  const params: string[] = [];
  if (paramsNode.children.Identifier?.[0]) {
    params.push(paramsNode.children.Identifier[0].image);
  } else if (paramsNode.children.lambdaParametersWithBraces?.[0]) {
    const list = first(paramsNode.children.lambdaParametersWithBraces[0].children.lambdaParameterList);
    if (list?.children.conciseLambdaParameterList?.[0]) {
      for (const p of list.children.conciseLambdaParameterList[0].children.conciseLambdaParameter) {
        params.push(p.children.Identifier?.[0]?.image ?? '_');
      }
    } else if (list?.children.normalLambdaParameterList?.[0]) {
      for (const p of list.children.normalLambdaParameterList[0].children.normalLambdaParameter) {
        if (p.children.regularLambdaParameter?.[0]) {
          params.push(p.children.regularLambdaParameter[0].children.variableDeclaratorId[0].children.Identifier?.[0]?.image ?? '_');
        } else if (p.children.variableArityParameter?.[0]) {
          params.push(p.children.variableArityParameter[0].children.Identifier[0].image);
        }
      }
    }
  }
  const body = node.children.lambdaBody[0];
  return {
    kind: 'lambda',
    params,
    bodyExpr: body.children.expression?.[0] ? lowerExpression(body.children.expression[0]) : undefined,
    bodyBlock: body.children.block?.[0] ? lowerBlock(body.children.block[0]) : undefined,
    loc: getLoc(node),
  };
}

function lowerConditionalExpression(node: ConditionalExpressionCstNode): JavaExpr {
  const cond = lowerBinaryExpression(node.children.binaryExpression[0]);
  if (node.children.QuestionMark && node.children.expression && node.children.expression.length >= 2) {
    return {
      kind: 'ternary',
      condition: cond,
      consequent: lowerExpression(node.children.expression[0]),
      alternate: lowerExpression(node.children.expression[1]),
      loc: getLoc(node),
    };
  }
  return cond;
}

const BINARY_PRECEDENCE: Record<string, number> = {
  '||': 1,
  '&&': 2,
  '|': 3,
  '^': 4,
  '&': 5,
  '==': 6,
  '!=': 6,
  '<': 7,
  '>': 7,
  '<=': 7,
  '>=': 7,
  '<<': 8,
  '>>': 8,
  '>>>': 8,
  '+': 9,
  '-': 9,
  '*': 10,
  '/': 10,
  '%': 10,
};

function lowerBinaryExpression(node: BinaryExpressionCstNode): JavaExpr {
  const c = node.children;
  if (c.AssignmentOperator?.[0] && c.expression?.[0]) {
    return {
      kind: 'assign',
      operator: c.AssignmentOperator[0].image,
      target: lowerUnaryExpression(c.unaryExpression[0]),
      value: lowerExpression(c.expression[0]),
      loc: getLoc(node),
    };
  }

  type Item =
    | { kind: 'unary'; offset: number; node: UnaryExpressionCstNode }
    | { kind: 'op'; offset: number; op: string; loc?: SourceLocation }
    | { kind: 'instanceof'; offset: number; refType?: ReferenceTypeCstNode; pattern?: any };

  const items: Item[] = [];
  for (const u of c.unaryExpression) {
    items.push({ kind: 'unary', offset: getLoc(u)?.startOffset ?? 0, node: u });
  }
  if (c.BinaryOperator) {
    for (const tok of c.BinaryOperator) {
      items.push({ kind: 'op', offset: tok.startOffset, op: tok.image, loc: getLoc(tok) });
    }
  }
  if (c.shiftOperator) {
    for (const sh of c.shiftOperator) {
      const op = sh.children.Less
        ? '<<'
        : (sh.children.Greater?.length ?? 0) >= 3
          ? '>>>'
          : '>>';
      items.push({ kind: 'op', offset: getLoc(sh)?.startOffset ?? 0, op, loc: getLoc(sh) });
    }
  }
  if (c.Instanceof) {
    c.Instanceof.forEach((tok, idx) => {
      items.push({
        kind: 'instanceof',
        offset: tok.startOffset,
        refType: c.referenceType?.[idx],
        pattern: c.pattern?.[idx],
      });
    });
  }

  items.sort((a, b) => a.offset - b.offset);

  // Build operand + binary operator sequence (folding instanceof right onto its left operand)
  const operands: JavaExpr[] = [];
  const operators: Array<{ op: string; loc?: SourceLocation }> = [];

  for (const item of items) {
    if (item.kind === 'unary') {
      operands.push(lowerUnaryExpression(item.node));
    } else if (item.kind === 'instanceof') {
      const left = operands.pop();
      if (!left) continue;
      let targetType: JavaTypeRef = { name: 'Object', dimensions: 0, isPrimitive: false };
      let patternVar: string | undefined;
      if (item.refType) {
        targetType = lowerReferenceType(item.refType);
      } else if (item.pattern?.children?.typePattern?.[0]) {
        const decl = lowerLocalVarDecl(item.pattern.children.typePattern[0].children.localVariableDeclaration[0]);
        targetType = decl.type;
        patternVar = decl.declarators[0]?.name;
      }
      operands.push({
        kind: 'instanceof',
        expr: left,
        targetType,
        patternVar,
        loc: left.loc,
      });
    } else {
      operators.push({ op: item.op, loc: item.loc });
    }
  }

  if (operands.length === 0) {
    return { kind: 'literal', literalType: 'null', value: null, raw: 'null', loc: getLoc(node) };
  }

  let opIdx = 0;
  let cursor = 0;
  function climb(minPrec: number): JavaExpr {
    let left = operands[cursor++];
    while (opIdx < operators.length) {
      const opInfo = operators[opIdx];
      const prec = BINARY_PRECEDENCE[opInfo.op] ?? 1;
      if (prec < minPrec) break;
      opIdx++;
      const right = climb(prec + 1);
      left = {
        kind: 'binary',
        operator: opInfo.op,
        left,
        right,
        loc: left.loc && right.loc
          ? {
              ...left.loc,
              endLine: right.loc.endLine,
              endColumn: right.loc.endColumn,
              endOffset: right.loc.endOffset,
            }
          : opInfo.loc,
      };
    }
    return left;
  }

  return climb(1);
}

function lowerUnaryExpression(node: UnaryExpressionCstNode): JavaExpr {
  let expr = lowerPrimary(node.children.primary[0]);
  if (node.children.UnarySuffixOperator) {
    for (const suf of node.children.UnarySuffixOperator) {
      expr = {
        kind: 'unary',
        operator: suf.image,
        prefix: false,
        operand: expr,
        loc: getLoc(node),
      };
    }
  }
  if (node.children.UnaryPrefixOperator) {
    const prefixes = [...node.children.UnaryPrefixOperator].reverse();
    for (const pre of prefixes) {
      expr = {
        kind: 'unary',
        operator: pre.image,
        prefix: true,
        operand: expr,
        loc: getLoc(node),
      };
    }
  }
  return expr;
}

function lowerFqnNames(fqn: FqnOrRefTypeCstNode): string[] {
  const names: string[] = [];
  const pushCommon = (common: any) => {
    if (common.children.Super) names.push('super');
    if (common.children.Identifier) {
      for (const id of common.children.Identifier) {
        names.push(id.image);
      }
    }
  };
  pushCommon(fqn.children.fqnOrRefTypePartFirst[0].children.fqnOrRefTypePartCommon[0]);
  if (fqn.children.fqnOrRefTypePartRest) {
    for (const rest of fqn.children.fqnOrRefTypePartRest) {
      pushCommon(rest.children.fqnOrRefTypePartCommon[0]);
    }
  }
  return names;
}

function namesToExpr(names: string[], loc?: SourceLocation): JavaExpr {
  let expr: JavaExpr =
    names[0] === 'super'
      ? { kind: 'super', loc }
      : names[0] === 'this'
        ? { kind: 'this', loc }
        : { kind: 'ident', name: names[0], loc };
  for (let i = 1; i < names.length; i++) {
    expr = {
      kind: 'member',
      object: expr,
      property: names[i],
      loc,
    };
  }
  return expr;
}

function lowerPrimary(node: PrimaryCstNode): JavaExpr {
  const prefix = node.children.primaryPrefix[0].children;
  const suffixes = node.children.primarySuffix ?? [];
  let current: JavaExpr;
  let suffixStartIdx = 0;

  if (prefix.literal?.[0]) {
    current = lowerLiteral(prefix.literal[0]);
  } else if (prefix.This?.[0]) {
    current = { kind: 'this', loc: getLoc(prefix.This[0]) };
  } else if (prefix.parenthesisExpression?.[0]) {
    current = lowerExpression(prefix.parenthesisExpression[0].children.expression[0]);
  } else if (prefix.castExpression?.[0]) {
    current = lowerCastExpression(prefix.castExpression[0]);
  } else if (prefix.newExpression?.[0]) {
    current = lowerNewExpression(prefix.newExpression[0]);
  } else if (prefix.switchStatement?.[0]) {
    const sw = lowerSwitchStatement(prefix.switchStatement[0]) as Extract<JavaStmt, { kind: 'switch' }>;
    current = {
      kind: 'switchExpr',
      selector: sw.selector,
      cases: sw.cases,
      loc: sw.loc,
    };
  } else if (prefix.fqnOrRefType?.[0]) {
    const fqn = prefix.fqnOrRefType[0];
    const names = lowerFqnNames(fqn);
    const fqnLoc = getLoc(fqn);
    const firstSuffix = suffixes[0];
    if (firstSuffix?.children.methodInvocationSuffix?.[0]) {
      const mis = firstSuffix.children.methodInvocationSuffix[0];
      const args = mis.children.argumentList?.[0]?.children.expression.map(lowerExpression) ?? [];
      const methodName = names[names.length - 1];
      const target = names.length > 1 ? namesToExpr(names.slice(0, -1), fqnLoc) : undefined;
      current = {
        kind: 'methodCall',
        target,
        methodName,
        args,
        loc: getLoc(node),
      };
      suffixStartIdx = 1;
    } else if (firstSuffix?.children.methodReferenceSuffix?.[0]) {
      const mrs = firstSuffix.children.methodReferenceSuffix[0];
      current = {
        kind: 'methodRef',
        target: namesToExpr(names, fqnLoc),
        targetIsType: /^[A-Z]/.test(names[names.length - 1]),
        methodName: mrs.children.New ? 'new' : (mrs.children.Identifier?.[0]?.image ?? ''),
        isConstructor: Boolean(mrs.children.New),
        loc: getLoc(node),
      };
      suffixStartIdx = 1;
    } else {
      current = namesToExpr(names, fqnLoc);
    }
  } else if (prefix.unannPrimitiveTypeWithOptionalDimsSuffix?.[0]) {
    const prim = lowerPrimitiveName(
      prefix.unannPrimitiveTypeWithOptionalDimsSuffix[0].children.unannPrimitiveType[0],
    );
    current = { kind: 'ident', name: prim, loc: getLoc(node) };
  } else if (prefix.Void?.[0]) {
    current = { kind: 'ident', name: 'void', loc: getLoc(prefix.Void[0]) };
  } else {
    current = { kind: 'literal', literalType: 'null', value: null, raw: 'null', loc: getLoc(node) };
  }

  for (let i = suffixStartIdx; i < suffixes.length; i++) {
    const suf = suffixes[i].children;
    if (suf.arrayAccessSuffix?.[0]) {
      const idxExpr = lowerExpression(suf.arrayAccessSuffix[0].children.expression[0]);
      current = {
        kind: 'arrayAccess',
        array: current,
        index: idxExpr,
        loc: getLoc(suffixes[i]),
      };
    } else if (suf.methodInvocationSuffix?.[0]) {
      const args = suf.methodInvocationSuffix[0].children.argumentList?.[0]?.children.expression.map(lowerExpression) ?? [];
      if (current.kind === 'member') {
        current = {
          kind: 'methodCall',
          target: current.object,
          methodName: current.property,
          args,
          loc: getLoc(suffixes[i]),
        };
      } else if (current.kind === 'ident') {
        current = {
          kind: 'methodCall',
          methodName: current.name,
          args,
          loc: getLoc(suffixes[i]),
        };
      }
    } else if (suf.Identifier?.[0]) {
      current = {
        kind: 'member',
        object: current,
        property: suf.Identifier[0].image,
        loc: getLoc(suffixes[i]),
      };
    } else if (suf.This?.[0]) {
      current = { kind: 'this', loc: getLoc(suf.This[0]) };
    } else if (suf.unqualifiedClassInstanceCreationExpression?.[0]) {
      const obj = lowerNewObject(suf.unqualifiedClassInstanceCreationExpression[0]);
      obj.enclosingExpr = current;
      current = obj;
    } else if (suf.classLiteralSuffix?.[0]) {
      current = {
        kind: 'member',
        object: current,
        property: 'class',
        loc: getLoc(suffixes[i]),
      };
    } else if (suf.methodReferenceSuffix?.[0]) {
      const mrs = suf.methodReferenceSuffix[0];
      current = {
        kind: 'methodRef',
        target: current,
        targetIsType: false,
        methodName: mrs.children.New ? 'new' : (mrs.children.Identifier?.[0]?.image ?? ''),
        isConstructor: Boolean(mrs.children.New),
        loc: getLoc(suffixes[i]),
      };
    }
  }

  return current;
}

function lowerLiteral(node: LiteralCstNode): JavaExpr {
  const c = node.children;
  const loc = getLoc(node);
  if (c.integerLiteral?.[0]) {
    const il = c.integerLiteral[0].children;
    const tok = il.DecimalLiteral?.[0] ?? il.HexLiteral?.[0] ?? il.BinaryLiteral?.[0] ?? il.OctalLiteral?.[0]!;
    const raw = tok.image;
    const isLong = /[lL]$/.test(raw);
    const cleaned = raw.replace(/_/g, '').replace(/[lL]$/, '');
    let num: number;
    if (il.HexLiteral) num = parseInt(cleaned, 16);
    else if (il.BinaryLiteral) num = parseInt(cleaned.slice(2), 2);
    else if (il.OctalLiteral) num = parseInt(cleaned, 8);
    else num = parseInt(cleaned, 10);
    return {
      kind: 'literal',
      literalType: isLong ? 'long' : 'int',
      value: num,
      raw,
      loc,
    };
  }
  if (c.floatingPointLiteral?.[0]) {
    const fp = c.floatingPointLiteral[0].children;
    const tok = fp.FloatLiteral?.[0] ?? fp.HexFloatLiteral?.[0]!;
    const raw = tok.image;
    const isFloat = /[fF]$/.test(raw);
    const cleaned = raw.replace(/_/g, '').replace(/[fFdD]$/, '');
    return {
      kind: 'literal',
      literalType: isFloat ? 'float' : 'double',
      value: parseFloat(cleaned),
      raw,
      loc,
    };
  }
  if (c.booleanLiteral?.[0]) {
    const val = Boolean(c.booleanLiteral[0].children.True);
    return {
      kind: 'literal',
      literalType: 'boolean',
      value: val,
      raw: val ? 'true' : 'false',
      loc,
    };
  }
  if (c.CharLiteral?.[0]) {
    const raw = c.CharLiteral[0].image;
    const val = unescapeJavaString(raw.slice(1, -1));
    return {
      kind: 'literal',
      literalType: 'char',
      value: val.charAt(0) || '\0',
      raw,
      loc,
    };
  }
  if (c.StringLiteral?.[0]) {
    const raw = c.StringLiteral[0].image;
    return {
      kind: 'literal',
      literalType: 'string',
      value: unescapeJavaString(raw.slice(1, -1)),
      raw,
      loc,
    };
  }
  if (c.TextBlock?.[0]) {
    const raw = c.TextBlock[0].image;
    return {
      kind: 'literal',
      literalType: 'string',
      value: parseTextBlock(raw),
      raw,
      loc,
    };
  }
  return {
    kind: 'literal',
    literalType: 'null',
    value: null,
    raw: 'null',
    loc,
  };
}

function lowerCastExpression(node: CastExpressionCstNode): JavaExpr {
  if (node.children.primitiveCastExpression?.[0]) {
    const pce = node.children.primitiveCastExpression[0];
    const targetType: JavaTypeRef = {
      name: lowerPrimitiveName(pce.children.primitiveType[0]),
      dimensions: 0,
      isPrimitive: true,
      loc: getLoc(pce.children.primitiveType[0]),
    };
    return {
      kind: 'cast',
      targetType,
      expr: lowerUnaryExpression(pce.children.unaryExpression[0]),
      loc: getLoc(node),
    };
  }
  const rce = node.children.referenceTypeCastExpression![0];
  const targetType = lowerReferenceType(rce.children.referenceType[0]);
  let expr: JavaExpr;
  if (rce.children.lambdaExpression?.[0]) {
    expr = lowerLambda(rce.children.lambdaExpression[0]);
  } else {
    const u = rce.children.unaryExpressionNotPlusMinus![0];
    let inner = lowerPrimary(u.children.primary[0]);
    if (u.children.UnarySuffixOperator) {
      for (const suf of u.children.UnarySuffixOperator) {
        inner = { kind: 'unary', operator: suf.image, prefix: false, operand: inner, loc: getLoc(u) };
      }
    }
    if (u.children.UnaryPrefixOperatorNotPlusMinus) {
      for (const pre of [...u.children.UnaryPrefixOperatorNotPlusMinus].reverse()) {
        inner = { kind: 'unary', operator: pre.image, prefix: true, operand: inner, loc: getLoc(u) };
      }
    }
    expr = inner;
  }
  return {
    kind: 'cast',
    targetType,
    expr,
    loc: getLoc(node),
  };
}

function lowerNewExpression(node: NewExpressionCstNode): JavaExpr {
  if (node.children.unqualifiedClassInstanceCreationExpression?.[0]) {
    return lowerNewObject(node.children.unqualifiedClassInstanceCreationExpression[0]);
  }
  return lowerNewArray(node.children.arrayCreationExpression![0]);
}

function lowerNewObject(node: UnqualifiedClassInstanceCreationExpressionCstNode): Extract<JavaExpr, { kind: 'newObject' }> {
  const typeNode = node.children.classOrInterfaceTypeToInstantiate[0];
  const className = typeNode.children.Identifier.map((t) => t.image).join('.');
  const tad = first(typeNode.children.typeArgumentsOrDiamond);
  const typeArgs =
    tad?.children.typeArguments?.[0]?.children.typeArgumentList?.[0]?.children.typeArgument.map((ta) =>
      ta.children.referenceType?.[0]
        ? lowerReferenceType(ta.children.referenceType[0])
        : { name: 'Object', dimensions: 0, isPrimitive: false },
    ) ?? [];
  const args = node.children.argumentList?.[0]?.children.expression.map(lowerExpression) ?? [];
  const anonymousBody = node.children.classBody?.[0]
    ? lowerClassBody(node.children.classBody[0], `$Anonymous_${className}`, 'class', className, [])
    : undefined;
  return {
    kind: 'newObject',
    className,
    typeArgs,
    args,
    anonymousBody,
    loc: getLoc(node),
  };
}

function lowerNewArray(node: ArrayCreationExpressionCstNode): JavaExpr {
  const elementType: JavaTypeRef = node.children.primitiveType?.[0]
    ? {
        name: lowerPrimitiveName(node.children.primitiveType[0]),
        dimensions: 0,
        isPrimitive: true,
      }
    : lowerClassOrInterfaceType(node.children.classOrInterfaceType![0]);

  if (node.children.arrayCreationExpressionWithoutInitializerSuffix?.[0]) {
    const suf = node.children.arrayCreationExpressionWithoutInitializerSuffix[0];
    const dimExprs = suf.children.dimExprs[0].children.dimExpr.map((de) => lowerExpression(de.children.expression[0]));
    const extraDims = countDims(suf.children.dims);
    return {
      kind: 'newArray',
      elementType,
      dimExprs,
      totalDims: dimExprs.length + extraDims,
      loc: getLoc(node),
    };
  }
  const suf = node.children.arrayCreationWithInitializerSuffix![0];
  const totalDims = countDims(suf.children.dims);
  return {
    kind: 'newArray',
    elementType,
    dimExprs: [],
    totalDims,
    initializer: lowerArrayInitializer(suf.children.arrayInitializer[0]),
    loc: getLoc(node),
  };
}

function lowerFieldDecl(node: FieldDeclarationCstNode): JavaFieldDecl[] {
  const isStatic = hasModifier(node.children.fieldModifier, 'Static');
  const isFinal = hasModifier(node.children.fieldModifier, 'Final');
  const visibility = extractVisibility(node.children.fieldModifier);
  const baseType = lowerUnannType(node.children.unannType[0]);
  return node.children.variableDeclaratorList[0].children.variableDeclarator.map((vd) => {
    const d = lowerVarDeclarator(vd);
    return {
      name: d.name,
      type: {
        ...baseType,
        dimensions: baseType.dimensions + d.extraDims,
        isPrimitive: baseType.isPrimitive && d.extraDims === 0,
      },
      isStatic,
      isFinal,
      visibility,
      initializer: d.initializer,
      loc: getLoc(vd) ?? getLoc(node),
    };
  });
}

function lowerMethodDecl(node: MethodDeclarationCstNode): JavaMethodDecl {
  const mods = node.children.methodModifier;
  const header = node.children.methodHeader[0].children;
  const res = header.result[0].children;
  const decl = header.methodDeclarator[0].children;
  const baseRet: JavaTypeRef = res.Void
    ? { name: 'void', dimensions: 0, isPrimitive: false, isVoid: true }
    : lowerUnannType(res.unannType![0]);
  const extraDims = countDims(decl.dims);
  const bodyNode = node.children.methodBody[0].children.block?.[0];

  return {
    name: decl.Identifier[0].image,
    returnType: {
      ...baseRet,
      dimensions: baseRet.dimensions + extraDims,
      isPrimitive: baseRet.isPrimitive && extraDims === 0,
    },
    parameters: lowerFormalParameters(first(decl.formalParameterList)),
    isStatic: hasModifier(mods, 'Static'),
    isAbstract: hasModifier(mods, 'Abstract'),
    isDefault: false,
    visibility: extractVisibility(mods),
    body: bodyNode ? lowerBlock(bodyNode) : undefined,
    loc: getLoc(node),
  };
}

function lowerConstructorDecl(node: ConstructorDeclarationCstNode): JavaConstructorDecl {
  const mods = node.children.constructorModifier;
  const decl = node.children.constructorDeclarator[0].children;
  const bodyNode = node.children.constructorBody[0];
  let explicitInvocation: JavaConstructorDecl['explicitInvocation'];
  const eci = first(bodyNode.children.explicitConstructorInvocation);
  if (eci) {
    explicitInvocation = lowerExplicitConstructorInvocation(eci);
  }
  const statements: JavaStmt[] = [];
  if (bodyNode.children.blockStatements?.[0]) {
    for (const bs of bodyNode.children.blockStatements[0].children.blockStatement) {
      statements.push(...lowerBlockStatement(bs));
    }
  }
  return {
    name: decl.simpleTypeName[0].children.typeIdentifier[0].children.Identifier[0].image,
    parameters: lowerFormalParameters(first(decl.formalParameterList)),
    visibility: extractVisibility(mods),
    explicitInvocation,
    body: {
      kind: 'block',
      statements,
      loc: getLoc(bodyNode),
    },
    loc: getLoc(node),
  };
}

function lowerExplicitConstructorInvocation(
  node: ExplicitConstructorInvocationCstNode,
): NonNullable<JavaConstructorDecl['explicitInvocation']> | undefined {
  const u = first(node.children.unqualifiedExplicitConstructorInvocation);
  if (u) {
    return {
      kind: u.children.This ? 'this' : 'super',
      args: u.children.argumentList?.[0]?.children.expression.map(lowerExpression) ?? [],
      loc: getLoc(u),
    };
  }
  const q = first(node.children.qualifiedExplicitConstructorInvocation);
  if (q) {
    return {
      kind: 'super',
      args: q.children.argumentList?.[0]?.children.expression.map(lowerExpression) ?? [],
      loc: getLoc(q),
    };
  }
  return undefined;
}

function lowerClassBody(
  bodyNode: ClassBodyCstNode,
  name: string,
  kind: JavaClassDecl['kind'],
  superClass: string | undefined,
  interfaces: string[],
  isStatic = false,
  isAbstract = false,
  loc?: SourceLocation,
): JavaClassDecl {
  const fields: JavaFieldDecl[] = [];
  const methods: JavaMethodDecl[] = [];
  const constructors: JavaConstructorDecl[] = [];
  const staticInitializers: JavaBlockStmt[] = [];
  const instanceInitializers: JavaBlockStmt[] = [];
  const nestedClasses: JavaClassDecl[] = [];

  for (const decl of bodyNode.children.classBodyDeclaration ?? []) {
    const c = decl.children;
    if (c.constructorDeclaration?.[0]) {
      constructors.push(lowerConstructorDecl(c.constructorDeclaration[0]));
    } else if (c.staticInitializer?.[0]) {
      staticInitializers.push(lowerBlock(c.staticInitializer[0].children.block[0]));
    } else if (c.instanceInitializer?.[0]) {
      instanceInitializers.push(lowerBlock(c.instanceInitializer[0].children.block[0]));
    } else if (c.classMemberDeclaration?.[0]) {
      const m = c.classMemberDeclaration[0].children;
      if (m.fieldDeclaration?.[0]) {
        fields.push(...lowerFieldDecl(m.fieldDeclaration[0]));
      } else if (m.methodDeclaration?.[0]) {
        methods.push(lowerMethodDecl(m.methodDeclaration[0]));
      } else if (m.classDeclaration?.[0]) {
        nestedClasses.push(lowerClassDeclaration(m.classDeclaration[0]));
      } else if (m.interfaceDeclaration?.[0]) {
        nestedClasses.push(lowerInterfaceDeclaration(m.interfaceDeclaration[0]));
      }
    }
  }

  return {
    kind,
    name,
    superClass,
    interfaces,
    isStatic,
    isAbstract,
    fields,
    methods,
    constructors,
    staticInitializers,
    instanceInitializers,
    enumConstants: [],
    nestedClasses,
    loc,
  };
}

function lowerNormalClassDeclaration(
  node: NormalClassDeclarationCstNode,
  isStatic: boolean,
  isAbstract: boolean,
  loc?: SourceLocation,
): JavaClassDecl {
  const name = node.children.typeIdentifier[0].children.Identifier[0].image;
  const superClass = node.children.classExtends?.[0]?.children.classType[0].children.Identifier.map((t) => t.image).join('.');
  const interfaces =
    node.children.classImplements?.[0]?.children.interfaceTypeList[0].children.interfaceType.map((it) =>
      it.children.classType[0].children.Identifier.map((t) => t.image).join('.'),
    ) ?? [];

  return lowerClassBody(
    node.children.classBody[0],
    name,
    'class',
    superClass,
    interfaces,
    isStatic,
    isAbstract,
    loc,
  );
}

function lowerEnumDeclaration(
  node: EnumDeclarationCstNode,
  isStatic: boolean,
  loc?: SourceLocation,
): JavaClassDecl {
  const name = node.children.typeIdentifier[0].children.Identifier[0].image;
  const body = node.children.enumBody[0];
  const enumConstants: JavaEnumConstant[] = [];
  if (body.children.enumConstantList?.[0]) {
    for (const ec of body.children.enumConstantList[0].children.enumConstant) {
      enumConstants.push({
        name: ec.children.Identifier[0].image,
        args: ec.children.argumentList?.[0]?.children.expression.map(lowerExpression) ?? [],
        loc: getLoc(ec),
      });
    }
  }
  const decl = lowerClassBody(
    {
      name: 'classBody',
      children: {
        LCurly: body.children.LCurly,
        classBodyDeclaration: body.children.enumBodyDeclarations?.[0]?.children.classBodyDeclaration,
        RCurly: body.children.RCurly,
      },
      location: body.location,
    },
    name,
    'enum',
    undefined,
    [],
    isStatic,
    false,
    loc,
  );
  decl.enumConstants = enumConstants;
  return decl;
}

function lowerRecordDeclaration(
  node: RecordDeclarationCstNode,
  isStatic: boolean,
  loc?: SourceLocation,
): JavaClassDecl {
  const name = node.children.typeIdentifier[0].children.Identifier[0].image;
  const components: JavaParameter[] = [];
  const compList = first(node.children.recordHeader[0].children.recordComponentList);
  if (compList) {
    for (const rc of compList.children.recordComponent) {
      const baseType = lowerUnannType(rc.children.unannType[0]);
      const compName =
        rc.children.Identifier?.[0]?.image ??
        rc.children.variableArityRecordComponent?.[0]?.children.Identifier[0].image ??
        '_';
      components.push({
        name: compName,
        type: baseType,
        isFinal: true,
        isVarArgs: Boolean(rc.children.variableArityRecordComponent),
        loc: getLoc(rc),
      });
    }
  }

  const bodyDecls =
    node.children.recordBody[0].children.recordBodyDeclaration
      ?.flatMap((r) => r.children.classBodyDeclaration ?? []) ?? [];
  const cls = lowerClassBody(
    {
      name: 'classBody',
      children: {
        LCurly: node.children.recordBody[0].children.LCurly,
        classBodyDeclaration: bodyDecls,
        RCurly: node.children.recordBody[0].children.RCurly,
      },
      location: node.children.recordBody[0].location,
    },
    name,
    'record',
    undefined,
    [],
    isStatic,
    false,
    loc,
  );

  // Prepend record component fields
  const componentFields: JavaFieldDecl[] = components.map((comp) => ({
    name: comp.name,
    type: comp.type,
    isStatic: false,
    isFinal: true,
    visibility: 'private',
    loc: comp.loc,
  }));
  cls.fields = [...componentFields, ...cls.fields];

  // Add canonical constructor if user didn't define one with same arity
  if (!cls.constructors.some((c) => c.parameters.length === components.length)) {
    const assignStmts: JavaStmt[] = components.map((comp) => ({
      kind: 'exprStmt',
      expr: {
        kind: 'assign',
        operator: '=',
        target: {
          kind: 'member',
          object: { kind: 'this', loc },
          property: comp.name,
          loc,
        },
        value: { kind: 'ident', name: comp.name, loc },
        loc,
      },
      loc,
    }));
    cls.constructors.push({
      name,
      parameters: components,
      visibility: 'public',
      body: { kind: 'block', statements: assignStmts, loc },
      loc,
    });
  }

  // Add accessor methods if not overridden
  for (const comp of components) {
    if (!cls.methods.some((m) => m.name === comp.name && m.parameters.length === 0)) {
      cls.methods.push({
        name: comp.name,
        returnType: comp.type,
        parameters: [],
        isStatic: false,
        isAbstract: false,
        isDefault: false,
        visibility: 'public',
        body: {
          kind: 'block',
          statements: [
            {
              kind: 'return',
              value: {
                kind: 'member',
                object: { kind: 'this', loc: comp.loc },
                property: comp.name,
                loc: comp.loc,
              },
              loc: comp.loc,
            },
          ],
          loc: comp.loc,
        },
        loc: comp.loc,
      });
    }
  }

  return cls;
}

function lowerClassDeclaration(node: ClassDeclarationCstNode): JavaClassDecl {
  const mods = node.children.classModifier;
  const isStatic = hasModifier(mods, 'Static');
  const isAbstract = hasModifier(mods, 'Abstract');
  const loc = getLoc(node);
  if (node.children.normalClassDeclaration?.[0]) {
    return lowerNormalClassDeclaration(node.children.normalClassDeclaration[0], isStatic, isAbstract, loc);
  }
  if (node.children.enumDeclaration?.[0]) {
    return lowerEnumDeclaration(node.children.enumDeclaration[0], isStatic, loc);
  }
  return lowerRecordDeclaration(node.children.recordDeclaration![0], isStatic, loc);
}

function lowerInterfaceDeclaration(node: InterfaceDeclarationCstNode): JavaClassDecl {
  const mods = node.children.interfaceModifier;
  const isStatic = hasModifier(mods, 'Static');
  const loc = getLoc(node);
  const normal = node.children.normalInterfaceDeclaration?.[0];
  if (!normal) {
    return {
      kind: 'interface',
      name: 'AnnotationInterface',
      interfaces: [],
      isStatic,
      isAbstract: true,
      fields: [],
      methods: [],
      constructors: [],
      staticInitializers: [],
      instanceInitializers: [],
      enumConstants: [],
      nestedClasses: [],
      loc,
    };
  }
  const name = normal.children.typeIdentifier[0].children.Identifier[0].image;
  const fields: JavaFieldDecl[] = [];
  const methods: JavaMethodDecl[] = [];
  const nestedClasses: JavaClassDecl[] = [];
  for (const member of normal.children.interfaceBody[0].children.interfaceMemberDeclaration ?? []) {
    const mc = member.children;
    if (mc.constantDeclaration?.[0]) {
      const cd = mc.constantDeclaration[0];
      const baseType = lowerUnannType(cd.children.unannType[0]);
      for (const vd of cd.children.variableDeclaratorList[0].children.variableDeclarator) {
        const d = lowerVarDeclarator(vd);
        fields.push({
          name: d.name,
          type: { ...baseType, dimensions: baseType.dimensions + d.extraDims, isPrimitive: baseType.isPrimitive && d.extraDims === 0 },
          isStatic: true,
          isFinal: true,
          visibility: 'public',
          initializer: d.initializer,
          loc: getLoc(vd),
        });
      }
    } else if (mc.interfaceMethodDeclaration?.[0]) {
      const im = mc.interfaceMethodDeclaration[0];
      const imMods = im.children.interfaceMethodModifier;
      const header = im.children.methodHeader[0].children;
      const res = header.result[0].children;
      const decl = header.methodDeclarator[0].children;
      const baseRet: JavaTypeRef = res.Void
        ? { name: 'void', dimensions: 0, isPrimitive: false, isVoid: true }
        : lowerUnannType(res.unannType![0]);
      const bodyNode = im.children.methodBody[0].children.block?.[0];
      methods.push({
        name: decl.Identifier[0].image,
        returnType: baseRet,
        parameters: lowerFormalParameters(first(decl.formalParameterList)),
        isStatic: hasModifier(imMods, 'Static'),
        isAbstract: !bodyNode,
        isDefault: hasModifier(imMods, 'Default'),
        visibility: 'public',
        body: bodyNode ? lowerBlock(bodyNode) : undefined,
        loc: getLoc(im),
      });
    } else if (mc.classDeclaration?.[0]) {
      nestedClasses.push(lowerClassDeclaration(mc.classDeclaration[0]));
    } else if (mc.interfaceDeclaration?.[0]) {
      nestedClasses.push(lowerInterfaceDeclaration(mc.interfaceDeclaration[0]));
    }
  }
  return {
    kind: 'interface',
    name,
    interfaces: [],
    isStatic,
    isAbstract: true,
    fields,
    methods,
    constructors: [],
    staticInitializers: [],
    instanceInitializers: [],
    enumConstants: [],
    nestedClasses,
    loc,
  };
}

function extractParseError(err: unknown): EngineErrorInfo {
  const msg = err instanceof Error ? err.message : String(err);
  const lineColMatch = msg.match(/line[:\s]+(\d+)[,\s]+column[:\s]+(\d+)/i);
  const line = lineColMatch ? parseInt(lineColMatch[1], 10) : 1;
  const column = lineColMatch ? parseInt(lineColMatch[2], 10) : 1;
  const cleanMsg = msg.replace(/^Sad sad panda,\s*/i, '').trim();
  return {
    type: 'SyntaxError',
    message: cleanMsg,
    line,
    column,
  };
}

export function parseJavaProgram(code: string): { program?: JavaProgram; error?: EngineErrorInfo } {
  try {
    const cst = parse(code);
    const cu = (cst as any).children?.ordinaryCompilationUnit?.[0];
    if (!cu) {
      return {
        program: {
          imports: [],
          classes: [],
        },
      };
    }

    const packageName = cu.children.packageDeclaration?.[0]?.children.Identifier?.map((t: IToken) => t.image).join('.');
    const imports: string[] = [];
    for (const imp of cu.children.importDeclaration ?? []) {
      const pot = imp.children.packageOrTypeName?.[0];
      if (pot) {
        const base = pot.children.Identifier.map((t: IToken) => t.image).join('.');
        imports.push(imp.children.Star ? `${base}.*` : base);
      }
    }

    const classes: JavaClassDecl[] = [];
    const topLevelFields: JavaFieldDecl[] = [];
    const topLevelMethods: JavaMethodDecl[] = [];

    for (const td of cu.children.typeDeclaration ?? []) {
      if (td.children.classDeclaration?.[0]) {
        classes.push(lowerClassDeclaration(td.children.classDeclaration[0]));
      } else if (td.children.interfaceDeclaration?.[0]) {
        classes.push(lowerInterfaceDeclaration(td.children.interfaceDeclaration[0]));
      } else if (td.children.fieldDeclaration?.[0]) {
        topLevelFields.push(...lowerFieldDecl(td.children.fieldDeclaration[0]));
      } else if (td.children.methodDeclaration?.[0]) {
        topLevelMethods.push(lowerMethodDecl(td.children.methodDeclaration[0]));
      }
    }

    // Java 21+ compact / unnamed main support
    if (topLevelMethods.length > 0 || topLevelFields.length > 0) {
      classes.unshift({
        kind: 'class',
        name: 'Main',
        interfaces: [],
        isStatic: false,
        isAbstract: false,
        fields: topLevelFields,
        methods: topLevelMethods,
        constructors: [],
        staticInitializers: [],
        instanceInitializers: [],
        enumConstants: [],
        nestedClasses: [],
      });
    }

    return {
      program: {
        packageName,
        imports,
        classes,
      },
    };
  } catch (err) {
    return { error: extractParseError(err) };
  }
}
