/** Constats, localisation et état des emplacements (position × niveau). */
import { MAX_FAVORITES, PART_ACTIONS, isSeverity } from './catalogues';
import { findAisle, findPos, levelLabel, materialOf, resolveSelection, slotExists, sortedLevels } from './inspection';
import type { Finding, Inspection, LocationCodes, SeverityId, SlotState } from './types';
import { newId, nowISO, pad } from './utils';

/* ------------------------------------------------------------ Localisation */

export const slotKey = (posId: string, levelId: string): string => `${posId}|${levelId}`;

interface Locatable {
  aisleId?: string | null;
  posId?: string | null;
  levelIds?: string[];
  marker?: string;
  sides?: string[];
}

/** Codes actuellement affichés pour un constat (ou une sélection) */
export function locCodes(insp: Inspection, f: Locatable): LocationCodes {
  const hit = f.posId ? findPos(insp, f.posId) : null;
  const viaAisle = !hit && f.aisleId ? findAisle(insp, f.aisleId) : null;
  const ids = f.levelIds ?? [];
  const levels = sortedLevels(insp).filter((l) => ids.includes(l.id)).map((l) => levelLabel(insp, l));
  return {
    cell: hit ? hit.cell.code : viaAisle ? viaAisle.cell.code : '?',
    aisle: hit ? hit.aisle.code : viaAisle ? viaAisle.aisle.code : '?',
    pos: hit ? hit.pos.code : '',
    levels,
  };
}

export function sidesText(sides: readonly string[] | undefined): string {
  const s = (sides ?? []).join(' ').toLowerCase();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

export function codesToParts(c: LocationCodes, f?: Locatable): string[] {
  const parts = [c.cell, c.aisle];
  if (c.pos) parts.push(c.pos);
  if (c.levels?.length) parts.push(c.levels.join('+'));
  if (f?.marker) parts.push(f.marker);
  if (f?.sides?.length) parts.push(sidesText(f.sides));
  return parts;
}

export const locText = (insp: Inspection, f: Locatable, sep = ' / '): string => codesToParts(locCodes(insp, f), f).join(sep);

/** Localisation d'origine si la nomenclature a changé depuis le relevé, sinon chaîne vide */
export function locAtCapture(insp: Inspection, f: Finding): string {
  if (!f.snap) return '';
  const now = codesToParts(locCodes(insp, f)).join(' / ');
  const then = codesToParts(f.snap).join(' / ');
  return now === then ? '' : then;
}

export const findingRef = (f: Pick<Finding, 'num'>): string => `N°${pad(f.num, 3)}`;
export const defectText = (f: Pick<Finding, 'defect' | 'defectText'>): string => (f.defect === 'Autre' ? f.defectText || 'Autre' : f.defect);
export const actionText = (f: Pick<Finding, 'action' | 'actionText'>): string => (f.action === 'Autre' ? f.actionText || 'Autre' : f.action || '');

/* -------------------------------------------------- État des emplacements */

/**
 * Index des constats par emplacement. Indispensable dès que le dossier compte plusieurs centaines de constats :
 * il est mémorisé par tableau de constats. Seuls les tableaux figés (état publié par Immer) sont mémorisés :
 * un brouillon en cours de modification est toujours relu.
 */
const indexCache = new WeakMap<Finding[], Map<string, Finding[]>>();
function findingsIndex(insp: Inspection): Map<string, Finding[]> {
  const frozen = Object.isFrozen(insp.findings);
  let map = frozen ? indexCache.get(insp.findings) : undefined;
  if (!map) {
    map = new Map();
    for (const f of insp.findings) {
      for (const l of f.levelIds) {
        const k = slotKey(f.posId, l);
        const list = map.get(k);
        if (list) list.push(f);
        else map.set(k, [f]);
      }
    }
    if (frozen) indexCache.set(insp.findings, map);
  }
  return map;
}

export const findingsAt = (insp: Inspection, posId: string, levelId: string): Finding[] => findingsIndex(insp).get(slotKey(posId, levelId)) ?? [];

export function slotInfo(insp: Inspection, posId: string, levelId: string) {
  const findings = findingsAt(insp, posId, levelId);
  const mark = insp.slots[slotKey(posId, levelId)] ?? null;
  const st: SlotState = findings.length ? 'ano' : mark ? mark.st : 'none';
  return { st, findings, mark };
}

const asList = (v: string | string[]): string[] => (Array.isArray(v) ? v : [v]);

/**
 * Note des emplacements « sans anomalie » : une ou plusieurs travées, un ou plusieurs niveaux.
 * Un emplacement qui porte déjà un constat n'est jamais noté sans anomalie.
 * Renvoie le nombre d'emplacements notés et ignorés.
 */
export function markOk(insp: Inspection, posIds: string | string[], levelIds: string[]): { done: number; skipped: number } {
  let done = 0;
  let skipped = 0;
  for (const posId of asList(posIds)) {
    for (const id of levelIds) {
      if (!slotExists(insp, posId, id)) continue; // travée plus basse que le niveau choisi
      if (findingsAt(insp, posId, id).length) skipped++;
      else {
        insp.slots[slotKey(posId, id)] = { st: 'ok', note: '', at: nowISO() };
        done++;
      }
    }
  }
  return { done, skipped };
}

export function markIncomplete(insp: Inspection, posIds: string | string[], levelIds: string[], note: string): void {
  for (const posId of asList(posIds)) {
    for (const id of levelIds) if (slotExists(insp, posId, id)) insp.slots[slotKey(posId, id)] = { st: 'inc', note: note.trim(), at: nowISO() };
  }
}

export function clearMarks(insp: Inspection, posIds: string | string[], levelIds: string[]): void {
  for (const posId of asList(posIds)) for (const id of levelIds) delete insp.slots[slotKey(posId, id)];
}

/* ------------------------------------------------------------- Constats */

/** Couleur proposée par la grille PHIATEC pour les cas sans ambiguïté ; l'inspecteur peut toujours la changer */
export function suggestSeverity(component: string, defect: string): SeverityId | '' {
  if (defect === 'Manquant' && (component === 'Goupille de sécurité' || component === 'Plaque de charges')) return 'rouge';
  return '';
}

/** Formulaire de saisie d'un constat, tel qu'édité à l'écran */
export interface FindingDraft {
  cellId: string;
  aisleId: string;
  posId: string | null;
  /** Nouveau constat sur plusieurs travées : un constat est créé pour chacune (posId compris) */
  posIds: string[];
  levelIds: string[];
  marker: string;
  sides: string[];
  component: string;
  defect: string;
  defectText: string;
  severity: SeverityId;
  action: string;
  actionText: string;
  desc: string;
  measure: string;
  unit: string;
  qty: string;
  partRef: string;
  materialId: string;
  notes: string;
  photoIds: string[];
  at: string;
  addToFavorites: boolean;
}

export function draftFromFinding(f: Finding): FindingDraft {
  return {
    cellId: f.cellId, aisleId: f.aisleId, posId: f.posId, posIds: [f.posId], levelIds: f.levelIds.slice(), marker: f.marker, sides: f.sides.slice(),
    component: f.component, defect: f.defect, defectText: f.defectText, severity: f.severity, action: f.action, actionText: f.actionText,
    desc: f.desc, measure: f.measure, unit: f.unit, qty: String(f.qty), partRef: f.partRef, materialId: f.materialId, notes: f.notes,
    photoIds: f.photoIds.slice(), at: f.at, addToFavorites: false,
  };
}

/** Brouillon d'un nouveau constat à l'emplacement sélectionné, éventuellement prérempli par un favori */
export function newDraft(insp: Inspection, favoriteIndex?: number): FindingDraft | null {
  const L = insp.last;
  const hit = findPos(insp, L.posId);
  if (!hit || !L.levelIds.length) return null;
  const sel = resolveSelection(insp);
  const fav = favoriteIndex != null ? insp.favorites[favoriteIndex] : undefined;
  const suggested = fav ? suggestSeverity(fav.component, fav.defect) : '';
  return {
    cellId: hit.cell.id, aisleId: hit.aisle.id, posId: hit.pos.id, posIds: sel.posIds.length ? sel.posIds : [hit.pos.id],
    levelIds: L.levelIds.slice(), marker: L.marker ?? '', sides: (L.sides ?? []).slice(),
    component: fav?.component ?? '', defect: fav?.defect ?? '', defectText: '', severity: suggested || 'aq', action: fav?.action ?? '', actionText: '',
    desc: '', measure: '', unit: 'mm', qty: '1', partRef: '', materialId: '', notes: '', photoIds: [], at: nowISO(), addToFavorites: false,
  };
}

/** Contrôle du formulaire : renvoie la liste des erreurs à afficher (vide = enregistrable) */
export function validateDraft(insp: Inspection, d: FindingDraft): string[] {
  const errs: string[] = [];
  if (!d.posId || !findPos(insp, d.posId) || d.posIds.some((id) => !findPos(insp, id))) errs.push('Choisissez une position.');
  if (!d.levelIds.length) errs.push('Choisissez au moins un niveau.');
  else if (d.posId) {
    const posIds = d.posIds.length ? d.posIds : [d.posId];
    const fits = posIds.filter((p) => d.levelIds.some((l) => slotExists(insp, p, l)));
    if (!fits.length) errs.push("Les niveaux choisis n'existent pas sur cette travée : elle est moins haute.");
    else if (posIds.length === 1 && d.levelIds.some((l) => !slotExists(insp, posIds[0], l))) {
      errs.push("Un des niveaux choisis n'existe pas sur cette travée : elle est moins haute.");
    }
  }
  if (!d.component) errs.push('Choisissez le composant concerné.');
  if (!d.defect) errs.push('Choisissez la nature du défaut.');
  if (d.defect === 'Autre' && !d.defectText.trim()) errs.push('Décrivez le défaut lorsque vous choisissez « Autre ».');
  if (d.action === 'Autre' && !d.actionText.trim()) errs.push("Précisez l'action lorsque vous choisissez « Autre ».");
  const qty = Number(d.qty);
  if (!Number.isInteger(qty) || qty < 1) errs.push('La quantité doit être un nombre entier supérieur ou égal à 1.');
  const meas = d.measure.trim().replace(',', '.');
  if (meas !== '' && Number.isNaN(Number(meas))) errs.push('La mesure doit être un nombre (exemple : 12 ou 3,5).');
  if (!isSeverity(d.severity)) errs.push('Choisissez une criticité.');
  return errs;
}

function dataFromDraft(insp: Inspection, d: FindingDraft) {
  const hit = findPos(insp, d.posId);
  if (!hit) throw new Error('Position introuvable');
  return {
    cellId: hit.cell.id, aisleId: hit.aisle.id, posId: hit.pos.id, levelIds: d.levelIds.slice(), marker: d.marker.trim(), sides: d.sides.slice(),
    component: d.component, defect: d.defect, defectText: d.defectText.trim(), severity: d.severity, action: d.action, actionText: d.actionText.trim(),
    desc: d.desc.trim(), measure: d.measure.trim().replace(',', '.'), unit: d.unit, qty: Number(d.qty), partRef: d.partRef.trim(),
    materialId: d.materialId && materialOf(insp, d.materialId) ? d.materialId : '', notes: d.notes.trim(), photoIds: d.photoIds.slice(),
    at: d.at || nowISO(), updatedAt: nowISO(),
  };
}

/** Un constat posé sur un niveau annule la mention « sans anomalie » de ce niveau */
function dropOkMarks(insp: Inspection, f: Finding): void {
  for (const lid of f.levelIds) {
    const k = slotKey(f.posId, lid);
    if (insp.slots[k]?.st === 'ok') delete insp.slots[k];
  }
}

function rememberFavorite(insp: Inspection, f: Finding): void {
  if (insp.favorites.some((x) => x.component === f.component && x.defect === f.defect)) return;
  insp.favorites.push({ component: f.component, defect: f.defect, action: f.action });
  if (insp.favorites.length > MAX_FAVORITES) insp.favorites.shift();
}

/** Ajoute un constat (le brouillon doit avoir été validé). */
export function addFinding(insp: Inspection, d: FindingDraft): Finding {
  const f: Finding = { id: newId('f'), num: ++insp.seq, ...dataFromDraft(insp, d) };
  f.snap = locCodes(insp, f);
  insp.findings.push(f);
  dropOkMarks(insp, f);
  if (d.addToFavorites) rememberFavorite(insp, f);
  // Le repère et le côté valent pour un constat : on repart à vide pour le suivant
  insp.last.marker = '';
  insp.last.sides = [];
  return f;
}

/**
 * Ajoute un constat sur chaque travée du brouillon (une seule le plus souvent).
 * Les constats partagent la description et les photos ; chacun garde son numéro et sa localisation.
 */
export function addFindings(insp: Inspection, d: FindingDraft): Finding[] {
  const posIds = d.posIds.length ? d.posIds : d.posId ? [d.posId] : [];
  const out: Finding[] = [];
  for (const posId of posIds) {
    // Une travée moins haute ne reçoit que les niveaux qu'elle possède ; sans aucun, elle est sautée
    const levelIds = d.levelIds.filter((l) => slotExists(insp, posId, l));
    if (!levelIds.length) continue;
    out.push(addFinding(insp, { ...d, posId, levelIds, addToFavorites: d.addToFavorites && !out.length }));
  }
  return out;
}

/**
 * Nouveau constat repris d'un constat existant : même description, criticité, action, quantité et matériel.
 * La mesure, les notes, le repère et le côté décrivent un endroit précis : ils repartent à vide, comme les photos.
 * `at` : emplacement de départ, celui de la sélection (répéter) ou celui du constat d'origine (copier).
 */
export function draftCopyOf(insp: Inspection, src: Finding, at: 'selection' | 'source'): FindingDraft {
  const here = at === 'selection' ? newDraft(insp) : null;
  const base = here ?? { ...draftFromFinding(src), posIds: [src.posId] };
  return {
    ...base,
    component: src.component, defect: src.defect, defectText: src.defectText, severity: src.severity, action: src.action, actionText: src.actionText,
    desc: src.desc, unit: src.unit, qty: String(src.qty), partRef: src.partRef, materialId: src.materialId,
    measure: '', notes: '', marker: '', sides: [], photoIds: [], at: nowISO(), addToFavorites: false,
  };
}

/** Dernier constat saisi (le plus grand numéro), base du bouton « Même défaut ici » */
export const lastFinding = (insp: Inspection): Finding | null =>
  insp.findings.reduce<Finding | null>((best, f) => (!best || f.num > best.num ? f : best), null);

/** Met à jour un constat existant. Renvoie les photos retirées du constat. */
export function updateFinding(insp: Inspection, id: string, d: FindingDraft): { finding: Finding; removedPhotos: string[] } | null {
  const f = insp.findings.find((x) => x.id === id);
  if (!f) return null;
  const data = dataFromDraft(insp, d);
  const removedPhotos = f.photoIds.filter((p) => !data.photoIds.includes(p));
  const moved = f.posId !== data.posId || f.levelIds.slice().sort().join() !== data.levelIds.slice().sort().join();
  Object.assign(f, data);
  if (moved) {
    f.snap = locCodes(insp, f);
    dropOkMarks(insp, f);
  }
  if (d.addToFavorites) rememberFavorite(insp, f);
  return { finding: f, removedPhotos };
}

/** Supprime un constat ; son numéro n'est pas réattribué. Renvoie ses photos. */
export function removeFinding(insp: Inspection, id: string): string[] {
  const f = insp.findings.find((x) => x.id === id);
  if (!f) return [];
  insp.findings = insp.findings.filter((x) => x.id !== id);
  return f.photoIds.slice();
}

export const isPartAction = (action: string): boolean => PART_ACTIONS.includes(action);
