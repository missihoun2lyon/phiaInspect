/** Indicateurs d'avancement, synthèses et pièces à prévoir. Aucun avis n'est déduit de ces chiffres. */
import { PART_ACTIONS, SEVERITIES } from './catalogues';
import { findingRef, slotInfo } from './findings';
import { aisleLevelCount, allAisles, levelsForPos, materialOf, posLevelCount } from './inspection';
import type { Aisle, Cell, Finding, Inspection, Level, Position, SeverityId } from './types';

export interface IncompleteSlot {
  cell: Cell;
  aisle: Aisle;
  pos: Position;
  lv: Level;
  note: string;
}

export interface InspectionStats {
  aisles: number;
  aislesDone: number;
  positions: number;
  slots: number;
  visited: number;
  ok: number;
  ano: number;
  inc: number;
  findings: number;
  sev: Record<SeverityId, number>;
  incList: IncompleteSlot[];
  checkNotVerified: number;
}

export function computeStats(insp: Inspection): InspectionStats {
  const aisles = allAisles(insp);
  const st: InspectionStats = {
    aisles: aisles.length,
    aislesDone: aisles.filter((x) => x.aisle.done).length,
    positions: 0, slots: 0, visited: 0, ok: 0, ano: 0, inc: 0,
    findings: insp.findings.length,
    sev: { vert: 0, orange: 0, rouge: 0, aq: 0 },
    incList: [],
    checkNotVerified: insp.checklist.filter((p) => p.st === 'nv').length,
  };
  insp.findings.forEach((f) => { st.sev[f.severity] = (st.sev[f.severity] ?? 0) + 1; });
  aisles.forEach(({ cell, aisle }) => {
    aisle.positions.forEach((pos) => {
    st.positions++;
    levelsForPos(insp, cell, aisle, pos).forEach((lv) => {
      st.slots++;
      const info = slotInfo(insp, pos.id, lv.id);
      if (info.st !== 'none') st.visited++;
      if (info.st === 'ok') st.ok++;
      else if (info.st === 'ano') st.ano++;
      if (info.mark?.st === 'inc') {
        st.inc++;
        st.incList.push({ cell, aisle, pos, lv, note: info.mark.note || '' });
      }
    });
    });
  });
  return st;
}

/** Nombre de niveaux hors sol d'une cellule, en clair : « 6 » ou « 4 à 6 » quand les allées ou les travées diffèrent */
export function cellLevelsText(insp: Inspection, cell: Cell): string {
  const counts = cell.aisles.length
    ? cell.aisles.flatMap((a) => (a.positions.length ? a.positions.map((p) => posLevelCount(insp, cell, a, p)) : [aisleLevelCount(insp, cell, a)]))
    : [aisleLevelCount(insp, cell, null)];
  return rangeText(counts);
}

/** Niveaux d'une allée en clair : « 5 » ou « 3 à 5 » si des travées ont leur propre hauteur */
export function aisleLevelsText(insp: Inspection, cell: Cell, aisle: Aisle): string {
  const counts = aisle.positions.length ? aisle.positions.map((p) => posLevelCount(insp, cell, aisle, p)) : [aisleLevelCount(insp, cell, aisle)];
  return rangeText(counts);
}

function rangeText(counts: number[]): string {
  const lo = Math.min(...counts);
  const hi = Math.max(...counts);
  return lo === hi ? String(lo) : `${lo} à ${hi}`;
}

export interface SynthRow {
  label: string;
  sev?: SeverityId;
  list: Finding[];
}

export function synthesis(insp: Inspection): { byCell: SynthRow[]; byComp: SynthRow[]; bySev: SynthRow[] } {
  const byCell = insp.cells.map((c) => ({ label: `Cellule ${c.code}`, list: insp.findings.filter((f) => f.cellId === c.id) }));
  const compMap: Record<string, Finding[]> = {};
  insp.findings.forEach((f) => { (compMap[f.component] ??= []).push(f); });
  const byComp = Object.keys(compMap)
    .sort((a, b) => compMap[b].length - compMap[a].length)
    .map((k) => ({ label: k, list: compMap[k] }));
  const bySev = SEVERITIES.map((s) => ({ label: s.label, sev: s.id, list: insp.findings.filter((f) => f.severity === s.id) }));
  return { byCell, byComp, bySev };
}

export const countBySeverity = (list: Finding[], sev: SeverityId): number => list.filter((f) => f.severity === sev).length;

export interface PartLine {
  key: string;
  component: string;
  ref: string;
  action: string;
  /** Somme des quantités des constats concernés */
  proposed: number;
  refs: string[];
  /** Quantité retenue : correction de l'inspecteur, sinon quantité proposée */
  qty: number | '';
  charac: string;
  ok: boolean;
}

/**
 * Pièces à prévoir : regroupe les constats « à ajouter / à remplacer » par repère matériel
 * (ou par composant et référence). La quantité proposée reste à confirmer ligne par ligne.
 */
export function partsList(insp: Inspection): PartLine[] {
  const map = new Map<string, PartLine>();
  insp.findings
    .filter((f) => PART_ACTIONS.includes(f.action))
    .sort((a, b) => a.num - b.num)
    .forEach((f) => {
      const mat = materialOf(insp, f.materialId);
      const key = `${mat ? 'M:' + mat.id : f.component + '|' + (f.partRef || '').trim()}|${f.action}`;
      let line = map.get(key);
      if (!line) {
        line = {
          key,
          component: mat ? `${mat.code} ${mat.label}` : f.component,
          ref: mat ? [mat.section, mat.dims, mat.finish].filter(Boolean).join(', ') : (f.partRef || '').trim(),
          action: f.action, proposed: 0, refs: [], qty: 0, charac: '', ok: false,
        };
        map.set(key, line);
      }
      line.proposed += Number(f.qty) || 1;
      line.refs.push(findingRef(f));
    });
  return Array.from(map.values()).map((p) => {
    const o = insp.parts[p.key] ?? {};
    return { ...p, qty: o.qty != null && o.qty !== '' ? o.qty : p.proposed, charac: o.charac ?? '', ok: !!o.ok };
  });
}
