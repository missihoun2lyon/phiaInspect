/** Nouvelle intervention sur le même site : structure reprise, visite remise à zéro, anomalies à revérifier. */
import { assemble, toRows } from '../../data/rows';
import { buildDemo } from '../demo';
import { newInterventionFrom } from '../intervention';
import { setPosLevels, slotExists } from '../inspection';

const allIds = (i: ReturnType<typeof buildDemo>) => [
  i.id, ...i.levels.map((l) => l.id), ...i.materials.map((m) => m.id), ...i.checklist.map((q) => q.id),
  ...i.cells.flatMap((c) => [c.id, ...c.aisles.flatMap((a) => [a.id, ...a.positions.map((p) => p.id)])]),
];

test('la structure est reprise avec des identifiants neufs', () => {
  const src = buildDemo();
  setPosLevels(src, [src.cells[0].aisles[0].positions[1].id], 1);
  const next = newInterventionFrom(src, '2027-03-15');
  const before = new Set(allIds(src));
  expect(allIds(next).some((id) => before.has(id))).toBe(false);
  const codes = (i: typeof src) => i.cells.map((c) => [c.code, c.levels, c.aisles.map((a) => [a.code, a.levels, a.positions.map((p) => [p.code, p.levels])])]);
  expect(codes(next)).toEqual(codes(src));
  expect(next.levels.map((l) => [l.n, l.label])).toEqual(src.levels.map((l) => [l.n, l.label]));
  expect(next.conv).toEqual(src.conv);
});

test('la visite repart à zéro', () => {
  const src = buildDemo();
  const next = newInterventionFrom(src, '2027-03-15');
  expect(next.date).toBe('2027-03-15');
  expect([next.findings, next.slots, next.seq, next.parts]).toEqual([[], {}, 0, {}]);
  expect(next.checklist.every((q) => q.st === 'nv' && q.note === '')).toBe(true);
  expect([next.report.conclusion, next.report.validated, next.report.termImageId, next.meta.reportRef]).toEqual(['', false, '', '']);
  expect(next.report.method).toBe(src.report.method);
  expect(next.client).toEqual(src.client);
  expect(next.cells.flatMap((c) => c.aisles).every((a) => !a.done)).toBe(true);
});

test('les anomalies précédentes sont rattachées aux emplacements du nouveau dossier', () => {
  const src = buildDemo();
  const next = newInterventionFrom(src);
  expect(next.previous?.fromId).toBe(src.id);
  expect(next.previous?.items).toHaveLength(src.findings.length);
  next.previous!.items.forEach((it) => {
    expect(it.levelIds.every((l) => slotExists(next, it.posId, l))).toBe(true);
    expect(it.loc).toMatch(/^C1 \/ A0\d \/ T0\d/);
  });
  // Aller-retour en base locale
  expect(assemble(toRows(next))).toEqual(next);
});
