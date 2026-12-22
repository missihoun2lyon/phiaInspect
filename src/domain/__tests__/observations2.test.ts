/** Suite des observations (07/12/2026) : hauteur par travée, « même défaut ici », copie d'un constat, annexe photo, pied de page iPhone. */
import { produce } from 'immer';
import { PDFDocument } from 'pdf-lib';
import { assemble, toRows } from '../../data/rows';
import { buildReportHtml, footerParts } from '../../report/reportHtml';
import { stampPages } from '../../report/stampPages';
import { addFindings, draftCopyOf, lastFinding, markOk, newDraft, validateDraft } from '../findings';
import {
  addPosition, createInspection, findingsOutsideSlots, levelsForAisle, levelsForPos, setAisleLevels, setPosLevels, slotExists,
} from '../inspection';
import { aisleLevelsText, computeStats } from '../stats';

const setup = () => {
  const i = createInspection({ aisleCounts: [1], nbLevels: 4 });
  const c = i.cells[0];
  const a = c.aisles[0];
  const ps = [addPosition(i, a.id)!, addPosition(i, a.id)!, addPosition(i, a.id)!];
  const lv = (n: number) => i.levels.find((l) => l.n === n)!;
  return { i, c, a, ps, lv };
};

describe('hauteur propre à une travée', () => {
  test('une travée plus basse perd ses emplacements du haut, dans la grille et dans les comptes', () => {
    const { i, c, a, ps, lv } = setup();
    expect(computeStats(i).slots).toBe(3 * 5);
    setPosLevels(i, [ps[1].id], 2);
    expect(slotExists(i, ps[1].id, lv(3).id)).toBe(false);
    expect(slotExists(i, ps[0].id, lv(3).id)).toBe(true);
    expect(levelsForPos(i, c, a, ps[1]).map((l) => l.n)).toEqual([0, 1, 2]);
    expect(computeStats(i).slots).toBe(5 + 3 + 5);
    expect(aisleLevelsText(i, c, a)).toBe('2 à 4');
  });

  test('une travée plus haute que son allée ajoute la ligne dans la grille', () => {
    const { i, c, a, ps } = setup();
    setPosLevels(i, [ps[2].id], 6);
    expect(levelsForAisle(i, c, a)).toHaveLength(7);
    expect(levelsForPos(i, c, a, ps[0])).toHaveLength(5); // les autres travées ne bougent pas
  });

  test('statut et constat sautent les niveaux absents', () => {
    const { i, a, ps, lv } = setup();
    setPosLevels(i, [ps[1].id], 2);
    expect(markOk(i, ps.map((p) => p.id), [lv(4).id])).toEqual({ done: 2, skipped: 0 });
    i.last = { ...i.last, aisleId: a.id, posId: ps[0].id, posIds: ps.map((p) => p.id), levelIds: [lv(4).id] };
    const d = { ...newDraft(i)!, component: 'Lisse', defect: 'Déformé' };
    expect(validateDraft(i, d)).toEqual([]);
    const made = addFindings(i, d);
    expect(made.map((f) => f.posId)).toEqual([ps[0].id, ps[2].id]);
  });

  test('on ne réduit pas une travée sous un constat ; le contrôle se fait sur une copie', () => {
    const { i, a, ps, lv } = setup();
    i.last = { ...i.last, aisleId: a.id, posId: ps[0].id, posIds: [], levelIds: [lv(4).id] };
    addFindings(i, { ...newDraft(i)!, component: 'Lisse', defect: 'Déformé' });
    expect(findingsOutsideSlots(produce(i, (d) => setPosLevels(d, [ps[0].id], 3)))).toHaveLength(1);
    expect(findingsOutsideSlots(produce(i, (d) => setAisleLevels(d, a.id, 3)))).toHaveLength(1);
    // Si la travée garde sa propre hauteur, baisser l'allée ne la touche pas
    // (immer a gelé i : on passe par produce pour le modifier, comme l'application)
    const j = produce(i, (d) => setPosLevels(d, [ps[0].id], 4));
    expect(findingsOutsideSlots(produce(j, (d) => setAisleLevels(d, a.id, 3)))).toHaveLength(0);
  });

  test('aller-retour SQLite', () => {
    const { i, ps } = setup();
    setPosLevels(i, [ps[0].id], 2);
    expect(assemble(toRows(i))).toEqual(i);
  });
});

describe('reprendre un constat', () => {
  const withFinding = () => {
    const s = setup();
    const { i, a, ps, lv } = s;
    i.last = { ...i.last, aisleId: a.id, posId: ps[0].id, posIds: [], levelIds: [lv(1).id], marker: '00A' };
    const [f] = addFindings(i, {
      ...newDraft(i)!, component: 'Goupille de sécurité', defect: 'Manquant', severity: 'rouge', action: 'À ajouter', qty: '2',
      measure: '12', notes: 'Côté quai', photoIds: ['ph_1'],
    });
    return { ...s, f };
  };

  test('« Même défaut ici » : description reprise, emplacement de la sélection, rien de propre à l’endroit', () => {
    const { i, ps, lv, f } = withFinding();
    expect(lastFinding(i)?.id).toBe(f.id);
    i.last = { ...i.last, posId: ps[2].id, levelIds: [lv(3).id] };
    const d = draftCopyOf(i, f, 'selection');
    expect([d.component, d.defect, d.severity, d.action, d.qty]).toEqual(['Goupille de sécurité', 'Manquant', 'rouge', 'À ajouter', '2']);
    expect([d.posId, d.levelIds]).toEqual([ps[2].id, [lv(3).id]]);
    expect([d.measure, d.notes, d.marker, d.photoIds]).toEqual(['', '', '', []]);
  });

  test('« Copier vers… » part de l’emplacement d’origine', () => {
    const { i, ps, lv, f } = withFinding();
    i.last = { ...i.last, posId: ps[2].id, levelIds: [lv(3).id] };
    const d = draftCopyOf(i, f, 'source');
    expect([d.posId, d.posIds, d.levelIds]).toEqual([ps[0].id, [ps[0].id], [lv(1).id]]);
  });
});

describe('rapport', () => {
  test('une photo partagée par trois constats n’est imprimée qu’une fois, sous un seul numéro', () => {
    const { i, a, ps, lv } = setup();
    i.last = { ...i.last, aisleId: a.id, posId: ps[0].id, posIds: ps.map((p) => p.id), levelIds: [lv(1).id] };
    addFindings(i, { ...newDraft(i)!, component: 'Lisse', defect: 'Déformé', photoIds: ['ph_1'] });
    const html = buildReportHtml(i, { photos: { ph_1: 'data:image/png;base64,AAAA' } });
    expect(html.match(/<figure><img/g)).toHaveLength(1);
    expect(html).toContain('constats N°001, N°002, N°003');
    expect(html).toContain('T01, T02, T03');
    expect(html.match(/>P001-1</g)).toHaveLength(4); // trois lignes du tableau + la légende de la photo
    expect(html).not.toContain('P002-1');
  });

  test('iPhone : pas de marges CSS en double, pied de page écrit dans le PDF sauf en page 1', async () => {
    const i = createInspection({ aisleCounts: [1] });
    i.meta.reportRef = 'RP/TEST/1';
    expect(buildReportHtml(i, { photos: {}, footer: 'stamped' })).toContain('@page{margin:0}');
    expect(footerParts(i).left).toBe('Réf. RP/TEST/1');
    const doc = await PDFDocument.create();
    [0, 1, 2].forEach(() => doc.addPage([595, 842]));
    const before = await doc.save();
    const after = await PDFDocument.load(await stampPages(before, footerParts(i)));
    expect(after.getPageCount()).toBe(3);
    const sizes = after.getPages().map((p) => p.node.Contents()?.toString().length ?? 0);
    expect(sizes[0]).toBeGreaterThan(0); // la page de garde porte aussi logo et mention légale
    expect(sizes[1]).toBeGreaterThan(0);
  });
});
