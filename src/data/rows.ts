/**
 * Passage entre le dossier en mémoire (objet imbriqué) et les lignes des tables SQLite.
 *
 * Fonctions pures, testées sans base de données : `toRows` puis `assemble` doit redonner le même dossier.
 * Une ligne par entité (cellule, allée, position, constat…) : c'est ce qui permettra plus tard la
 * synchronisation fine entre plusieurs inspecteurs travaillant sur le même dossier.
 */
import type { Inspection, Finding, CheckStatusId, SeverityId, SlotStatus } from '../domain/types';

export type SqlValue = string | number | null;
export type Row = Record<string, SqlValue>;

export interface TableSpec {
  name: string;
  columns: readonly string[];
}

export const TABLES = {
  inspections: {
    name: 'inspections',
    columns: ['id', 'kind', 'schema_version', 'is_demo', 'ref', 'mission', 'client_name', 'site_name', 'site_address', 'date', 'inspector',
      'conventions', 'meta', 'install', 'report', 'settings', 'selection', 'seq', 'created_at', 'updated_at'],
  },
  cells: { name: 'cells', columns: ['id', 'inspection_id', 'sort', 'code', 'levels'] },
  aisles: { name: 'aisles', columns: ['id', 'inspection_id', 'cell_id', 'sort', 'code', 'pos_prefix', 'done', 'levels'] },
  positions: { name: 'positions', columns: ['id', 'inspection_id', 'aisle_id', 'sort', 'code', 'levels'] },
  levels: { name: 'levels', columns: ['id', 'inspection_id', 'n', 'ground', 'label'] },
  slot_marks: { name: 'slot_marks', columns: ['id', 'inspection_id', 'position_id', 'level_id', 'status', 'note', 'marked_at'] },
  findings: {
    name: 'findings',
    columns: ['id', 'inspection_id', 'num', 'cell_id', 'aisle_id', 'position_id', 'level_ids', 'marker', 'sides', 'component', 'defect',
      'defect_text', 'severity', 'action', 'action_text', 'description', 'measure', 'unit', 'qty', 'part_ref', 'material_id', 'notes',
      'photo_ids', 'snap', 'observed_at', 'updated_at'],
  },
  checklist_items: { name: 'checklist_items', columns: ['id', 'inspection_id', 'sort', 'family', 'label', 'status', 'note'] },
  materials: { name: 'materials', columns: ['id', 'inspection_id', 'sort', 'code', 'label', 'section', 'dims', 'finish'] },
  part_overrides: { name: 'part_overrides', columns: ['id', 'inspection_id', 'part_key', 'qty', 'charac', 'ok'] },
} as const satisfies Record<string, TableSpec>;

export type TableName = keyof typeof TABLES;
export const CHILD_TABLES: TableName[] = ['cells', 'aisles', 'positions', 'levels', 'slot_marks', 'findings', 'checklist_items', 'materials', 'part_overrides'];

export type RowSet = Record<TableName, Row[]>;

const j = (v: unknown): string => JSON.stringify(v ?? null);
const b = (v: boolean): number => (v ? 1 : 0);
const partId = (inspId: string, key: string) => `${inspId}::${key}`;

/** Ligne d'un constat. Mémorisée par objet : Immer garde le même objet tant que le constat ne change pas. */
const findingRowCache = new WeakMap<Finding, Row>();
function findingRow(inspId: string, f: Finding): Row {
  const cached = Object.isFrozen(f) ? findingRowCache.get(f) : undefined;
  if (cached && cached.inspection_id === inspId) return cached;
  const row: Row = {
    id: f.id, inspection_id: inspId, num: f.num, cell_id: f.cellId, aisle_id: f.aisleId, position_id: f.posId, level_ids: j(f.levelIds),
    marker: f.marker, sides: j(f.sides), component: f.component, defect: f.defect, defect_text: f.defectText, severity: f.severity,
    action: f.action, action_text: f.actionText, description: f.desc, measure: f.measure, unit: f.unit, qty: f.qty, part_ref: f.partRef,
    material_id: f.materialId, notes: f.notes, photo_ids: j(f.photoIds), snap: f.snap ? j(f.snap) : null, observed_at: f.at, updated_at: f.updatedAt,
  };
  if (Object.isFrozen(f)) findingRowCache.set(f, row);
  return row;
}

export function inspectionRow(insp: Inspection): Row {
  return {
    id: insp.id, kind: insp.kind ?? 'static_racking', schema_version: insp.schema, is_demo: b(insp.isDemo), ref: insp.ref, mission: insp.mission,
    client_name: insp.client.name, site_name: insp.site.name, site_address: insp.site.address, date: insp.date, inspector: insp.inspector,
    conventions: j(insp.conv), meta: j(insp.meta), install: j(insp.install), report: j(insp.report),
    settings: j({ quick: insp.quick, customComponents: insp.customComponents, favorites: insp.favorites, renames: insp.renames, previous: insp.previous }),
    selection: j(insp.last), seq: insp.seq, created_at: insp.createdAt, updated_at: insp.updatedAt,
  };
}

export function toRows(insp: Inspection): RowSet {
  const id = insp.id;
  const out: RowSet = {
    inspections: [inspectionRow(insp)], cells: [], aisles: [], positions: [], levels: [], slot_marks: [], findings: [],
    checklist_items: [], materials: [], part_overrides: [],
  };
  insp.cells.forEach((c, ci) => {
    out.cells.push({ id: c.id, inspection_id: id, sort: ci, code: c.code, levels: c.levels ?? null });
    c.aisles.forEach((a, ai) => {
      out.aisles.push({ id: a.id, inspection_id: id, cell_id: c.id, sort: ai, code: a.code, pos_prefix: a.posPrefix, done: b(a.done), levels: a.levels ?? null });
      a.positions.forEach((p, pi) => out.positions.push({ id: p.id, inspection_id: id, aisle_id: a.id, sort: pi, code: p.code, levels: p.levels }));
    });
  });
  insp.levels.forEach((l) => out.levels.push({ id: l.id, inspection_id: id, n: l.n, ground: b(l.ground), label: l.label }));
  Object.entries(insp.slots).forEach(([key, m]) => {
    const [posId, levelId] = key.split('|');
    out.slot_marks.push({ id: key, inspection_id: id, position_id: posId, level_id: levelId, status: m.st, note: m.note, marked_at: m.at });
  });
  insp.findings.forEach((f) => out.findings.push(findingRow(id, f)));
  insp.checklist.forEach((p, i) => out.checklist_items.push({ id: p.id, inspection_id: id, sort: i, family: p.fam, label: p.label, status: p.st, note: p.note }));
  insp.materials.forEach((m, i) => out.materials.push({ id: m.id, inspection_id: id, sort: i, code: m.code, label: m.label, section: m.section, dims: m.dims, finish: m.finish }));
  Object.entries(insp.parts).forEach(([key, o]) => out.part_overrides.push({
    id: partId(id, key), inspection_id: id, part_key: key, qty: o.qty == null || o.qty === '' ? null : Number(o.qty), charac: o.charac ?? '', ok: b(!!o.ok),
  }));
  return out;
}

const str = (v: SqlValue): string => (v == null ? '' : String(v));
const num = (v: SqlValue): number => Number(v ?? 0);
const parse = <T>(v: SqlValue, fallback: T): T => {
  if (v == null || v === '') return fallback;
  try {
    return (JSON.parse(String(v)) as T) ?? fallback;
  } catch {
    return fallback;
  }
};
const bySort = (a: Row, b2: Row) => num(a.sort) - num(b2.sort);
const numOrNull = (v: SqlValue): number | null => (v == null || v === '' ? null : Number(v));

/** Reconstruit le dossier à partir des lignes lues en base */
export function assemble(rows: RowSet): Inspection {
  const r = rows.inspections[0];
  if (!r) throw new Error('Dossier introuvable');
  const settings = parse(r.settings, {
    quick: [] as string[], customComponents: [] as string[], favorites: [] as Inspection['favorites'], renames: [] as Inspection['renames'],
    previous: null as Inspection['previous'],
  });

  const positionsByAisle = new Map<string, Row[]>();
  rows.positions.forEach((p) => {
    const list = positionsByAisle.get(str(p.aisle_id));
    if (list) list.push(p);
    else positionsByAisle.set(str(p.aisle_id), [p]);
  });
  const aislesByCell = new Map<string, Row[]>();
  rows.aisles.forEach((a) => {
    const list = aislesByCell.get(str(a.cell_id));
    if (list) list.push(a);
    else aislesByCell.set(str(a.cell_id), [a]);
  });

  const insp: Inspection = {
    id: str(r.id),
    schema: num(r.schema_version),
    kind: 'static_racking',
    isDemo: num(r.is_demo) === 1,
    meta: parse(r.meta, {} as Inspection['meta']),
    materials: rows.materials.slice().sort(bySort).map((m) => ({
      id: str(m.id), code: str(m.code), label: str(m.label), section: str(m.section), dims: str(m.dims), finish: str(m.finish),
    })),
    ref: str(r.ref),
    mission: str(r.mission),
    client: { name: str(r.client_name) },
    site: { name: str(r.site_name), address: str(r.site_address) },
    date: str(r.date),
    inspector: str(r.inspector),
    conv: parse(r.conventions, {} as Inspection['conv']),
    cells: rows.cells.slice().sort(bySort).map((c) => ({
      id: str(c.id),
      code: str(c.code),
      levels: numOrNull(c.levels),
      aisles: (aislesByCell.get(str(c.id)) ?? []).sort(bySort).map((a) => ({
        id: str(a.id),
        code: str(a.code),
        posPrefix: str(a.pos_prefix),
        done: num(a.done) === 1,
        levels: numOrNull(a.levels),
        positions: (positionsByAisle.get(str(a.id)) ?? []).sort(bySort).map((p) => ({ id: str(p.id), code: str(p.code), levels: numOrNull(p.levels) })),
      })),
    })),
    levels: rows.levels.map((l) => ({ id: str(l.id), n: num(l.n), ground: num(l.ground) === 1, label: str(l.label) })).sort((a, b2) => a.n - b2.n),
    slots: Object.fromEntries(rows.slot_marks.map((s) => [str(s.id), { st: str(s.status) as SlotStatus, note: str(s.note), at: str(s.marked_at) }])),
    findings: rows.findings
      .map((f): Finding => {
        const snap = parse<Finding['snap'] | null>(f.snap, null);
        return {
          id: str(f.id), num: num(f.num), cellId: str(f.cell_id), aisleId: str(f.aisle_id), posId: str(f.position_id),
          levelIds: parse(f.level_ids, [] as string[]), marker: str(f.marker), sides: parse(f.sides, [] as string[]), component: str(f.component),
          defect: str(f.defect), defectText: str(f.defect_text), severity: str(f.severity) as SeverityId, action: str(f.action),
          actionText: str(f.action_text), desc: str(f.description), measure: str(f.measure), unit: str(f.unit), qty: num(f.qty),
          partRef: str(f.part_ref), materialId: str(f.material_id), notes: str(f.notes), photoIds: parse(f.photo_ids, [] as string[]),
          ...(snap ? { snap } : {}), at: str(f.observed_at), updatedAt: str(f.updated_at),
        };
      })
      .sort((a, b2) => a.num - b2.num),
    seq: num(r.seq),
    checklist: rows.checklist_items.slice().sort(bySort).map((p) => ({
      id: str(p.id), fam: str(p.family), label: str(p.label), st: str(p.status) as CheckStatusId, note: str(p.note),
    })),
    install: parse(r.install, {} as Inspection['install']),
    report: parse(r.report, {} as Inspection['report']),
    parts: Object.fromEntries(rows.part_overrides.map((p) => [str(p.part_key), {
      ...(p.qty == null ? {} : { qty: num(p.qty) }), charac: str(p.charac), ok: num(p.ok) === 1,
    }])),
    quick: settings.quick ?? [],
    customComponents: settings.customComponents ?? [],
    favorites: settings.favorites ?? [],
    renames: settings.renames ?? [],
    previous: settings.previous ?? null,
    last: { cellId: null, aisleId: null, posId: null, posIds: [], levelIds: [], marker: '', sides: [], ...parse(r.selection, {}) },
    createdAt: str(r.created_at),
    updatedAt: str(r.updated_at),
  };
  return insp;
}

/** Empreinte d'une ligne, pour savoir si elle a changé depuis le dernier enregistrement */
const sigCache = new WeakMap<Row, string>();
export function rowSignature(row: Row): string {
  let sig = sigCache.get(row);
  if (sig === undefined) {
    sig = JSON.stringify(row);
    sigCache.set(row, sig);
  }
  return sig;
}

export interface RowDiff {
  upserts: Partial<Record<TableName, Row[]>>;
  deletes: Partial<Record<TableName, string[]>>;
  /** Lignes absentes de l'enregistrement précédent (nouvelles, ou revenues par « Annuler ») */
  inserted: Partial<Record<TableName, string[]>>;
  /** Nouvelles empreintes, à retenir une fois l'écriture réussie */
  next: Record<TableName, Map<string, string>>;
  count: number;
}

export type Signatures = Record<TableName, Map<string, string>>;

export const emptySignatures = (): Signatures =>
  Object.fromEntries((Object.keys(TABLES) as TableName[]).map((t) => [t, new Map<string, string>()])) as Signatures;

/** Compare l'état courant aux empreintes du dernier enregistrement : seules les lignes modifiées seront écrites. */
export function diffRows(rows: RowSet, previous: Signatures): RowDiff {
  const diff: RowDiff = { upserts: {}, deletes: {}, inserted: {}, next: emptySignatures(), count: 0 };
  (Object.keys(TABLES) as TableName[]).forEach((t) => {
    const prev = previous[t];
    const next = diff.next[t];
    rows[t].forEach((row) => {
      // La date de mise à jour du dossier change à chaque enregistrement : on ne l'utilise pas pour comparer.
      const sig = t === 'inspections' ? rowSignature({ ...row, updated_at: null }) : rowSignature(row);
      const id = String(row.id);
      next.set(id, sig);
      if (prev.get(id) !== sig) {
        (diff.upserts[t] ??= []).push(row);
        if (!prev.has(id)) (diff.inserted[t] ??= []).push(id);
        diff.count++;
      }
    });
    prev.forEach((_sig, id) => {
      if (!next.has(id)) {
        (diff.deletes[t] ??= []).push(id);
        diff.count++;
      }
    });
  });
  return diff;
}
