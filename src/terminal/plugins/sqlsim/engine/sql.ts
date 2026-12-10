/**
 * sqlsim — the SQL subset parser/executor (SEMTEX-071).
 *
 * Just enough SQL for the ProxySQL course labs, executed directly against
 * a TableResolver (the layered db or a flat backend):
 *
 *   SELECT [DISTINCT] items FROM [schema.]table [WHERE …] [LIMIT n]
 *   SELECT @@version / SELECT VERSION()
 *   SELECT COUNT(*) FROM …
 *   INSERT INTO [schema.]table [(cols)] VALUES (…), (…)
 *   UPDATE [schema.]table SET col=value, … [WHERE …]
 *   DELETE FROM [schema.]table [WHERE …]
 *   SHOW TABLES [FROM|IN schema]
 *   SHOW DATABASES
 *   LOAD|SAVE [MYSQL|ADMIN] {SERVERS|USERS|QUERY RULES|PROXYSQL SERVERS|VARIABLES} TO/FROM RUNTIME/DISK (aliases RUN, MEM)
 *
 * WHERE supports =, !=, <>, <, >, <=, >=, LIKE, IS [NOT] NULL, AND, OR,
 * parentheses, numbers, quoted strings and NULL. Anything outside the
 * subset is a mysql-style syntax error WITH a hint naming the supported
 * shapes — unknown commands are never a dead end (SEMTEX-071).
 */

import type { SimRow, SimTable, SimValue, TableRef, TableResolver } from './tables.js';

export interface SqlResult {
  ok: boolean;
  kind: 'rows' | 'ok';
  columns: string[];
  rows: SimRow[];
  affected: number;
  /** mysql-style error line, e.g. `ERROR 1146 (42S02): Table 'main.x' doesn't exist`. */
  error: string | null;
  /** A follow-up hint line when error is set — how to say it in the supported subset. */
  hint: string | null;
}

export const okResult = (affected = 0): SqlResult => ({
  ok: true,
  kind: 'ok',
  columns: [],
  rows: [],
  affected,
  error: null,
  hint: null,
});

export const errorResult = (error: string, hint: string | null = null): SqlResult => ({
  ok: false,
  kind: 'ok',
  columns: [],
  rows: [],
  affected: 0,
  error,
  hint,
});

export const rowsResult = (columns: string[], rows: SimRow[]): SqlResult => ({
  ok: true,
  kind: 'rows',
  columns,
  rows,
  affected: 0,
  error: null,
  hint: null,
});

/* ------------------------------------------------------------------ *
 * expressions
 * ------------------------------------------------------------------ */

export type Expr =
  | { kind: 'column'; name: string }
  | { kind: 'star' }
  | { kind: 'countStar'; alias: string | null }
  | { kind: 'variable'; name: string }
  | { kind: 'func'; name: string; args: Expr[] }
  | { kind: 'literal'; value: SimValue }
  | { kind: 'binary'; op: '=' | '!=' | '<>' | '<' | '>' | '<=' | '>=' | 'LIKE' | 'AND' | 'OR'; left: Expr; right: Expr }
  | { kind: 'isNull'; expr: Expr; negated: boolean };

/* ------------------------------------------------------------------ *
 * tokenizer
 * ------------------------------------------------------------------ */

type Token =
  | { type: 'ident'; value: string }
  | { type: 'qident'; value: string }
  | { type: 'string'; value: string }
  | { type: 'number'; value: number }
  | { type: 'punct'; value: string };

const PUNCT = ['<=', '>=', '<>', '!=', '=', '<', '>', '(', ')', ',', ';', '*', '.', '+', '-'];

export function tokenize(sql: string): Token[] | string {
  const tokens: Token[] = [];
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "'" || ch === '"') {
      // MySQL string literal; '' and \' escape a quote inside '…'.
      let value = '';
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === '\\' && j + 1 < sql.length) {
          value += sql[j + 1];
          j += 2;
          continue;
        }
        if (sql[j] === ch) {
          if (sql[j + 1] === ch) {
            value += ch;
            j += 2;
            continue;
          }
          break;
        }
        value += sql[j];
        j++;
      }
      if (j >= sql.length) return 'unterminated string literal';
      tokens.push({ type: ch === '"' ? 'qident' : 'string', value });
      i = j + 1;
      continue;
    }
    if (ch === '`') {
      const end = sql.indexOf('`', i + 1);
      if (end === -1) return 'unterminated quoted identifier';
      tokens.push({ type: 'qident', value: sql.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '-' && /[0-9]/.test(sql[i + 1] ?? ''))) {
      const match = /^-?[0-9]+(\.[0-9]+)?/.exec(sql.slice(i));
      if (match === null) return `bad number at ${i}`;
      tokens.push({ type: 'number', value: Number(match[0]) });
      i += match[0].length;
      continue;
    }
    if (/[A-Za-z_@]/.test(ch)) {
      const match = /^[A-Za-z_@][A-Za-z0-9_@$.]*/.exec(sql.slice(i));
      if (match === null) return `bad identifier at ${i}`;
      tokens.push({ type: 'ident', value: match[0] });
      i += match[0].length;
      continue;
    }
    const punct = PUNCT.find((p) => sql.startsWith(p, i));
    if (punct === undefined) return `unexpected character "${ch}"`;
    tokens.push({ type: 'punct', value: punct });
    i += punct.length;
  }
  return tokens;
}

/* ------------------------------------------------------------------ *
 * parser
 * ------------------------------------------------------------------ */

export type SqlStatement =
  | { type: 'select'; items: Expr[]; from: TableRef | null; where: Expr | null; limit: number | null }
  | { type: 'insert'; ref: TableRef; columns: string[] | null; values: SimValue[][] }
  | { type: 'update'; ref: TableRef; sets: Array<{ column: string; value: Expr }>; where: Expr | null }
  | { type: 'delete'; ref: TableRef; where: Expr | null }
  | { type: 'showTables'; schema: string | null }
  | { type: 'showDatabases' }
  | { type: 'admin'; verb: 'load' | 'save'; group: string; target: 'runtime' | 'disk' };

export function parseStatement(input: string): SqlStatement | string {
  const tokens = tokenize(input);
  if (typeof tokens === 'string') return tokens;
  const p = new Parser(tokens);
  const stmt = p.statement();
  if (stmt === null) return 'empty statement';
  if (typeof stmt === 'string') return stmt;
  if (!p.atEnd()) return `unexpected "${p.peekValue()}" after statement`;
  return stmt;
}

class Parser {
  #tokens: Token[];
  #pos = 0;

  constructor(tokens: Token[]) {
    this.#tokens = tokens;
  }

  atEnd(): boolean {
    return this.#pos >= this.#tokens.length || this.peek()?.type === 'punct' && this.peekValue() === ';';
  }

  peek(): Token | null {
    return this.#tokens[this.#pos] ?? null;
  }

  peekValue(): string {
    const token = this.peek();
    return token === null ? 'end of input' : String((token as { value?: unknown }).value ?? '');
  }

  #eatKeyword(word: string): boolean {
    const token = this.peek();
    if (token !== null && token.type === 'ident' && token.value.toUpperCase() === word) {
      this.#pos++;
      return true;
    }
    return false;
  }

  #expectKeyword(word: string): boolean {
    return this.#eatKeyword(word);
  }

  #eatPunct(value: string): boolean {
    const token = this.peek();
    if (token !== null && token.type === 'punct' && token.value === value) {
      this.#pos++;
      return true;
    }
    return false;
  }

  #identifier(): string | null {
    const token = this.peek();
    if (token === null) return null;
    if (token.type === 'ident') {
      this.#pos++;
      return token.value;
    }
    if (token.type === 'qident') {
      this.#pos++;
      return token.value;
    }
    return null;
  }

  #tableRef(): TableRef | string {
    const first = this.#identifier();
    if (first === null) return 'expected a table name';
    // The tokenizer folds `main.mysql_servers` into one ident (dots are
    // ident characters); split the qualifier back off.
    const parts = first.split('.');
    if (parts.length === 2) return { schema: parts[0], name: parts[1] };
    if (parts.length > 2) return 'too many "." in the table name';
    return { schema: null, name: first };
  }

  statement(): SqlStatement | string {
    if (this.#eatKeyword('SELECT')) return this.#select();
    if (this.#eatKeyword('INSERT')) return this.#insert();
    if (this.#eatKeyword('UPDATE')) return this.#update();
    if (this.#eatKeyword('DELETE')) return this.#delete();
    if (this.#eatKeyword('SHOW')) return this.#show();
    if (this.#eatKeyword('LOAD') || this.#eatKeyword('SAVE')) return this.#admin();
    return `unsupported statement "${this.peekValue()}"`;
  }

  #select(): SqlStatement | string {
    const items: Expr[] = [];
    if (this.#eatKeyword('DISTINCT')) {
      // No-op in the subset (kept parseable); rows are already unique per table.
    }
    for (;;) {
      const item = this.#expr();
      if (typeof item === 'string') return item;
      if (this.#eatKeyword('AS')) {
        const alias = this.#identifier();
        if (alias !== null && item.kind !== 'star') (item as { alias?: string | null }).alias = alias;
      }
      items.push(item);
      if (!this.#eatPunct(',')) break;
    }
    let from: TableRef | null = null;
    let where: Expr | null = null;
    let limit: number | null = null;
    if (this.#eatKeyword('FROM')) {
      const ref = this.#tableRef();
      if (typeof ref === 'string') return ref;
      from = ref;
      if (this.#eatKeyword('WHERE')) {
        const parsed = this.#expr();
        if (typeof parsed === 'string') return parsed;
        where = parsed;
      }
      if (this.#eatKeyword('LIMIT')) {
        const token = this.peek();
        if (token === null || token.type !== 'number') return 'LIMIT wants a number';
        limit = token.value;
        this.#pos++;
      }
    }
    return { type: 'select', items, from, where, limit };
  }

  #insert(): SqlStatement | string {
    if (!this.#expectKeyword('INTO')) return 'INSERT wants INTO';
    const ref = this.#tableRef();
    if (typeof ref === 'string') return ref;
    let columns: string[] | null = null;
    if (this.#eatPunct('(')) {
      columns = [];
      for (;;) {
        const column = this.#identifier();
        if (column === null) return 'expected a column name in the INSERT column list';
        columns.push(column);
        if (this.#eatPunct(',')) continue;
        if (this.#eatPunct(')')) break;
        return 'expected "," or ")" in the INSERT column list';
      }
    }
    if (!this.#expectKeyword('VALUES')) return 'INSERT wants VALUES';
    const values: SimValue[][] = [];
    for (;;) {
      if (!this.#eatPunct('(')) return 'VALUES wants a (value, …) tuple';
      const tuple: SimValue[] = [];
      for (;;) {
        const expr = this.#expr();
        if (typeof expr === 'string') return expr;
        const literal = this.#constEval(expr);
        if (literal === undefined) return 'VALUES wants constants (numbers, quoted strings, NULL)';
        tuple.push(literal);
        if (this.#eatPunct(',')) continue;
        if (this.#eatPunct(')')) break;
        return 'expected "," or ")" in the VALUES tuple';
      }
      values.push(tuple);
      if (!this.#eatPunct(',')) break;
    }
    return { type: 'insert', ref, columns, values };
  }

  #update(): SqlStatement | string {
    const ref = this.#tableRef();
    if (typeof ref === 'string') return ref;
    if (!this.#expectKeyword('SET')) return 'UPDATE wants SET';
    const sets: Array<{ column: string; value: Expr }> = [];
    for (;;) {
      const column = this.#identifier();
      if (column === null) return 'expected a column name after SET';
      if (!this.#eatPunct('=')) return 'expected "=" in the SET list';
      const value = this.#expr();
      if (typeof value === 'string') return value;
      sets.push({ column, value });
      if (!this.#eatPunct(',')) break;
    }
    let where: Expr | null = null;
    if (this.#eatKeyword('WHERE')) {
      const parsed = this.#expr();
      if (typeof parsed === 'string') return parsed;
      where = parsed;
    }
    return { type: 'update', ref, sets, where };
  }

  #delete(): SqlStatement | string {
    if (!this.#expectKeyword('FROM')) return 'DELETE wants FROM';
    const ref = this.#tableRef();
    if (typeof ref === 'string') return ref;
    let where: Expr | null = null;
    if (this.#eatKeyword('WHERE')) {
      const parsed = this.#expr();
      if (typeof parsed === 'string') return parsed;
      where = parsed;
    }
    return { type: 'delete', ref, where };
  }

  #show(): SqlStatement | string {
    if (this.#eatKeyword('DATABASES')) return { type: 'showDatabases' };
    if (this.#eatKeyword('TABLES')) {
      let schema: string | null = null;
      if (this.#eatKeyword('FROM') || this.#eatKeyword('IN')) {
        schema = this.#identifier();
        if (schema === null) return 'SHOW TABLES FROM wants a schema name';
      }
      return { type: 'showTables', schema };
    }
    return 'SHOW supports TABLES [FROM schema] and DATABASES in this simulator';
  }

  #admin(): SqlStatement | string {
    const verb = String(this.#tokens[this.#pos - 1].value).toUpperCase() === 'LOAD' ? 'load' : 'save';
    // Optional family prefix word: LOAD MYSQL SERVERS … / LOAD ADMIN VARIABLES …
    let family: string | null = null;
    if (this.#eatKeyword('MYSQL')) family = 'MYSQL';
    else if (this.#eatKeyword('ADMIN')) family = 'ADMIN';
    const words: string[] = [];
    for (;;) {
      const word = this.#identifier();
      if (word === null) break;
      const upper = word.toUpperCase();
      words.push(upper);
      // TO/FROM begin the destination clause; the word after names the layer.
      if (upper === 'TO' || upper === 'FROM') {
        const dest = this.#identifier();
        if (dest !== null) words.push(dest.toUpperCase());
        break;
      }
    }
    const connectorIdx = words.findIndex((w) => w === 'TO' || w === 'FROM');
    const rawGroup = (connectorIdx === -1 ? words : words.slice(0, connectorIdx)).join(' ');
    let group = rawGroup;
    if (family === 'ADMIN') {
      // ADMIN owns the admin-* variable family; there is no ADMIN SERVERS.
      if (rawGroup !== 'VARIABLES') return `unknown LOAD/SAVE group "ADMIN ${rawGroup}" (ADMIN owns VARIABLES only)`;
      group = 'ADMIN VARIABLES';
    } else if (rawGroup === 'VARIABLES') {
      // Bare VARIABLES is the documented MYSQL family (LOAD MYSQL VARIABLES …).
      group = 'MYSQL VARIABLES';
    }
    let target: 'runtime' | 'disk' | null = null;
    let connector: 'TO' | 'FROM' | null = null;
    if (connectorIdx !== -1) {
      connector = words[connectorIdx] as 'TO' | 'FROM';
      const rest = words.slice(connectorIdx + 1).join(' ');
      // RUNTIME/RUN are one layer; ProxySQL abbreviates MEMORY as MEM, and the
      // FROM-side spellings (RUNTIME/RUN/MEMORY/MEM) all read the runtime layer.
      if (rest === 'RUNTIME' || rest === 'RUN') target = 'runtime';
      else if (rest === 'DISK') target = 'disk';
      else if (rest === 'MEMORY' || rest === 'MEM') target = connector === 'FROM' ? 'runtime' : null;
    }
    if (verb === 'load' && connector === 'FROM' && target === 'runtime') {
      return 'runtime -> memory is SAVE … FROM RUNTIME — LOAD reads FROM DISK or pushes TO RUNTIME';
    }
    if (verb === 'load' && target === null) {
      return 'LOAD wants TO RUNTIME or FROM DISK after the group';
    }
    if (verb === 'load' && connector === 'TO' && target === 'disk') {
      return 'LOAD reads TO RUNTIME or FROM DISK — SAVE … TO DISK writes to disk';
    }
    if (verb === 'save' && connector === 'TO' && target !== 'disk') {
      return 'SAVE writes TO DISK (SAVE … TO DISK)';
    }
    if (verb === 'save' && connector === 'FROM' && target !== 'runtime') {
      return 'SAVE reads FROM RUNTIME (SAVE … FROM RUNTIME) or writes TO DISK (SAVE … TO DISK)';
    }
    const known = ['SERVERS', 'USERS', 'QUERY RULES', 'PROXYSQL SERVERS', 'MYSQL VARIABLES', 'ADMIN VARIABLES'];
    if (!known.includes(group)) {
      return `unknown LOAD/SAVE group "${rawGroup}" (want ${known.join(' | ')})`;
    }
    if (target === null) return 'want TO RUNTIME or TO DISK after the group';
    return { type: 'admin', verb, group, target };
  }

  /* ---- expressions ---- */

  #expr(): Expr | string {
    return this.#or();
  }

  #or(): Expr | string {
    let left = this.#and();
    if (typeof left === 'string') return left;
    while (this.#eatKeyword('OR')) {
      const right = this.#and();
      if (typeof right === 'string') return right;
      left = { kind: 'binary', op: 'OR', left, right };
    }
    return left;
  }

  #and(): Expr | string {
    let left = this.#comparison();
    if (typeof left === 'string') return left;
    while (this.#eatKeyword('AND')) {
      const right = this.#comparison();
      if (typeof right === 'string') return right;
      left = { kind: 'binary', op: 'AND', left, right };
    }
    return left;
  }

  #comparison(): Expr | string {
    const left = this.#unary();
    if (typeof left === 'string') return left;
    const token = this.peek();
    if (token !== null && token.type === 'punct' && ['=', '!=', '<>', '<', '>', '<=', '>='].includes(token.value)) {
      this.#pos++;
      const right = this.#unary();
      if (typeof right === 'string') return right;
      return { kind: 'binary', op: token.value as '=', left, right };
    }
    if (this.#eatKeyword('LIKE')) {
      const right = this.#unary();
      if (typeof right === 'string') return right;
      return { kind: 'binary', op: 'LIKE', left, right };
    }
    if (this.#eatKeyword('IS')) {
      const negated = this.#eatKeyword('NOT');
      if (this.#eatKeyword('NULL')) return { kind: 'isNull', expr: left, negated };
      return 'IS wants NULL (or NOT NULL)';
    }
    return left;
  }

  #unary(): Expr | string {
    if (this.#eatPunct('(')) {
      const inner = this.#expr();
      if (typeof inner === 'string') return inner;
      if (!this.#eatPunct(')')) return 'expected ")"';
      return inner;
    }
    const token = this.peek();
    if (token === null) return 'unexpected end of input in expression';
    if (token.type === 'string') {
      this.#pos++;
      return { kind: 'literal', value: token.value };
    }
    if (token.type === 'number') {
      this.#pos++;
      return { kind: 'literal', value: token.value };
    }
    if (token.type === 'ident') {
      const upper = token.value.toUpperCase();
      if (upper === 'NULL') {
        this.#pos++;
        return { kind: 'literal', value: null };
      }
      if (upper === 'TRUE' || upper === 'FALSE') {
        this.#pos++;
        return { kind: 'literal', value: upper === 'TRUE' ? 1 : 0 };
      }
      if (token.value.startsWith('@@')) {
        this.#pos++;
        return { kind: 'variable', name: token.value.slice(2) };
      }
      this.#pos++;
      // function call?
      if (this.#eatPunct('(')) {
        const args: Expr[] = [];
        if (!this.#eatPunct(')')) {
          for (;;) {
            if (this.#eatPunct('*')) {
              args.push({ kind: 'star' });
            } else {
              const arg = this.#expr();
              if (typeof arg === 'string') return arg;
              args.push(arg);
            }
            if (this.#eatPunct(',')) continue;
            if (this.#eatPunct(')')) break;
            return 'expected "," or ")" in the argument list';
          }
        }
        // COUNT(*) normalizes to the dedicated `countStar` node so the
        // executor's aggregate path sees it (a generic `func` node made
        // SELECT COUNT(*) return NULL — Robot Reviews, SEMTEX-071).
        if (upper === 'COUNT' && args.length === 1 && args[0].kind === 'star') {
          return { kind: 'countStar', alias: null };
        }
        return { kind: 'func', name: upper, args };
      }
      // column reference — the tokenizer folds `t.col` into ONE ident (dots
      // are ident characters), so split the qualifier back off (as
      // #tableRef does) instead of looking the dotted name up literally.
      const dotted = token.value.split('.');
      if (dotted.length === 2) return { kind: 'column', name: dotted[1]! };
      if (dotted.length > 2) return 'too many "." in the column name';
      return { kind: 'column', name: token.value };
    }
    if (token.type === 'punct' && token.value === '*') {
      this.#pos++;
      return { kind: 'star' };
    }
    return `unexpected "${this.peekValue()}" in expression`;
  }

  /** Fold a parse-time constant expression (VALUES / SET literals). */
  #constEval(expr: Expr): SimValue | undefined {
    if (expr.kind === 'literal') return expr.value;
    return undefined;
  }
}

/* ------------------------------------------------------------------ *
 * evaluation + execution
 * ------------------------------------------------------------------ */

interface EvalEnv {
  row: SimRow | null;
  variables: Record<string, SimValue>;
}

export function evalExpr(expr: Expr, env: EvalEnv): SimValue {
  switch (expr.kind) {
    case 'literal':
      return expr.value;
    case 'column': {
      if (env.row === null) return null;
      const key = Object.keys(env.row).find((k) => k.toLowerCase() === expr.name.toLowerCase());
      return key === undefined ? null : env.row[key];
    }
    case 'variable':
      return env.variables[expr.name.toLowerCase()] ?? null;
    case 'func':
      return evalFunc(expr, env);
    case 'isNull': {
      const value = evalExpr(expr.expr, env);
      const isNull = value === null || value === undefined;
      return (expr.negated ? !isNull : isNull) ? 1 : 0;
    }
    case 'binary': {
      if (expr.op === 'AND') return truthy(evalExpr(expr.left, env)) && truthy(evalExpr(expr.right, env)) ? 1 : 0;
      if (expr.op === 'OR') return truthy(evalExpr(expr.left, env)) || truthy(evalExpr(expr.right, env)) ? 1 : 0;
      const left = evalExpr(expr.left, env);
      const right = evalExpr(expr.right, env);
      if (expr.op === 'LIKE') {
        return likeMatch(String(left ?? ''), String(right ?? '')) ? 1 : 0;
      }
      return compare(left, right, expr.op) ? 1 : 0;
    }
    case 'star':
      return null;
    case 'countStar':
      return null;
  }
}

function truthy(value: SimValue): boolean {
  return value !== null && value !== 0 && value !== '' && value !== undefined;
}

function compare(left: SimValue, right: SimValue, op: string): boolean {
  if (left === null || right === null) return false;
  const numeric = typeof left === 'number' && typeof right === 'number';
  const a: number | string = typeof left === 'number' ? left : String(left);
  const b: number | string = typeof right === 'number' ? right : String(right);
  switch (op) {
    case '=':
      return numeric ? a === b : String(a) === String(b);
    case '!=':
    case '<>':
      return numeric ? a !== b : String(a) !== String(b);
    case '<':
      return numeric ? (a as number) < (b as number) : String(a) < String(b);
    case '>':
      return numeric ? (a as number) > (b as number) : String(a) > String(b);
    case '<=':
      return numeric ? (a as number) <= (b as number) : String(a) <= String(b);
    case '>=':
      return numeric ? (a as number) >= (b as number) : String(a) >= String(b);
    default:
      return false;
  }
}

/** SQL LIKE with % and _ wildcards (case-sensitive; good enough for labs). */
export function likeMatch(value: string, pattern: string): boolean {
  const regex = new RegExp(
    '^' + [...pattern].map((ch) => (ch === '%' ? '.*' : ch === '_' ? '.' : ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('') + '$',
  );
  return regex.test(value);
}

function evalFunc(expr: Extract<Expr, { kind: 'func' }>, env: EvalEnv): SimValue {
  switch (expr.name) {
    case 'COUNT':
    case 'SUM':
    case 'MIN':
    case 'MAX':
      // Aggregates are computed by the executor over the matching-row set;
      // in a per-row context they have no value. (Robot Reviews: the parser
      // used to leave COUNT(*) as a generic func, so THIS branch was the
      // whole answer and SELECT COUNT(*) returned NULL.)
      return null;
    case 'VERSION':
      return env.variables['version'] ?? null;
    case 'DATABASE':
      return env.variables['database'] ?? null;
    case 'CONNECTION_ID':
      return env.variables['connection_id'] ?? null;
    case 'USER':
    case 'CURRENT_USER':
      return env.variables['user'] ?? null;
    default:
      return null;
  }
}

/** Evaluate a WHERE expression against one row (COUNT handled by the executor). */
export function rowMatches(where: Expr | null, row: SimRow, variables: Record<string, SimValue>): boolean {
  if (where === null) return true;
  return truthy(evalExpr(where, { row, variables }));
}

const SUPPORT_HINT =
  'hint: this simulator supports SELECT/INSERT/UPDATE/DELETE, SHOW TABLES [FROM schema], ' +
  'SELECT @@version, and LOAD/SAVE [MYSQL|ADMIN] {SERVERS|USERS|QUERY RULES|VARIABLES} TO/FROM RUNTIME/DISK (aliases RUN, MEM)';

/** Error helpers in the real client's voice. */
export const sqlError = {
  parse(input: string): SqlResult {
    return errorResult(`ERROR 1064 (42000): You have an error in your SQL syntax near "${input.slice(0, 60)}"`, SUPPORT_HINT);
  },
  unknownTable(ref: TableRef): SqlResult {
    const full = (ref.schema ? `${ref.schema}.` : '') + ref.name;
    return errorResult(`ERROR 1146 (42S02): Table '${full}' doesn't exist`, SUPPORT_HINT);
  },
  unknownColumn(name: string, table: string): SqlResult {
    return errorResult(`ERROR 1054 (42S22): Unknown column '${name}' in '${table}'`, SUPPORT_HINT);
  },
};
