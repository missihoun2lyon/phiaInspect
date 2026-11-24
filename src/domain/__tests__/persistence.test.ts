/**
 * Compatibilité avec le prototype web et passage dossier ⇄ lignes SQLite.
 * La fixture a été produite par le code du prototype V5 lui-même (buildDemo + un constat « Autre »,
 * puis une position renommée après relevé).
 */
import { freeze, produce } from 'immer';
import { assemble, diffRows, emptySignatures, toRows } from '../../data/rows';
import { buildReportHtml } from '../../report/reportHtml';
import { buildDemo } from '../demo';
import { buildCsv, upgradeInspection, validateImport } from '../exchange';
import { addFinding, locAtCapture, newDraft } from '../findings';
import { addPosition, createInspection, sortedLevels } from '../inspection';
import { computeStats, partsList } from '../stats';
import type { Inspection } from '../types';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const prototypeExport = require('./fixtures/prototype-v5-export.json');

describe('import d’un export du prototype web', () => {
  test('structure acceptée et dossier mis à niveau', () => {
    expect(validateImport(prototypeExport)).toBeNull();
    const insp = upgradeInspection(JSON.parse(JSON.stringify(prototypeExport.inspection)));
    expect(insp.findings).toHaveLength(5);
    expect(insp.seq).toBe(5);
    expect(insp.kind).toBe('static_racking');
    expect(computeStats(insp).sev).toEqual({ vert: 1, orange: 2, rouge: 1, aq: 1 });
    // La position renommée après relevé garde sa trace
    const first = insp.findings.find((f) => f.num === 1)!;
    expect(locAtCapture(insp, first)).toBe('C1 / A01 / T01 / L1');
  });

  test('fichiers refusés avec un motif lisible', () => {
    expect(validateImport(null)).toMatch(/objet/);
    expect(validateImport({ app: 'Autre' })).toMatch(/app/);
    expect(validateImport({ app: 'Phiainspect', inspection: { cells: [] } })).toMatch(/levels/);
  });
});

describe('lignes SQLite', () => {
  const roundTrip = (i: Inspection) => assemble(toRows(i));

  test('dossier → lignes → dossier : identique (démonstration et export du prototype)', () => {
    const demo = buildDemo();
    expect(roundTrip(demo)).toEqual(demo);
    const proto = upgradeInspection(JSON.parse(JSON.stringify(prototypeExport.inspection)));
    expect(roundTrip(proto)).toEqual(proto);
  });

  test('après une modification, seules les lignes concernées sont réécrites', () => {
    const base = freeze(buildDemo(), true);
    const first = diffRows(toRows(base), emptySignatures());
    expect(first.count).toBeGreaterThan(50);

    const next = produce(base, (d) => {
      d.findings[1].desc = 'Flèche mesurée à 14 mm';
      d.updatedAt = '2030-01-01T00:00:00.000Z';
    });
    const second = diffRows(toRows(next), first.next);
    expect(second.count).toBe(1);
    expect(second.upserts.findings?.[0].description).toBe('Flèche mesurée à 14 mm');

    const removed = produce(next, (d) => { d.findings.pop(); });
    const third = diffRows(toRows(removed), second.next);
    expect(third.deletes.findings).toHaveLength(1);
  });
});

describe('exports', () => {
  test('CSV : une ligne par constat, séparateur point-virgule, accents conservés', () => {
    const csv = buildCsv(buildDemo());
    const lines = csv.replace('﻿', '').split('\r\n');
    expect(lines).toHaveLength(5);
    expect(lines[0].split(';')[0]).toBe('"Référence"');
    expect(lines[1]).toContain('"Goupille de sécurité"');
  });

  test('rapport : plan PHIATEC complet, mention projet tant que non validé', () => {
    const insp = buildDemo();
    const html = buildReportHtml(insp, { photos: {}, issuedOn: '2026-11-24' });
    for (const s of ['Objet et contexte', 'Référentiel', 'Terminologie', 'Contenu et périmètre', 'Méthodologie', 'Observations', 'Conclusion', 'reportage photographique']) {
      expect(html).toContain(s);
    }
    expect(html).toContain('projet de rapport');
    expect(html).toContain('Le 24/11/2026');
    const validated = produce(insp, (d) => { d.report.validated = true; d.report.validatedBy = 'M. Test'; d.report.validatedAt = '2026-11-24T10:00:00.000Z'; });
    expect(buildReportHtml(validated, { photos: {} })).not.toContain('projet de rapport');
  });

  test('volume : 1 000 constats sur 1 890 positions', () => {
    const insp = createInspection({ aisleCounts: [14, 14, 14, 14, 14], nbLevels: 5 });
    insp.cells.forEach((c) => c.aisles.forEach((a) => { for (let k = 0; k < 27; k++) addPosition(insp, a.id); }));
    const lv = sortedLevels(insp);
    const positions = insp.cells.flatMap((c) => c.aisles.flatMap((a) => a.positions.map((p) => ({ c, a, p }))));
    expect(positions).toHaveLength(1890);
    for (let k = 0; k < 1000; k++) {
      const { c, a, p } = positions[(k * 7) % positions.length];
      insp.last = { ...insp.last, cellId: c.id, aisleId: a.id, posId: p.id, levelIds: [lv[k % lv.length].id] };
      addFinding(insp, { ...newDraft(insp)!, component: 'Lisse', defect: 'Déformé', severity: k % 3 ? 'orange' : 'rouge', action: 'À remplacer' });
    }
    const frozen = freeze(insp, true);
    let t = Date.now();
    const s = computeStats(frozen);
    const html = buildReportHtml(frozen, { photos: {} });
    const rows = toRows(frozen);
    const report = Date.now() - t;
    expect(s.findings).toBe(1000);
    expect(partsList(frozen)).toHaveLength(1);
    expect(html.length).toBeGreaterThan(100000);
    expect(report).toBeLessThan(3000);

    // Enregistrement après un seul nouveau constat : une ligne de constat + la ligne du dossier
    const sigs = diffRows(rows, emptySignatures()).next;
    t = Date.now();
    const next = produce(frozen, (d) => { addFinding(d, { ...newDraft(d)!, component: 'Montant', defect: 'Déformé' }); });
    const diff = diffRows(toRows(next), sigs);
    expect(diff.upserts.findings).toHaveLength(1);
    expect(diff.count).toBe(2);
    expect(Date.now() - t).toBeLessThan(1000);
  });
});
