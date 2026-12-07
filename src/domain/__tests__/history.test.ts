/** Annuler / rétablir : ce qui compte comme une action, ce qui est affiché, ce qui est remis en place. */
import { freeze, produce } from 'immer';
import { diffRows, emptySignatures, toRows } from '../../data/rows';
import { addFindings, markOk, newDraft, removeFinding } from '../findings';
import { describeChange, isUndoable, restoredState } from '../history';
import { addPosition, createInspection } from '../inspection';
import type { Inspection } from '../types';

const base = (): Inspection => {
  const i = createInspection({ aisleCounts: [1], nbLevels: 2 });
  const a = i.cells[0].aisles[0];
  const p = addPosition(i, a.id)!;
  i.last = { ...i.last, aisleId: a.id, posId: p.id, levelIds: [i.levels[1].id] };
  return freeze(i, true);
};
const withFinding = (i: Inspection) => produce(i, (d) => { addFindings(d, { ...newDraft(d)!, component: 'Lisse', defect: 'Déformé' }); });

test('changer de case ou d’allée ne crée pas d’étape à annuler', () => {
  const i = base();
  const moved = produce(i, (d) => { d.last.levelIds = []; d.updatedAt = 'x'; });
  expect(isUndoable(i, moved)).toBe(false);
  expect(isUndoable(i, withFinding(i))).toBe(true);
});

test('le libellé dit ce qui sera annulé', () => {
  const i = base();
  const a = withFinding(i);
  expect(describeChange(i, a)).toBe('constat N°001 ajouté');
  const b = produce(a, (d) => { removeFinding(d, d.findings[0].id); });
  expect(describeChange(a, b)).toBe('constat N°001 supprimé');
  const c = produce(i, (d) => { addPosition(d, d.cells[0].aisles[0].id); });
  expect(describeChange(i, c)).toBe('position T02 créée');
  const e = produce(i, (d) => { markOk(d, d.last.posId!, d.last.levelIds); });
  expect(describeChange(i, e)).toBe("statut d'emplacement");
});

test('annuler un ajout ne redonne pas le numéro du constat', () => {
  const i = base();
  const a = withFinding(i);
  const back = restoredState(i, a);
  expect(back.findings).toHaveLength(0);
  expect(back.seq).toBe(1);
  const again = withFinding(back);
  expect(again.findings[0].num).toBe(2);
});

test('une ligne rendue par « Annuler » est repérée pour effacer sa trace de suppression', () => {
  const a = withFinding(base());
  const sigA = diffRows(toRows(a), emptySignatures()).next;
  const b = produce(a, (d) => { removeFinding(d, d.findings[0].id); });
  const del = diffRows(toRows(b), sigA);
  expect(del.deletes.findings).toHaveLength(1);
  const undone = diffRows(toRows(restoredState(a, b)), del.next);
  expect(undone.inserted.findings).toEqual([a.findings[0].id]);
});
