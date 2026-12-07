/**
 * Formats d'échange : JSON (sauvegarde complète, compatible avec le prototype web) et CSV (constats).
 */
import { DEFAULT_FOOTER, DEFAULT_GRID, DEFAULT_QUICK, SEVERITY_LABEL, isSeverity } from './catalogues';
import { actionText, codesToParts, defectText, findingRef, locCodes, sidesText } from './findings';
import { CURRENT_SCHEMA, emptySelection } from './inspection';
import type { Inspection } from './types';
import { fmtDateTime, nowISO } from './utils';

export const EXPORT_APP = 'Phiainspect';
export const EXPORT_FORMAT = 1;

/** Photo telle qu'elle voyage dans un export JSON : image encodée en data URI */
export interface ExportedPhoto {
  name: string;
  data: string;
}

export interface ExportPayload {
  app: typeof EXPORT_APP;
  format: number;
  exportedAt: string;
  inspection: Inspection;
  photos: Record<string, ExportedPhoto>;
}

export function buildExportPayload(insp: Inspection, photos: Record<string, ExportedPhoto>): ExportPayload {
  return { app: EXPORT_APP, format: EXPORT_FORMAT, exportedAt: nowISO(), inspection: insp, photos };
}

/** Contrôle de structure d'un fichier importé : renvoie le motif du refus, ou null */
export function validateImport(o: unknown): string | null {
  if (!o || typeof o !== 'object') return "le contenu n'est pas un objet JSON";
  const p = o as Record<string, unknown>;
  if (p.app !== EXPORT_APP) return 'la clé « app » ne vaut pas « Phiainspect »';
  const i = p.inspection as Record<string, unknown> | undefined;
  if (!i || typeof i !== 'object') return 'la clé « inspection » est absente';
  for (const k of ['cells', 'levels', 'findings', 'checklist']) if (!Array.isArray(i[k])) return `la liste « ${k} » est absente`;
  for (const k of ['client', 'site', 'conv', 'report', 'install']) if (!i[k] || typeof i[k] !== 'object') return `le bloc « ${k} » est absent`;
  if (!i.id || !(i.levels as unknown[]).length) return 'identifiant ou niveaux manquants';
  return null;
}

/**
 * Complète un dossier venant d'un export ou d'une version antérieure (prototype V5, schéma 1 ou 2).
 * Modifie l'objet reçu et le renvoie.
 */
export function upgradeInspection(raw: Inspection): Inspection {
  const i = raw as Inspection & Record<string, unknown>;
  i.meta = Object.assign({ recipient: '', recipientRole: '', reportRef: '', offerRef: '', escort: '', dateEnd: '', footer: DEFAULT_FOOTER }, i.meta ?? {});
  i.materials = i.materials ?? [];
  i.slots = i.slots ?? {};
  i.parts = i.parts ?? {};
  i.quick = Array.isArray(i.quick) && i.quick.length ? i.quick : DEFAULT_QUICK.slice();
  i.favorites = i.favorites ?? [];
  i.renames = i.renames ?? [];
  i.customComponents = i.customComponents ?? [];
  i.last = { ...emptySelection(), ...(i.last ?? {}) };
  i.report = { ...i.report, conditions: i.report.conditions ?? '', grid: i.report.grid ?? DEFAULT_GRID, limits: i.report.limits ?? '', termImageId: i.report.termImageId ?? '' };
  i.kind = i.kind ?? 'static_racking';
  i.previous = i.previous ?? null;
  i.cells.forEach((c) => {
    c.levels = c.levels ?? null;
    c.aisles.forEach((a) => {
      a.posPrefix = a.posPrefix ?? '';
      a.done = !!a.done;
      a.levels = a.levels ?? null;
      a.positions.forEach((p) => { p.levels = p.levels ?? null; });
    });
  });
  i.levels.forEach((l) => { l.label = l.label ?? ''; });
  i.findings.forEach((f) => {
    f.photoIds = f.photoIds ?? [];
    f.levelIds = f.levelIds ?? [];
    f.sides = f.sides ?? [];
    f.materialId = f.materialId ?? '';
    f.measure = f.measure == null ? '' : String(f.measure);
    f.qty = Number(f.qty) || 1;
    if (!isSeverity(f.severity)) f.severity = 'aq';
  });
  i.seq = Math.max(Number(i.seq) || 0, ...i.findings.map((f) => Number(f.num) || 0));
  i.schema = CURRENT_SCHEMA;
  i.createdAt = i.createdAt ?? nowISO();
  i.updatedAt = i.updatedAt ?? nowISO();
  return i;
}

export const CSV_HEADERS = [
  'Référence', 'Cellule', 'Allée', 'Position', 'Niveaux', 'Repère', 'Côté', 'Composant', 'Défaut', 'Criticité', 'Action préconisée',
  'Quantité', 'Mesure', 'Unité', 'Référence pièce', 'Description', 'Observations', 'Date du constat', 'Photographies',
  'Localisation au moment du relevé',
];

/** CSV séparé par des points-virgules (ouverture directe dans Excel en français) */
export function buildCsv(insp: Inspection): string {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
  const rows = insp.findings
    .slice()
    .sort((a, b) => a.num - b.num)
    .map((f) => {
      const c = locCodes(insp, f);
      return [
        findingRef(f), c.cell, c.aisle, c.pos, c.levels.join('+'), f.marker, sidesText(f.sides), f.component, defectText(f),
        SEVERITY_LABEL[f.severity], actionText(f), f.qty, f.measure, f.measure !== '' ? f.unit : '', f.partRef, f.desc, f.notes,
        fmtDateTime(f.at), f.photoIds.length, f.snap ? codesToParts(f.snap).join(' / ') : '',
      ];
    });
  // Le BOM permet à Excel de reconnaître l'UTF-8 (accents)
  return '﻿' + [CSV_HEADERS, ...rows].map((r) => r.map(q).join(';')).join('\r\n');
}
