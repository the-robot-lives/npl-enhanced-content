/**
 * sqlsim — the layered table model behind the SQL simulations (SEMTEX-071).
 *
 * A `LayeredDb` holds three named layers — memory (ProxySQL's `main`
 * schema), runtime (the `runtime_*` mirrors) and disk (the `disk.*`
 * tables) — each a name → SimTable map. LOAD/SAVE move tables between
 * layers by deep copy — table groups whole; the variable groups swap only
 * their name-prefix rows of `global_variables` (`mergeTableRows`) — so a
 * MEMORY write is invisible to RUNTIME
 * reads until an explicit LOAD ... TO RUNTIME, and SAVE ... TO DISK is
 * what survives `restart()` — the three-layer semantics the ProxySQL
 * course teaches (recorded evidence: THERRO-098, memory_not_runtime /
 * save_disk_persist).
 *
 * Pure data: no DOM, no timers — unit-testable in plain Node.
 */

export type SimValue = string | number | null;
export type SimRow = Record<string, SimValue>;

export interface SimTable {
  name: string;
  columns: string[];
  rows: SimRow[];
}

export type LayerName = 'memory' | 'runtime' | 'disk';

/** A (possibly schema-qualified) table reference from parsed SQL. */
export interface TableRef {
  schema: string | null;
  name: string;
}

/**
 * Where a table reference resolves: `disk.x` → the disk layer, names
 * with the `runtime_` prefix → the runtime layer, everything else → the
 * memory layer (`main`). The resolved table name drops the prefix, so
 * `runtime_mysql_servers` and `disk.mysql_servers` are both views of the
 * one `mysql_servers` table in different layers.
 */
export function resolveRef(ref: TableRef): { layer: LayerName; table: string } {
  if (ref.schema === 'disk' || ref.schema === 'runtime') {
    return { layer: ref.schema === 'disk' ? 'disk' : 'runtime', table: ref.name };
  }
  if (ref.name.startsWith('runtime_')) return { layer: 'runtime', table: ref.name.slice('runtime_'.length) };
  return { layer: 'memory', table: ref.name };
}

/** A consumer of table lookups — the layered db and the flat backends both implement it. */
export interface TableResolver {
  resolveTable(ref: TableRef): SimTable | null;
  listTables(schema?: string | null): string[];
}

export class LayeredDb implements TableResolver {
  readonly layers: Record<LayerName, Map<string, SimTable>> = {
    memory: new Map(),
    runtime: new Map(),
    disk: new Map(),
  };

  resolveTable(ref: TableRef): SimTable | null {
    const { layer, table } = resolveRef(ref);
    return this.layers[layer].get(table) ?? null;
  }

  listTables(schema?: string | null): string[] {
    const layer: LayerName =
      schema === 'disk' ? 'disk' : schema === 'runtime' ? 'runtime' : 'memory';
    // Runtime tables surface under their runtime_ spelling in `main`.
    return [...this.layers[layer].keys()]
      .map((name) => (layer === 'runtime' ? `runtime_${name}` : name))
      .sort();
  }

  /** Deep copy `table` from `from` into `to` (whole-table, LOAD/SAVE semantics). */
  copyTable(from: LayerName, table: string, to: LayerName): void {
    const source = this.layers[from].get(table);
    if (!source) return;
    this.layers[to].set(table, cloneTable(source));
  }

  /**
   * Prefix-scoped LOAD/SAVE (the variable groups): replace in `to` every
   * row matching `pick` with deep copies of `from`'s matching rows; rows
   * that don't match stay untouched. Returns how many rows swapped in.
   */
  mergeTableRows(from: LayerName, table: string, to: LayerName, pick: (row: SimRow) => boolean): number {
    const source = this.layers[from].get(table);
    const dest = this.layers[to].get(table);
    if (!source || !dest) return 0;
    const incoming = source.rows.filter(pick).map((row) => ({ ...row }));
    const kept = dest.rows.filter((row) => !pick(row));
    dest.rows.length = 0;
    dest.rows.push(...kept, ...incoming);
    return incoming.length;
  }

  putTable(layer: LayerName, table: SimTable): void {
    this.layers[layer].set(table.name, table);
  }

  getTable(layer: LayerName, table: string): SimTable | null {
    return this.layers[layer].get(table) ?? null;
  }
}

export function cloneTable(table: SimTable): SimTable {
  return {
    name: table.name,
    columns: [...table.columns],
    rows: table.rows.map((row) => ({ ...row })),
  };
}
