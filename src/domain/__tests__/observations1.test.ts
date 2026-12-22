/** Observations n°1 de l'inspecteur (06/12/2026) : niveaux par cellule ou allée, plusieurs travées, pied de page, schéma. */
import { produce } from 'immer';
import { assemble, toRows } from '../../data/rows';
import { buildReportHtml } from '../../report/reportHtml';
import { TERMINOLOGY } from '../catalogues';
import { addFindings, markOk, newDraft, slotInfo } from '../findings';
import {
  addPosition, aisleLevelCount, createInspection, findingsAboveLevel, levelsForAisle, resolveSelection, setAisleLevels, setCellLevels, usedPhotoIds,
} from '../inspection';
import { cellLevelsText, computeStats } from '../stats';
import type { Inspection } from '../types';

describe('niveaux différents selon la cellule ou l’allée', () => {
  test('création : chaque cellule a son nombre de niveaux, le dossier porte le plus haut', () => {
    const i = createInspection({ aisleCounts: [2, 1], levelCounts: [6, 4], nbLevels: 5 });
    expect(i.levels).toHaveLength(7); // sol + 6
    const [c1, c2] = i.cells;
    expect(levelsForAisle(i, c1, c1.aisles[0])).toHaveLength(7);
    expect(levelsForAisle(i, c2, c2.aisles[0]).map((l) => l.n)).toEqual([0, 1, 2, 3, 4]);
    expect(cellLevelsText(i, c2)).toBe('4');
  });

  test('une allée peut avoir son propre nombre ; le dossier gagne des niveaux si besoin', () => {
    const i = createInspection({ aisleCounts: [3], nbLevels: 4 });
    const c = i.cells[0];
    setAisleLevels(i, c.aisles[1].id, 7);
    expect(i.levels).toHaveLength(8);
    expect(aisleLevelCount(i, c, c.aisles[0])).toBe(4); // les autres allées ne bougent pas
    expect(aisleLevelCount(i, c, c.aisles[1])).toBe(7);
    expect(cellLevelsText(i, c)).toMatch(/à 7$/);
  });

  test('la cellule réglée à part n’affiche que ses niveaux, et les statistiques ne comptent que ceux-là', () => {
    const i = createInspection({ aisleCounts: [1, 1], nbLevels: 6 });
    setCellLevels(i, i.cells[1].id, 3);
    [0, 1].forEach((k) => addPosition(i, i.cells[k].aisles[0].id));
    expect(computeStats(i).slots).toBe(7 + 4);
  });

  test('on ne peut pas réduire sous un niveau qui porte un constat', () => {
    const i = createInspection({ aisleCounts: [1], nbLevels: 5 });
    const a = i.cells[0].aisles[0];
    const p = addPosition(i, a.id)!;
    const l5 = i.levels.find((l) => l.n === 5)!;
    i.last = { ...i.last, cellId: i.cells[0].id, aisleId: a.id, posId: p.id, levelIds: [l5.id] };
    addFindings(i, { ...newDraft(i)!, component: 'Lisse', defect: 'Déformé' });
    expect(findingsAboveLevel(i, { aisleId: a.id }, 4)).toHaveLength(1);
    expect(findingsAboveLevel(i, { aisleId: a.id }, 5)).toHaveLength(0);
  });

  test('aller-retour SQLite conservé', () => {
    const i = createInspection({ aisleCounts: [2], levelCounts: [3] , nbLevels: 3 });
    setAisleLevels(i, i.cells[0].aisles[1].id, 5);
    expect(assemble(toRows(i))).toEqual(i);
  });
});

describe('plusieurs travées à la fois', () => {
  const setup = () => {
    const i = createInspection({ aisleCounts: [1], nbLevels: 2 });
    const a = i.cells[0].aisles[0];
    const ps = [addPosition(i, a.id)!, addPosition(i, a.id)!, addPosition(i, a.id)!];
    const l1 = i.levels.find((l) => l.n === 1)!;
    i.last = { ...i.last, cellId: i.cells[0].id, aisleId: a.id, posId: ps[0].id, posIds: ps.map((p) => p.id), levelIds: [l1.id] };
    return { i, ps, l1 };
  };

  test('la sélection garde les travées de l’allée, la travée active en tête', () => {
    const { i, ps } = setup();
    expect(resolveSelection(i).posIds).toEqual(ps.map((p) => p.id));
    i.last.posIds.push('po_inconnue');
    expect(resolveSelection(i).posIds).toHaveLength(3);
  });

  test('« sans anomalie » sur trois travées', () => {
    const { i, ps, l1 } = setup();
    expect(markOk(i, resolveSelection(i).posIds, [l1.id])).toEqual({ done: 3, skipped: 0 });
    ps.forEach((p) => expect(slotInfo(i, p.id, l1.id).st).toBe('ok'));
  });

  test('un même défaut sur trois travées : trois constats numérotés, photos partagées et protégées', () => {
    const { i, ps } = setup();
    const created = addFindings(i, { ...newDraft(i)!, component: 'Goupille de sécurité', defect: 'Manquant', severity: 'rouge', photoIds: ['ph_1'] });
    expect(created.map((f) => f.num)).toEqual([1, 2, 3]);
    expect(created.map((f) => f.posId)).toEqual(ps.map((p) => p.id));
    expect(created.map((f) => f.snap?.pos)).toEqual(['T01', 'T02', 'T03']);
    // Supprimer un des trois constats ne doit pas libérer la photo, encore utilisée par les deux autres
    const after = produce(i, (d) => { d.findings.shift(); });
    expect(usedPhotoIds(after).has('ph_1')).toBe(true);
  });
});

describe('rapport', () => {
  const insp = (): Inspection => {
    const i = createInspection({ client: 'Client', aisleCounts: [1] });
    i.meta.reportRef = 'RP/TEST/1';
    return i;
  };

  test('pied de page répété avec référence, mention légale et numéro de page', () => {
    const html = buildReportHtml(insp(), { photos: {} });
    expect(html).toContain('@bottom-right{content:"Page " counter(page) " sur " counter(pages)');
    expect(html).toContain('Réf. RP/TEST/1');
    expect(html).toContain('@page:first');
  });

  test('logo et décor en haut et en bas de chaque page, page de garde comprise', () => {
    const html = buildReportHtml(insp(), { photos: {} });
    const first = html.slice(html.indexOf('@page:first'), html.indexOf('</style>'));
    expect(html.match(/@top-right\{[^}]*data:image/)).not.toBeNull();
    expect(first.match(/@top-left\{[^}]*data:image/)).not.toBeNull();
    expect(first).not.toContain('@bottom-center'); // mention légale conservée sur la page de garde
  });

  test('schéma de terminologie fixe : les 17 numéros de la légende y figurent', () => {
    const html = buildReportHtml(insp(), { photos: {} });
    const svg = html.slice(html.indexOf('<svg'), html.indexOf('</svg>'));
    const numbers = new Set(Array.from(svg.matchAll(/>(\d+)<\/text>/g), (m) => Number(m[1])));
    expect(Array.from(numbers).sort((a, b) => a - b)).toEqual(TERMINOLOGY.map((_, k) => k + 1));
  });
});
