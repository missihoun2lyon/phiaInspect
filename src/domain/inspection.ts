/**
 * Création et lecture d'un dossier d'inspection, opérations sur la structure du site.
 *
 * Les fonctions qui modifient (`add…`, `remove…`, `duplicate…`) travaillent sur un brouillon :
 * dans l'application, elles sont appelées à l'intérieur d'un `produce` d'Immer (voir src/state).
 */
import {
  CHECK_FAMILIES, DEFAULT_FAVORITES, DEFAULT_FOOTER, DEFAULT_GRID, DEFAULT_METHOD, DEFAULT_MISSION, DEFAULT_QUICK, DEFAULT_REFERENTIAL, COMPONENTS,
} from './catalogues';
import { freeCode, nextFreeLike, suggestNextPositionCode } from './codes';
import type { Aisle, Cell, ChecklistItem, Inspection, Level, Position, Selection } from './types';
import { newId, nowISO, todayStr } from './utils';

export const CURRENT_SCHEMA = 2;

export const emptySelection = (): Selection => ({ cellId: null, aisleId: null, posId: null, levelIds: [], marker: '', sides: [] });

export function defaultChecklist(): ChecklistItem[] {
  const out: ChecklistItem[] = [];
  CHECK_FAMILIES.forEach(([fam, points]) => points.forEach((label) => out.push({ id: newId('pt'), fam, label, st: 'nv', note: '' })));
  return out;
}

export function makeAisle(insp: Inspection, cell: Cell): Aisle {
  return {
    id: newId('al'),
    code: freeCode(cell.aisles.map((a) => a.code), insp.conv.aislePrefix, 2, cell.aisles.length + 1),
    posPrefix: '',
    done: false,
    positions: [],
  };
}

export function makeCell(insp: Inspection, nbAisles: number): Cell {
  const cell: Cell = { id: newId('ce'), code: freeCode(insp.cells.map((c) => c.code), insp.conv.cellPrefix, 1, insp.cells.length + 1), aisles: [] };
  for (let i = 0; i < nbAisles; i++) cell.aisles.push(makeAisle(insp, cell));
  return cell;
}

export interface NewInspectionInput {
  client?: string;
  siteName?: string;
  address?: string;
  date?: string;
  inspector?: string;
  ref?: string;
  mission?: string;
  /** Nombre de niveaux de lisses, hors sol */
  nbLevels?: number;
  /** Nombre d'allées pour chaque cellule : [2, 3] = deux cellules */
  aisleCounts?: number[];
}

export function createInspection(o: NewInspectionInput = {}): Inspection {
  const insp: Inspection = {
    id: newId('insp'),
    schema: CURRENT_SCHEMA,
    kind: 'static_racking',
    isDemo: false,
    meta: { recipient: '', recipientRole: '', reportRef: '', offerRef: '', escort: '', dateEnd: '', footer: DEFAULT_FOOTER },
    materials: [],
    ref: o.ref ?? '',
    mission: o.mission || DEFAULT_MISSION,
    client: { name: o.client ?? '' },
    site: { name: o.siteName ?? '', address: o.address ?? '' },
    date: o.date || todayStr(),
    inspector: o.inspector ?? '',
    conv: { cellPrefix: 'C', aislePrefix: 'A', posPrefix: 'T', posDigits: 2, levelPrefix: 'L', groundLabel: 'Sol' },
    cells: [],
    levels: [],
    slots: {},
    findings: [],
    seq: 0,
    checklist: defaultChecklist(),
    install: { manufacturer: '', model: '', config: '', components: '', notes: '' },
    report: {
      scope: '', limits: '', conditions: '', grid: DEFAULT_GRID, referential: DEFAULT_REFERENTIAL, method: DEFAULT_METHOD,
      conclusion: '', validated: false, validatedBy: '', validatedAt: '',
    },
    parts: {},
    quick: DEFAULT_QUICK.slice(),
    customComponents: [],
    favorites: DEFAULT_FAVORITES.map((f) => ({ ...f })),
    renames: [],
    last: emptySelection(),
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  insp.levels.push({ id: newId('lv'), n: 0, ground: true, label: '' });
  for (let n = 1; n <= (o.nbLevels ?? 5); n++) insp.levels.push({ id: newId('lv'), n, ground: false, label: '' });
  (o.aisleCounts?.length ? o.aisleCounts : [1]).forEach((nb) => insp.cells.push(makeCell(insp, nb)));
  return insp;
}

/* ------------------------------------------------------------------ Lecture */

export const levelLabel = (insp: Inspection, lv: Level): string => lv.label || (lv.ground ? insp.conv.groundLabel : insp.conv.levelPrefix + lv.n);
export const sortedLevels = (insp: Inspection): Level[] => insp.levels.slice().sort((a, b) => a.n - b.n);
export const allComponents = (insp: Inspection): string[] => COMPONENTS.concat(insp.customComponents ?? []);
export const allAisles = (insp: Inspection): { cell: Cell; aisle: Aisle }[] => insp.cells.flatMap((cell) => cell.aisles.map((aisle) => ({ cell, aisle })));

export function findAisle(insp: Inspection, aisleId: string | null | undefined): { cell: Cell; aisle: Aisle } | null {
  if (!aisleId) return null;
  for (const cell of insp.cells) {
    const aisle = cell.aisles.find((a) => a.id === aisleId);
    if (aisle) return { cell, aisle };
  }
  return null;
}

export function findPos(insp: Inspection, posId: string | null | undefined): { cell: Cell; aisle: Aisle; pos: Position } | null {
  if (!posId) return null;
  for (const cell of insp.cells) {
    for (const aisle of cell.aisles) {
      const pos = aisle.positions.find((p) => p.id === posId);
      if (pos) return { cell, aisle, pos };
    }
  }
  return null;
}

export const materialOf = (insp: Inspection, materialId: string) => (materialId ? insp.materials.find((m) => m.id === materialId) ?? null : null);

export function suggestNextPosition(insp: Inspection, aisle: Aisle): string {
  return suggestNextPositionCode(aisle.positions.map((p) => p.code), aisle.posPrefix || insp.conv.posPrefix, Number(insp.conv.posDigits) || 2);
}

/** Sélection courante, réparée si un élément a disparu (allée supprimée, niveau effacé…) */
export function resolveSelection(insp: Inspection) {
  const L = insp.last;
  const hit = findAisle(insp, L.aisleId);
  const cell = hit ? hit.cell : insp.cells.find((c) => c.id === L.cellId) ?? insp.cells[0] ?? null;
  const aisle = hit ? hit.aisle : cell?.aisles[0] ?? null;
  const pos = aisle ? aisle.positions.find((p) => p.id === L.posId) ?? aisle.positions[0] ?? null : null;
  const levelIds = (L.levelIds ?? []).filter((id) => insp.levels.some((l) => l.id === id));
  return { cell, aisle, pos, levelIds, marker: L.marker ?? '', sides: L.sides ?? [] };
}

/* ------------------------------------------------------------ Modification */

/** Retire les statuts orphelins (position ou niveau supprimé) */
export function cleanSlots(insp: Inspection): void {
  const posIds = new Set(allAisles(insp).flatMap((x) => x.aisle.positions.map((p) => p.id)));
  const lvIds = new Set(insp.levels.map((l) => l.id));
  Object.keys(insp.slots).forEach((k) => {
    const [p, l] = k.split('|');
    if (!posIds.has(p) || !lvIds.has(l)) delete insp.slots[k];
  });
}

export function addCell(insp: Inspection, nbAisles = 1): Cell {
  const cell = makeCell(insp, nbAisles);
  insp.cells.push(cell);
  return cell;
}

export function addAisle(insp: Inspection, cellId: string): Aisle | null {
  const cell = insp.cells.find((c) => c.id === cellId);
  if (!cell) return null;
  const aisle = makeAisle(insp, cell);
  cell.aisles.push(aisle);
  return aisle;
}

export function addPosition(insp: Inspection, aisleId: string, code?: string): Position | null {
  const hit = findAisle(insp, aisleId);
  if (!hit) return null;
  const pos: Position = { id: newId('po'), code: code ?? suggestNextPosition(insp, hit.aisle) };
  hit.aisle.positions.push(pos);
  return pos;
}

export function addLevel(insp: Inspection): Level {
  const n = Math.max(0, ...insp.levels.map((l) => l.n)) + 1;
  const lv: Level = { id: newId('lv'), n, ground: false, label: '' };
  insp.levels.push(lv);
  return lv;
}

/** Constats rattachés à une position, une allée ou une cellule (pour les confirmations) */
export const findingsOnPosition = (insp: Inspection, posId: string) => insp.findings.filter((f) => f.posId === posId);
export const findingsOnAisle = (insp: Inspection, aisleId: string) => insp.findings.filter((f) => f.aisleId === aisleId);
export const findingsOnCell = (insp: Inspection, cellId: string) => insp.findings.filter((f) => f.cellId === cellId);
export const findingsOnLevel = (insp: Inspection, levelId: string) => insp.findings.filter((f) => f.levelIds.includes(levelId));

/** Supprime une position avec ses constats et statuts. Renvoie les photos libérées. */
export function removePosition(insp: Inspection, posId: string): string[] {
  const hit = findPos(insp, posId);
  if (!hit) return [];
  const dropped = findingsOnPosition(insp, posId);
  insp.findings = insp.findings.filter((f) => f.posId !== posId);
  hit.aisle.positions = hit.aisle.positions.filter((p) => p.id !== posId);
  if (insp.last.posId === posId) {
    insp.last.posId = null;
    insp.last.levelIds = [];
  }
  cleanSlots(insp);
  return dropped.flatMap((f) => f.photoIds);
}

export function removeAisle(insp: Inspection, aisleId: string): string[] {
  const hit = findAisle(insp, aisleId);
  if (!hit) return [];
  const dropped = findingsOnAisle(insp, aisleId);
  insp.findings = insp.findings.filter((f) => f.aisleId !== aisleId);
  hit.cell.aisles = hit.cell.aisles.filter((a) => a.id !== aisleId);
  if (insp.last.aisleId === aisleId) Object.assign(insp.last, { aisleId: null, posId: null, levelIds: [] });
  cleanSlots(insp);
  return dropped.flatMap((f) => f.photoIds);
}

export function removeCell(insp: Inspection, cellId: string): string[] {
  const dropped = findingsOnCell(insp, cellId);
  insp.findings = insp.findings.filter((f) => f.cellId !== cellId);
  insp.cells = insp.cells.filter((c) => c.id !== cellId);
  if (insp.last.cellId === cellId) Object.assign(insp.last, { cellId: null, aisleId: null, posId: null, levelIds: [] });
  cleanSlots(insp);
  return dropped.flatMap((f) => f.photoIds);
}

/** Retire un niveau des constats ; un constat qui n'a plus aucun niveau est supprimé. */
export function removeLevel(insp: Inspection, levelId: string): string[] {
  const freed: string[] = [];
  insp.findings = insp.findings.filter((f) => {
    if (!f.levelIds.includes(levelId)) return true;
    f.levelIds = f.levelIds.filter((id) => id !== levelId);
    if (f.levelIds.length) return true;
    freed.push(...f.photoIds);
    return false;
  });
  insp.levels = insp.levels.filter((l) => l.id !== levelId);
  insp.last.levelIds = insp.last.levelIds.filter((id) => id !== levelId);
  cleanSlots(insp);
  return freed;
}

const cloneAisle = (src: Aisle, code: string): Aisle => ({
  id: newId('al'), code, posPrefix: src.posPrefix || '', done: false, positions: src.positions.map((p) => ({ id: newId('po'), code: p.code })),
});

/** Copie la disposition d'une allée (positions, préfixe), sans statuts ni constats */
export function duplicateAisle(insp: Inspection, aisleId: string): Aisle | null {
  const hit = findAisle(insp, aisleId);
  if (!hit) return null;
  const copy = cloneAisle(hit.aisle, nextFreeLike(hit.aisle.code, hit.cell.aisles.map((a) => a.code)));
  hit.cell.aisles.splice(hit.cell.aisles.indexOf(hit.aisle) + 1, 0, copy);
  return copy;
}

export function duplicateCell(insp: Inspection, cellId: string): Cell | null {
  const src = insp.cells.find((c) => c.id === cellId);
  if (!src) return null;
  const cell: Cell = { id: newId('ce'), code: nextFreeLike(src.code, insp.cells.map((c) => c.code)), aisles: src.aisles.map((a) => cloneAisle(a, a.code)) };
  insp.cells.splice(insp.cells.indexOf(src) + 1, 0, cell);
  return cell;
}

export function logRename(insp: Inspection, kind: string, from: string, to: string): void {
  if (from !== to) insp.renames.push({ at: nowISO(), kind, from, to });
}
