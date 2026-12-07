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
import type { Aisle, Cell, ChecklistItem, Finding, Inspection, Level, Position, Selection } from './types';
import { newId, nowISO, todayStr } from './utils';

export const CURRENT_SCHEMA = 2;

export const emptySelection = (): Selection => ({ cellId: null, aisleId: null, posId: null, posIds: [], levelIds: [], marker: '', sides: [] });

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
    levels: null,
    positions: [],
  };
}

export function makeCell(insp: Inspection, nbAisles: number, levels: number | null = null): Cell {
  const cell: Cell = { id: newId('ce'), code: freeCode(insp.cells.map((c) => c.code), insp.conv.cellPrefix, 1, insp.cells.length + 1), levels, aisles: [] };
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
  /** Nombre de niveaux hors sol proposé par défaut */
  nbLevels?: number;
  /** Nombre d'allées pour chaque cellule : [2, 3] = deux cellules */
  aisleCounts?: number[];
  /** Nombre de niveaux hors sol de chaque cellule, quand il diffère d'une cellule à l'autre */
  levelCounts?: number[];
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
      conclusion: '', validated: false, validatedBy: '', validatedAt: '', termImageId: '',
    },
    parts: {},
    quick: DEFAULT_QUICK.slice(),
    customComponents: [],
    favorites: DEFAULT_FAVORITES.map((f) => ({ ...f })),
    renames: [],
    previous: null,
    last: emptySelection(),
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  const counts = o.aisleCounts?.length ? o.aisleCounts : [1];
  const byCell = counts.map((_nb, i) => o.levelCounts?.[i] ?? o.nbLevels ?? 5);
  // Le dossier porte autant de niveaux que la cellule la plus haute ; chaque cellule n'en affiche que les siens
  const top = Math.max(0, ...byCell);
  insp.levels.push({ id: newId('lv'), n: 0, ground: true, label: '' });
  for (let n = 1; n <= top; n++) insp.levels.push({ id: newId('lv'), n, ground: false, label: '' });
  counts.forEach((nb, i) => insp.cells.push(makeCell(insp, nb, byCell[i] === top ? null : byCell[i])));
  return insp;
}

/* ------------------------------------------------------------------ Lecture */

export const levelLabel = (insp: Inspection, lv: Level): string => lv.label || (lv.ground ? insp.conv.groundLabel : insp.conv.levelPrefix + lv.n);
export const sortedLevels = (insp: Inspection): Level[] => insp.levels.slice().sort((a, b) => a.n - b.n);
/** Rang du niveau le plus haut déclaré dans le dossier */
export const topLevel = (insp: Inspection): number => Math.max(0, ...insp.levels.map((l) => l.n));

/** Nombre de niveaux hors sol d'une allée : le sien, sinon celui de sa cellule, sinon tous ceux du dossier */
export const aisleLevelCount = (insp: Inspection, cell: Cell | null | undefined, aisle: Aisle | null | undefined): number =>
  aisle?.levels ?? cell?.levels ?? topLevel(insp);

/** Nombre de niveaux hors sol d'une travée : le sien, sinon celui de son allée (puis cellule, puis dossier) */
export const posLevelCount = (
  insp: Inspection, cell: Cell | null | undefined, aisle: Aisle | null | undefined, pos: Position | null | undefined,
): number => pos?.levels ?? aisleLevelCount(insp, cell, aisle);

/**
 * Niveaux affichés pour une allée (le sol, puis ses niveaux), du bas vers le haut.
 * Une travée plus haute que son allée ajoute ses niveaux à l'affichage.
 */
export function levelsForAisle(insp: Inspection, cell: Cell | null | undefined, aisle: Aisle | null | undefined): Level[] {
  const n = Math.max(aisleLevelCount(insp, cell, aisle), ...(aisle?.positions ?? []).map((p) => p.levels ?? 0));
  return sortedLevels(insp).filter((l) => l.ground || l.n <= n);
}

/** Niveaux d'une travée, du sol vers le haut */
export function levelsForPos(insp: Inspection, cell: Cell | null | undefined, aisle: Aisle | null | undefined, pos: Position | null | undefined): Level[] {
  const n = posLevelCount(insp, cell, aisle, pos);
  return sortedLevels(insp).filter((l) => l.ground || l.n <= n);
}

/** L'emplacement travée × niveau existe-t-il ? (faux au-dessus de la hauteur de la travée) */
export function slotExists(insp: Inspection, posId: string, levelId: string): boolean {
  const hit = findPos(insp, posId);
  const lv = insp.levels.find((l) => l.id === levelId);
  if (!hit || !lv) return false;
  return lv.ground || lv.n <= posLevelCount(insp, hit.cell, hit.aisle, hit.pos);
}

/**
 * Constats qui tomberaient sur un emplacement inexistant. On s'en sert pour refuser une réduction du nombre de niveaux :
 * on applique le changement sur une copie, puis on regarde si un constat se retrouve « dans le vide ».
 */
export function findingsOutsideSlots(insp: Inspection): Finding[] {
  return insp.findings.filter((f) => f.levelIds.some((id) => !slotExists(insp, f.posId, id)));
}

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
  const shown = levelsForAisle(insp, cell, aisle);
  const levelIds = (L.levelIds ?? []).filter((id) => shown.some((l) => l.id === id));
  // Plusieurs travées : seulement celles qui existent encore dans l'allée choisie, la travée active en tête
  const inAisle = new Set(aisle?.positions.map((p) => p.id) ?? []);
  const extra = (L.posIds ?? []).filter((id) => inAisle.has(id) && id !== pos?.id);
  const posIds = pos ? [pos.id, ...extra] : [];
  return { cell, aisle, pos, posIds, levels: shown, levelIds, marker: L.marker ?? '', sides: L.sides ?? [] };
}

/** Ajoute des niveaux au dossier jusqu'au rang n (les allées plus basses ne les afficheront pas) */
export function ensureLevelCount(insp: Inspection, n: number): void {
  while (topLevel(insp) < n) addLevel(insp);
}

/** Constats posés au-dessus du niveau n dans une cellule ou une allée (ils empêchent de réduire le nombre de niveaux) */
export function findingsAboveLevel(insp: Inspection, scope: { cellId?: string; aisleId?: string }, n: number) {
  const tooHigh = new Set(insp.levels.filter((l) => !l.ground && l.n > n).map((l) => l.id));
  return insp.findings.filter(
    (f) => (scope.aisleId ? f.aisleId === scope.aisleId : f.cellId === scope.cellId) && f.levelIds.some((id) => tooHigh.has(id)),
  );
}

/**
 * Monte le dossier jusqu'au niveau n sans changer les autres cellules : celles qui suivaient le dossier
 * gardent le nombre de niveaux qu'elles avaient jusque-là.
 */
function raiseTop(insp: Inspection, n: number): void {
  const old = topLevel(insp);
  if (n <= old) return;
  insp.cells.forEach((c) => { if (c.levels == null) c.levels = old; });
  ensureLevelCount(insp, n);
}

/** Fixe le nombre de niveaux hors sol d'une cellule (null = tous ceux du dossier). Les allées qui ont leur propre valeur la gardent. */
export function setCellLevels(insp: Inspection, cellId: string, n: number | null): void {
  const cell = insp.cells.find((c) => c.id === cellId);
  if (!cell) return;
  if (n != null) raiseTop(insp, n);
  cell.levels = n;
}

/** Fixe le nombre de niveaux hors sol de travées (null = celui de leur allée). */
export function setPosLevels(insp: Inspection, posIds: string[], n: number | null): void {
  if (n != null) raiseTop(insp, n);
  for (const id of posIds) {
    const hit = findPos(insp, id);
    if (hit) hit.pos.levels = n;
  }
}

/** Fixe le nombre de niveaux hors sol d'une allée (null = celui de sa cellule). Les autres allées ne changent pas. */
export function setAisleLevels(insp: Inspection, aisleId: string, n: number | null): void {
  const hit = findAisle(insp, aisleId);
  if (!hit) return;
  if (n != null) raiseTop(insp, n);
  hit.aisle.levels = n;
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
  const pos: Position = { id: newId('po'), code: code ?? suggestNextPosition(insp, hit.aisle), levels: null };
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
  insp.last.posIds = (insp.last.posIds ?? []).filter((id) => id !== posId);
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
  if (insp.last.aisleId === aisleId) Object.assign(insp.last, { aisleId: null, posId: null, posIds: [], levelIds: [] });
  cleanSlots(insp);
  return dropped.flatMap((f) => f.photoIds);
}

export function removeCell(insp: Inspection, cellId: string): string[] {
  const dropped = findingsOnCell(insp, cellId);
  insp.findings = insp.findings.filter((f) => f.cellId !== cellId);
  insp.cells = insp.cells.filter((c) => c.id !== cellId);
  if (insp.last.cellId === cellId) Object.assign(insp.last, { cellId: null, aisleId: null, posId: null, posIds: [], levelIds: [] });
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
  id: newId('al'), code, posPrefix: src.posPrefix || '', done: false, levels: src.levels, positions: src.positions.map((p) => ({ id: newId('po'), code: p.code, levels: p.levels })),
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
  const cell: Cell = { id: newId('ce'), code: nextFreeLike(src.code, insp.cells.map((c) => c.code)), levels: src.levels, aisles: src.aisles.map((a) => cloneAisle(a, a.code)) };
  insp.cells.splice(insp.cells.indexOf(src) + 1, 0, cell);
  return cell;
}

/** Photos utilisées par le dossier : celles des constats et le schéma de terminologie */
export function usedPhotoIds(insp: Inspection): Set<string> {
  const ids = new Set(insp.findings.flatMap((f) => f.photoIds));
  if (insp.report.termImageId) ids.add(insp.report.termImageId);
  return ids;
}

export function logRename(insp: Inspection, kind: string, from: string, to: string): void {
  if (from !== to) insp.renames.push({ at: nowISO(), kind, from, to });
}
