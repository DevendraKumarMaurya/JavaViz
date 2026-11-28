import type { SourceLocation } from './types';

export interface JavaTypeRef {
  name: string;
  dimensions: number;
  typeArgs?: JavaTypeRef[];
  isPrimitive: boolean;
  isVar?: boolean;
  isVoid?: boolean;
  loc?: SourceLocation;
}

export interface JavaParameter {
  name: string;
  type: JavaTypeRef;
  isFinal: boolean;
  isVarArgs: boolean;
  loc?: SourceLocation;
}

export interface JavaFieldDecl {
  name: string;
  type: JavaTypeRef;
  isStatic: boolean;
  isFinal: boolean;
  visibility: 'public' | 'protected' | 'private' | 'package';
  initializer?: JavaVarInitializer;
  loc?: SourceLocation;
}

export interface JavaMethodDecl {
  name: string;
  returnType: JavaTypeRef;
  parameters: JavaParameter[];
  isStatic: boolean;
  isAbstract: boolean;
  isDefault: boolean;
  visibility: 'public' | 'protected' | 'private' | 'package';
  body?: JavaBlockStmt;
  loc?: SourceLocation;
}

export interface JavaConstructorDecl {
  name: string;
  parameters: JavaParameter[];
  visibility: 'public' | 'protected' | 'private' | 'package';
  explicitInvocation?: {
    kind: 'this' | 'super';
    args: JavaExpr[];
    loc?: SourceLocation;
  };
  body: JavaBlockStmt;
  loc?: SourceLocation;
}

export interface JavaEnumConstant {
  name: string;
  args: JavaExpr[];
  loc?: SourceLocation;
}

export interface JavaClassDecl {
  kind: 'class' | 'interface' | 'enum' | 'record';
  name: string;
  superClass?: string;
  interfaces: string[];
  isStatic: boolean;
  isAbstract: boolean;
  fields: JavaFieldDecl[];
  methods: JavaMethodDecl[];
  constructors: JavaConstructorDecl[];
  staticInitializers: JavaBlockStmt[];
  instanceInitializers: JavaBlockStmt[];
  enumConstants: JavaEnumConstant[];
  nestedClasses: JavaClassDecl[];
  loc?: SourceLocation;
}

export interface JavaProgram {
  packageName?: string;
  imports: string[];
  classes: JavaClassDecl[];
}

export type JavaVarInitializer =
  | { kind: 'expr'; expr: JavaExpr; loc?: SourceLocation }
  | { kind: 'arrayInit'; elements: JavaVarInitializer[]; loc?: SourceLocation };

export interface JavaVarDeclarator {
  name: string;
  extraDims: number;
  initializer?: JavaVarInitializer;
  loc?: SourceLocation;
}

export type JavaStmt =
  | JavaBlockStmt
  | JavaVarDeclStmt
  | JavaExprStmt
  | JavaIfStmt
  | JavaWhileStmt
  | JavaDoWhileStmt
  | JavaForStmt
  | JavaEnhancedForStmt
  | JavaSwitchStmt
  | JavaReturnStmt
  | JavaBreakStmt
  | JavaContinueStmt
  | JavaThrowStmt
  | JavaTryStmt
  | JavaLabeledStmt
  | JavaAssertStmt
  | JavaEmptyStmt
  | JavaYieldStmt;

export interface JavaBlockStmt {
  kind: 'block';
  statements: JavaStmt[];
  loc?: SourceLocation;
}

export interface JavaVarDeclStmt {
  kind: 'varDecl';
  type: JavaTypeRef;
  isFinal: boolean;
  declarators: JavaVarDeclarator[];
  loc?: SourceLocation;
}

export interface JavaExprStmt {
  kind: 'exprStmt';
  expr: JavaExpr;
  loc?: SourceLocation;
}

export interface JavaIfStmt {
  kind: 'if';
  condition: JavaExpr;
  thenBranch: JavaStmt;
  elseBranch?: JavaStmt;
  loc?: SourceLocation;
}

export interface JavaWhileStmt {
  kind: 'while';
  condition: JavaExpr;
  body: JavaStmt;
  loc?: SourceLocation;
}

export interface JavaDoWhileStmt {
  kind: 'doWhile';
  body: JavaStmt;
  condition: JavaExpr;
  loc?: SourceLocation;
}

export interface JavaForStmt {
  kind: 'for';
  initVar?: JavaVarDeclStmt;
  initExprs?: JavaExpr[];
  condition?: JavaExpr;
  updates: JavaExpr[];
  body: JavaStmt;
  loc?: SourceLocation;
}

export interface JavaEnhancedForStmt {
  kind: 'enhancedFor';
  varName: string;
  varType: JavaTypeRef;
  iterable: JavaExpr;
  body: JavaStmt;
  loc?: SourceLocation;
}

export interface JavaSwitchCase {
  isDefault: boolean;
  labels: JavaExpr[];
  isArrow: boolean;
  statements: JavaStmt[];
  loc?: SourceLocation;
}

export interface JavaSwitchStmt {
  kind: 'switch';
  selector: JavaExpr;
  cases: JavaSwitchCase[];
  loc?: SourceLocation;
}

export interface JavaReturnStmt {
  kind: 'return';
  value?: JavaExpr;
  loc?: SourceLocation;
}

export interface JavaBreakStmt {
  kind: 'break';
  label?: string;
  loc?: SourceLocation;
}

export interface JavaContinueStmt {
  kind: 'continue';
  label?: string;
  loc?: SourceLocation;
}

export interface JavaThrowStmt {
  kind: 'throw';
  expr: JavaExpr;
  loc?: SourceLocation;
}

export interface JavaCatchClause {
  types: string[];
  varName: string;
  body: JavaBlockStmt;
  loc?: SourceLocation;
}

export interface JavaTryStmt {
  kind: 'try';
  resources: JavaVarDeclStmt[];
  tryBlock: JavaBlockStmt;
  catches: JavaCatchClause[];
  finallyBlock?: JavaBlockStmt;
  loc?: SourceLocation;
}

export interface JavaLabeledStmt {
  kind: 'labeled';
  label: string;
  statement: JavaStmt;
  loc?: SourceLocation;
}

export interface JavaAssertStmt {
  kind: 'assert';
  condition: JavaExpr;
  message?: JavaExpr;
  loc?: SourceLocation;
}

export interface JavaEmptyStmt {
  kind: 'empty';
  loc?: SourceLocation;
}

export interface JavaYieldStmt {
  kind: 'yield';
  value: JavaExpr;
  loc?: SourceLocation;
}

export type JavaExpr =
  | JavaLiteralExpr
  | JavaIdentExpr
  | JavaThisExpr
  | JavaSuperExpr
  | JavaMemberExpr
  | JavaArrayAccessExpr
  | JavaMethodCallExpr
  | JavaNewObjectExpr
  | JavaNewArrayExpr
  | JavaCastExpr
  | JavaUnaryExpr
  | JavaBinaryExpr
  | JavaAssignExpr
  | JavaTernaryExpr
  | JavaInstanceofExpr
  | JavaLambdaExpr
  | JavaMethodRefExpr
  | JavaSwitchExpr;

export interface JavaLiteralExpr {
  kind: 'literal';
  literalType: 'int' | 'long' | 'float' | 'double' | 'boolean' | 'char' | 'string' | 'null';
  value: number | boolean | string | null;
  raw: string;
  loc?: SourceLocation;
}

export interface JavaIdentExpr {
  kind: 'ident';
  name: string;
  loc?: SourceLocation;
}

export interface JavaThisExpr {
  kind: 'this';
  loc?: SourceLocation;
}

export interface JavaSuperExpr {
  kind: 'super';
  loc?: SourceLocation;
}

export interface JavaMemberExpr {
  kind: 'member';
  object: JavaExpr;
  property: string;
  loc?: SourceLocation;
}

export interface JavaArrayAccessExpr {
  kind: 'arrayAccess';
  array: JavaExpr;
  index: JavaExpr;
  loc?: SourceLocation;
}

export interface JavaMethodCallExpr {
  kind: 'methodCall';
  target?: JavaExpr;
  methodName: string;
  args: JavaExpr[];
  loc?: SourceLocation;
}

export interface JavaNewObjectExpr {
  kind: 'newObject';
  className: string;
  typeArgs: JavaTypeRef[];
  args: JavaExpr[];
  enclosingExpr?: JavaExpr;
  anonymousBody?: JavaClassDecl;
  loc?: SourceLocation;
}

export interface JavaNewArrayExpr {
  kind: 'newArray';
  elementType: JavaTypeRef;
  dimExprs: JavaExpr[];
  totalDims: number;
  initializer?: JavaVarInitializer;
  loc?: SourceLocation;
}

export interface JavaCastExpr {
  kind: 'cast';
  targetType: JavaTypeRef;
  expr: JavaExpr;
  loc?: SourceLocation;
}

export interface JavaUnaryExpr {
  kind: 'unary';
  operator: string;
  prefix: boolean;
  operand: JavaExpr;
  loc?: SourceLocation;
}

export interface JavaBinaryExpr {
  kind: 'binary';
  operator: string;
  left: JavaExpr;
  right: JavaExpr;
  loc?: SourceLocation;
}

export interface JavaAssignExpr {
  kind: 'assign';
  operator: string;
  target: JavaExpr;
  value: JavaExpr;
  loc?: SourceLocation;
}

export interface JavaTernaryExpr {
  kind: 'ternary';
  condition: JavaExpr;
  consequent: JavaExpr;
  alternate: JavaExpr;
  loc?: SourceLocation;
}

export interface JavaInstanceofExpr {
  kind: 'instanceof';
  expr: JavaExpr;
  targetType: JavaTypeRef;
  patternVar?: string;
  loc?: SourceLocation;
}

export interface JavaLambdaExpr {
  kind: 'lambda';
  params: string[];
  bodyExpr?: JavaExpr;
  bodyBlock?: JavaBlockStmt;
  loc?: SourceLocation;
}

export interface JavaMethodRefExpr {
  kind: 'methodRef';
  target: JavaExpr | JavaTypeRef;
  targetIsType: boolean;
  methodName: string;
  isConstructor: boolean;
  loc?: SourceLocation;
}

export interface JavaSwitchExpr {
  kind: 'switchExpr';
  selector: JavaExpr;
  cases: JavaSwitchCase[];
  loc?: SourceLocation;
}
