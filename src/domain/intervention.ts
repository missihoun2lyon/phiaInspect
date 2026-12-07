/**
 * Nouvelle intervention sur un site déjà inspecté : on reprend la structure du dossier précédent
 * (cellules, allées, travées, niveaux, hauteurs, conventions, repères matériel, textes du rapport)
 * et on remet à zéro tout ce qui est propre à une visite (constats, statuts, grille, conclusion, dates).
 *
 * Tous les identifiants sont neufs : les deux dossiers vivent côte à côte, en local comme en ligne.
 * Les anomalies de la visite précédente sont gardées dans `previous`, rattachées aux emplacements du
 * nouveau dossier, pour être revérifiées sur place.
 */
import { actionText, defectText, locText } from './findings';
import { emptySelection } from './inspection';
import type { Inspection, PreviousIntervention } from './types';
import { newId, nowISO, todayStr } from './utils';

export function newInterventionFrom(src: Inspection, date: string = todayStr()): Inspection {
  const ids = new Map<string, string>();
  const fresh = (old: string, prefix: string) => {
    const id = newId(prefix);
    ids.set(old, id);
    return id;
  };

  const levels = src.levels.map((l) => ({ ...l, id: fresh(l.id, 'lv') }));
  const cells = src.cells.map((c) => ({
    ...c,
    id: fresh(c.id, 'ce'),
    aisles: c.aisles.map((a) => ({
      ...a,
      id: fresh(a.id, 'al'),
      done: false,
      positions: a.positions.map((p) => ({ ...p, id: fresh(p.id, 'po') })),
    })),
  }));

  // Anomalies à revérifier, rattachées aux emplacements du nouveau dossier
  const previous: PreviousIntervention = {
    fromId: src.id,
    date: src.date,
    reportRef: src.meta.reportRef || src.ref,
    items: src.findings
      .slice()
      .sort((a, b) => a.num - b.num)
      .filter((f) => ids.has(f.posId))
      .map((f) => ({
        num: f.num,
        posId: ids.get(f.posId)!,
        levelIds: f.levelIds.map((l) => ids.get(l)).filter((l): l is string => !!l),
        loc: locText(src, f),
        component: f.component,
        defect: defectText(f),
        severity: f.severity,
        action: actionText(f),
      })),
  };

  const now = nowISO();
  return {
    ...src,
    id: newId('insp'),
    isDemo: src.isDemo,
    ref: '',
    date,
    meta: { ...src.meta, reportRef: '', dateEnd: '' },
    materials: src.materials.map((m) => ({ ...m, id: newId('mat') })),
    cells,
    levels,
    slots: {},
    findings: [],
    seq: 0,
    checklist: src.checklist.map((q) => ({ ...q, id: newId('ck'), st: 'nv', note: '' })),
    install: { ...src.install },
    report: { ...src.report, conclusion: '', validated: false, validatedBy: '', validatedAt: '', termImageId: '' },
    parts: {},
    quick: src.quick.slice(),
    customComponents: src.customComponents.slice(),
    favorites: src.favorites.map((f) => ({ ...f })),
    renames: [],
    previous,
    last: emptySelection(),
    createdAt: now,
    updatedAt: now,
  };
}
