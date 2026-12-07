/** Dossier de démonstration : client, constats et criticités fictifs. */
import { addFinding, markIncomplete, markOk, type FindingDraft } from './findings';
import { createInspection, sortedLevels } from './inspection';
import type { Inspection } from './types';
import { newId, nowISO } from './utils';

export function buildDemo(): Inspection {
  const insp = createInspection({
    client: 'Entrepôts Démo SAS',
    siteName: 'Plateforme logistique de démonstration',
    address: "Zone d'activités fictive, 00000 Ville-Exemple",
    inspector: 'Inspecteur A, Inspecteur B',
    ref: 'DEMO-2026-001',
    aisleCounts: [2],
    nbLevels: 3,
  });
  insp.isDemo = true;
  const [a1, a2] = insp.cells[0].aisles;
  ['T01', 'T02', 'T03'].forEach((code) => a1.positions.push({ id: newId('po'), code, levels: null }));
  ['T01', 'T02'].forEach((code) => a2.positions.push({ id: newId('po'), code, levels: null }));
  const L = sortedLevels(insp);
  const cell = insp.cells[0];

  insp.materials = [
    { id: newId('mat'), code: 'LS1', label: 'Lisse', section: '120 x 50', dims: '2700 mm', finish: 'Orange' },
    { id: newId('mat'), code: 'G1', label: 'Goupille de sécurité', section: '', dims: '', finish: '' },
    { id: newId('mat'), code: 'E2', label: 'Échelle intermédiaire', section: '100 x 70', dims: '9200 x 1100 mm', finish: 'Bleu' },
  ];
  const [matL, matG] = insp.materials;

  const okList: [typeof a1, number, number][] = [[a1, 0, 0], [a1, 0, 2], [a1, 0, 3], [a1, 1, 0], [a1, 1, 1], [a1, 2, 1], [a2, 0, 0], [a2, 0, 2]];
  okList.forEach(([a, p, l]) => markOk(insp, a.positions[p].id, [L[l].id]));
  markIncomplete(insp, a2.positions[1].id, [L[3].id], 'Palettes en débord : niveau non visible depuis le sol.');

  const base = (aisle: typeof a1, p: number, l: number): FindingDraft => ({
    cellId: cell.id, aisleId: aisle.id, posId: aisle.positions[p].id, posIds: [aisle.positions[p].id], levelIds: [L[l].id], marker: '', sides: [], component: '', defect: '',
    defectText: '', severity: 'aq', action: '', actionText: '', desc: '', measure: '', unit: 'mm', qty: '1', partRef: '', materialId: '',
    notes: '', photoIds: [], at: nowISO(), addToFavorites: false,
  });
  addFinding(insp, { ...base(a1, 0, 1), component: 'Goupille de sécurité', defect: 'Manquant', severity: 'rouge', materialId: matG.id, action: 'À ajouter', qty: '2', sides: ['Avant', 'Gauche'], desc: 'Deux goupilles absentes sur la lisse avant.' });
  addFinding(insp, { ...base(a1, 1, 2), component: 'Lisse', defect: 'Déformé', severity: 'orange', materialId: matL.id, action: 'À remplacer', measure: '12', desc: 'Flèche permanente visible à vide.' });
  addFinding(insp, { ...base(a2, 0, 1), component: 'Platelage ou panneau filaire', defect: 'Endommagé par choc', severity: 'vert', action: 'À surveiller', desc: 'Panneau filaire légèrement enfoncé, sans rupture de soudure visible.' });
  addFinding(insp, { ...base(a1, 2, 0), component: 'Protection de montant', defect: 'Manquant', severity: 'aq', action: 'À ajouter', sides: ['Montant avant'], desc: 'Protection absente côté allée de circulation.' });
  a1.done = true;

  const setPt = (label: string, st: 'c' | 'a' | 'so', note = '') => {
    const p = insp.checklist.find((x) => x.label === label);
    if (p) Object.assign(p, { st, note });
  };
  setPt('Montants : aplomb transversal correct (< 0,3 % à vide, < 0,8 % chargé)', 'c', 'Réalisé par sondages.');
  setPt('Montants : aplomb longitudinal correct (< 0,3 % à vide, < 0,8 % chargé)', 'c', 'Réalisé par sondages.');
  setPt('Notices de sécurité et de charges : présence', 'c');
  setPt('Lisses : assemblages', 'a', 'Voir constat N°002.');
  setPt('Goupilles de sécurité : présence', 'a', 'Voir constat N°001.');
  setPt("Sabots des pieds d'échelles intermédiaires : présence", 'a', 'Voir constat N°004.');
  setPt('Grillage ou filet antichute : présent', 'so', 'Rayonnages adossés à une paroi.');

  Object.assign(insp.meta, {
    recipient: 'M. Exemple', recipientRole: "Responsable d'exploitation", reportRef: 'RP/DEMO/001', offerRef: 'OFFRE-DEMO-2026',
    escort: 'M. Exemple (Entrepôts Démo SAS)',
  });
  insp.report.conditions = 'Inspection effectuée depuis le sol, rayonnages chargés. Documents du fabricant : non communiqués (dossier fictif).';
  insp.install = {
    manufacturer: 'Fabricant fictif', model: 'Rayonnage à palettes conventionnel',
    config: '2 allées, 5 travées relevées, 3 niveaux de lisses et stockage au sol',
    components: 'Références des composants à relever sur les plaques de charges.', notes: '',
  };
  insp.report.scope = 'Inspection visuelle des rayonnages à palettes de la cellule C1 (allées A01 et A02). Dossier fictif servant à démontrer le parcours complet de Phiainspect.';
  insp.report.conclusion = "Exemple de conclusion fictive, à remplacer par l'avis de l'inspecteur : les constats N°001 à N°004 appellent les actions indiquées au tableau des anomalies ; le niveau L3 de la position A02 / T02 reste à contrôler après dégagement des palettes.";
  insp.last = { cellId: cell.id, aisleId: a1.id, posId: a1.positions[0].id, posIds: [], levelIds: [L[1].id], marker: '', sides: [] };
  return insp;
}
