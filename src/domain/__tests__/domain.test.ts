import { produce } from 'immer';
import { checkCode, freeCode, nextFreeLike, suggestNextPositionCode } from '../codes';
import { buildDemo } from '../demo';
import {
  addFinding, findingRef, locAtCapture, locText, markOk, newDraft, slotInfo, suggestSeverity, updateFinding, validateDraft, draftFromFinding,
} from '../findings';
import { addPosition, createInspection, duplicateAisle, duplicateCell, removeLevel, removePosition, sortedLevels } from '../inspection';
import { computeStats, partsList } from '../stats';
import type { Inspection } from '../types';

describe('codes', () => {
  test('premier code libre', () => {
    expect(freeCode([], 'A', 2)).toBe('A01');
    expect(freeCode(['A01', 'A02'], 'A', 2)).toBe('A03');
    expect(freeCode(['C1'], 'C', 1, 1)).toBe('C2');
  });
  test('position suivante : prolonge la série saisie', () => {
    expect(suggestNextPositionCode(['T01', 'T02'], 'T', 2)).toBe('T03');
    expect(suggestNextPositionCode(['I043'], 'T', 2)).toBe('I044');
    expect(suggestNextPositionCode(['P038', 'P039'], 'T', 2)).toBe('P040');
    expect(suggestNextPositionCode([], 'P', 3)).toBe('P001');
    expect(suggestNextPositionCode(['Rack B'], 'T', 2)).toBe('T01');
  });
  test('code proche pour une copie', () => {
    expect(nextFreeLike('D401', ['D401', 'D402'])).toBe('D403');
    expect(nextFreeLike('Zone', ['Zone'])).toBe('Zone (copie)');
  });
  test('contrôle des codes', () => {
    expect(checkCode('  A01 ', [], null, "de l'allée")).toEqual({ ok: true, value: 'A01' });
    expect(checkCode('', [], null, "de l'allée").ok).toBe(false);
    expect(checkCode('A01', ['A01'], null, "de l'allée").ok).toBe(false);
    expect(checkCode('A01', ['A01'], 'A01', "de l'allée").ok).toBe(true);
    expect(checkCode('x'.repeat(21), [], null, '').ok).toBe(false);
  });
});

describe('création et structure', () => {
  test('dossier neuf : sol + niveaux, cellules et allées déclarées, grille PHIATEC complète', () => {
    const i = createInspection({ client: 'Client', aisleCounts: [2, 3], nbLevels: 4 });
    expect(i.levels).toHaveLength(5);
    expect(i.cells.map((c) => c.code)).toEqual(['C1', 'C2']);
    expect(i.cells[1].aisles.map((a) => a.code)).toEqual(['A01', 'A02', 'A03']);
    expect(i.checklist).toHaveLength(51);
    expect(i.checklist.every((p) => p.st === 'nv')).toBe(true);
  });

  test('duplication : même disposition, nouveaux identifiants, aucun constat', () => {
    const i = buildDemo();
    const a = duplicateAisle(i, i.cells[0].aisles[0].id)!;
    expect(a.code).toBe('A03');
    expect(a.positions.map((p) => p.code)).toEqual(['T01', 'T02', 'T03']);
    expect(a.positions[0].id).not.toBe(i.cells[0].aisles[0].positions[0].id);
    const c = duplicateCell(i, i.cells[0].id)!;
    expect(c.code).toBe('C2');
    expect(i.findings.some((f) => f.cellId === c.id)).toBe(false);
  });

  test('suppression de position : constats, statuts et photos libérées', () => {
    const i = buildDemo();
    const pos = i.cells[0].aisles[0].positions[0];
    const before = i.findings.length;
    i.findings[0].photoIds = ['ph_1'];
    const freed = removePosition(i, pos.id);
    expect(freed).toEqual(['ph_1']);
    expect(i.findings).toHaveLength(before - 1);
    expect(Object.keys(i.slots).some((k) => k.startsWith(pos.id))).toBe(false);
  });

  test('suppression de niveau : un constat sans autre niveau disparaît', () => {
    const i = buildDemo();
    const lv = sortedLevels(i)[1];
    const n = i.findings.filter((f) => f.levelIds.includes(lv.id)).length;
    removeLevel(i, lv.id);
    expect(i.findings.filter((f) => f.levelIds.includes(lv.id))).toHaveLength(0);
    expect(i.findings).toHaveLength(4 - n);
  });
});

describe('constats', () => {
  const setup = (): Inspection => {
    const i = createInspection({ aisleCounts: [1], nbLevels: 2 });
    const p = addPosition(i, i.cells[0].aisles[0].id)!;
    i.last = { ...i.last, cellId: i.cells[0].id, aisleId: i.cells[0].aisles[0].id, posId: p.id, levelIds: [sortedLevels(i)[1].id] };
    return i;
  };

  test('le brouillon est validé avant enregistrement', () => {
    const i = setup();
    const d = newDraft(i)!;
    expect(validateDraft(i, d)).toEqual(['Choisissez le composant concerné.', 'Choisissez la nature du défaut.']);
    expect(validateDraft(i, { ...d, component: 'Lisse', defect: 'Autre', qty: '0', measure: 'abc' })).toHaveLength(3);
  });

  test('numérotation, instantané des codes, annulation du « sans anomalie »', () => {
    const i = setup();
    const lv = i.last.levelIds[0];
    markOk(i, i.last.posId!, [lv]);
    expect(slotInfo(i, i.last.posId!, lv).st).toBe('ok');
    const f = addFinding(i, { ...newDraft(i)!, component: 'Lisse', defect: 'Déformé', severity: 'orange' });
    expect(findingRef(f)).toBe('N°001');
    expect(f.snap).toEqual({ cell: 'C1', aisle: 'A01', pos: 'T01', levels: ['L1'] });
    expect(slotInfo(i, f.posId, lv).st).toBe('ano');
    // Un emplacement avec anomalie ne peut pas être noté sans anomalie
    expect(markOk(i, f.posId, [lv])).toEqual({ done: 0, skipped: 1 });
  });

  test('renommage après relevé : la localisation d’origine reste lisible', () => {
    const i = setup();
    const f = addFinding(i, { ...newDraft(i)!, component: 'Lisse', defect: 'Déformé' });
    expect(locAtCapture(i, f)).toBe('');
    i.cells[0].aisles[0].positions[0].code = 'P038';
    expect(locText(i, f)).toBe('C1 / A01 / P038 / L1');
    expect(locAtCapture(i, f)).toBe('C1 / A01 / T01 / L1');
  });

  test('déplacement d’un constat : nouvel instantané', () => {
    const i = setup();
    const f = addFinding(i, { ...newDraft(i)!, component: 'Lisse', defect: 'Déformé' });
    const ground = sortedLevels(i)[0].id;
    const r = updateFinding(i, f.id, { ...draftFromFinding(f), levelIds: [ground] })!;
    expect(r.finding.snap?.levels).toEqual(['Sol']);
  });

  test('couleur proposée par la grille PHIATEC', () => {
    expect(suggestSeverity('Goupille de sécurité', 'Manquant')).toBe('rouge');
    expect(suggestSeverity('Plaque de charges', 'Manquant')).toBe('rouge');
    expect(suggestSeverity('Lisse', 'Manquant')).toBe('');
  });

  test('fonctionne dans un produce d’Immer (index recalculé sur un brouillon)', () => {
    const i0 = setup();
    const i1 = produce(i0, (d) => {
      addFinding(d, { ...newDraft(d)!, component: 'Lisse', defect: 'Déformé' });
      expect(markOk(d, d.last.posId!, d.last.levelIds)).toEqual({ done: 0, skipped: 1 });
    });
    expect(i1.findings).toHaveLength(1);
    expect(i0.findings).toHaveLength(0);
  });
});

describe('synthèse et pièces', () => {
  test('statistiques du dossier de démonstration', () => {
    const s = computeStats(buildDemo());
    expect(s.findings).toBe(4);
    expect(s.sev).toEqual({ vert: 1, orange: 1, rouge: 1, aq: 1 });
    expect(s.inc).toBe(1);
    expect(s.aislesDone).toBe(1);
    expect(s.slots).toBe(5 * 4);
  });

  test('pièces regroupées par repère, quantité corrigeable', () => {
    const i = buildDemo();
    const parts = partsList(i);
    expect(parts.map((p) => [p.component, p.action, p.proposed])).toEqual([
      ['G1 Goupille de sécurité', 'À ajouter', 2],
      ['LS1 Lisse', 'À remplacer', 1],
      ['Protection de montant', 'À ajouter', 1],
    ]);
    i.parts[parts[0].key] = { qty: 4, ok: true };
    expect(partsList(i)[0]).toMatchObject({ qty: 4, ok: true, proposed: 2 });
  });
});
