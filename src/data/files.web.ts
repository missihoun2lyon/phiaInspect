/**
 * Fichiers échangés, version navigateur : téléchargements à la place de la feuille de partage,
 * impression du rapport dans un cadre caché (le navigateur propose « Enregistrer en PDF »),
 * choix du fichier à importer par la fenêtre du navigateur.
 */
import type { SQLiteDatabase } from 'expo-sqlite';
import { buildCsv, buildExportPayload, upgradeInspection, validateImport, type ExportPayload } from '../domain/exchange';
import { usedPhotoIds } from '../domain/inspection';
import type { Inspection } from '../domain/types';
import { fileBase } from '../domain/utils';
import { buildReportHtml } from '../report/reportHtml';
import { importPhotoFromDataUri, listPhotos, photosAsDataUris } from './photos';
import { insertInspection } from './repository';

function download(name: string, content: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function usedPhotos(db: SQLiteDatabase, insp: Inspection) {
  const used = usedPhotoIds(insp);
  return photosAsDataUris((await listPhotos(db, insp.id)).filter((p) => used.has(p.id)), true);
}

export async function shareJsonBackup(db: SQLiteDatabase, insp: Inspection): Promise<void> {
  const payload = buildExportPayload(insp, await usedPhotos(db, insp));
  download(`${fileBase(insp.client.name, insp.date)}.json`, JSON.stringify(payload), 'application/json');
}

export async function shareCsv(insp: Inspection): Promise<void> {
  download(`${fileBase(insp.client.name, insp.date)}_constats.csv`, buildCsv(insp), 'text/csv;charset=utf-8');
}

async function reportHtml(db: SQLiteDatabase, insp: Inspection): Promise<string> {
  const encoded = await usedPhotos(db, insp);
  return buildReportHtml(insp, { photos: Object.fromEntries(Object.entries(encoded).map(([id, p]) => [id, p.data])) });
}

/** Imprime le rapport depuis un cadre caché : le navigateur propose l'impression ou l'enregistrement en PDF. */
async function printHtml(html: string, title: string): Promise<void> {
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) throw new Error("Impression indisponible dans ce navigateur.");
  doc.open();
  doc.write(html);
  doc.close();
  doc.title = title;
  await new Promise((r) => setTimeout(r, 400));
  win.focus();
  win.print();
  setTimeout(() => frame.remove(), 60000);
}

export async function shareReportPdf(db: SQLiteDatabase, insp: Inspection): Promise<void> {
  await printHtml(await reportHtml(db, insp), `${fileBase(insp.client.name, insp.date)}_rapport`);
}

export async function printReport(db: SQLiteDatabase, insp: Inspection): Promise<void> {
  await shareReportPdf(db, insp);
}

export type ImportResult =
  | { ok: true; inspection: Inspection; photos: number }
  | { ok: false; reason: string }
  | { ok: false; canceled: true };

/** Ouvre le choix de fichier. Doit être appelé directement depuis un clic (sans attente avant). */
function pickFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

export async function importJsonBackup(db: SQLiteDatabase, existingIds: readonly string[], confirmReplace: (name: string) => Promise<boolean>): Promise<ImportResult> {
  const file = await pickFile();
  if (!file) return { ok: false, canceled: true };
  let payload: ExportPayload;
  try {
    payload = JSON.parse(await file.text()) as ExportPayload;
  } catch {
    return { ok: false, reason: "ce fichier n'est pas un JSON valide" };
  }
  const err = validateImport(payload);
  if (err) return { ok: false, reason: err };
  const insp = upgradeInspection(payload.inspection);
  if (existingIds.includes(insp.id) && !(await confirmReplace(insp.client.name || 'Sans nom'))) return { ok: false, canceled: true };
  await insertInspection(db, insp);
  let restored = 0;
  for (const [id, photo] of Object.entries(payload.photos ?? {})) {
    if (photo && typeof photo.data === 'string' && (await importPhotoFromDataUri(db, insp.id, id, photo))) restored++;
  }
  return { ok: true, inspection: insp, photos: restored };
}
