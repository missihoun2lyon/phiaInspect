/**
 * Fichiers échangés avec l'extérieur : sauvegarde JSON, constats CSV, rapport PDF, import JSON.
 * Le partage passe par la feuille de partage du téléphone (mail, Drive, WhatsApp, Fichiers…).
 */
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { buildCsv, buildExportPayload, upgradeInspection, validateImport, type ExportPayload } from '../domain/exchange';
import { usedPhotoIds } from '../domain/inspection';
import type { Inspection } from '../domain/types';
import { fileBase } from '../domain/utils';
import { buildReportHtml, footerParts } from '../report/reportHtml';
import { STAMPED_MARGINS, stampPages } from '../report/stampPages';
import { importPhotoFromDataUri, listPhotos, photosAsDataUris } from './photos';
import { insertInspection } from './repository';

/** Format A4 en points (72 points par pouce) */
const A4 = { width: 595, height: 842 };

function writeCacheFile(name: string, content: string): File {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  // writeSync : avec SDK 58, write() est asynchrone ; le partage ne doit pas partir avant la fin de l'écriture
  file.writeSync(content);
  return file;
}

async function share(uri: string, mimeType: string, dialogTitle: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error("Le partage de fichiers n'est pas disponible sur cet appareil.");
  await Sharing.shareAsync(uri, { mimeType, dialogTitle });
}

export async function shareJsonBackup(db: SQLiteDatabase, insp: Inspection): Promise<void> {
  const used = usedPhotoIds(insp);
  const records = (await listPhotos(db, insp.id)).filter((p) => used.has(p.id));
  const photos = await photosAsDataUris(records, false);
  const file = writeCacheFile(`${fileBase(insp.client.name, insp.date)}.json`, JSON.stringify(buildExportPayload(insp, photos)));
  await share(file.uri, 'application/json', 'Sauvegarde du dossier');
}

export async function shareCsv(insp: Inspection): Promise<void> {
  const file = writeCacheFile(`${fileBase(insp.client.name, insp.date)}_constats.csv`, buildCsv(insp));
  await share(file.uri, 'text/csv', 'Constats en CSV');
}

/** iPhone : l'impression d'Apple n'imprime ni le logo ni le pied de page CSS ; on les écrit ensuite dans le PDF */
const STAMP = Platform.OS === 'ios';

async function reportHtml(db: SQLiteDatabase, insp: Inspection): Promise<string> {
  const used = usedPhotoIds(insp);
  const records = (await listPhotos(db, insp.id)).filter((p) => used.has(p.id));
  const encoded = await photosAsDataUris(records, true);
  const photos = Object.fromEntries(Object.entries(encoded).map(([id, ph]) => [id, ph.data]));
  return buildReportHtml(insp, { photos, footer: STAMP ? 'stamped' : 'css' });
}

/** Fabrique le PDF du rapport dans le cache, logo et pied de page compris */
async function buildReportPdf(db: SQLiteDatabase, insp: Inspection): Promise<File> {
  const html = await reportHtml(db, insp);
  const { uri } = await Print.printToFileAsync(STAMP ? { html, ...A4, margins: STAMPED_MARGINS } : { html, ...A4 });
  const target = new File(Paths.cache, `${fileBase(insp.client.name, insp.date)}_rapport.pdf`);
  if (target.exists) target.delete();
  const printed = new File(uri);
  if (STAMP) {
    const bytes = await stampPages(await printed.bytes(), footerParts(insp));
    target.create();
    target.writeSync(bytes);
    printed.delete();
  } else {
    printed.moveSync(target);
  }
  return target;
}

/** Génère le PDF du rapport et ouvre la feuille de partage */
export async function shareReportPdf(db: SQLiteDatabase, insp: Inspection): Promise<void> {
  const pdf = await buildReportPdf(db, insp);
  await share(pdf.uri, 'application/pdf', "Rapport d'inspection");
}

/** Ouvre l'aperçu d'impression du système (impression directe ou enregistrement en PDF) */
export async function printReport(db: SQLiteDatabase, insp: Inspection): Promise<void> {
  // Sur iPhone on imprime le PDF déjà tamponné, pour que le logo et le pied de page y soient aussi
  if (STAMP) await Print.printAsync({ uri: (await buildReportPdf(db, insp)).uri });
  else await Print.printAsync({ html: await reportHtml(db, insp), ...A4 });
}

export type ImportResult =
  | { ok: true; inspection: Inspection; photos: number }
  | { ok: false; reason: string }
  | { ok: false; canceled: true };

/** Lit un fichier JSON exporté par l'application ou par le prototype web, et l'enregistre. */
export async function importJsonBackup(db: SQLiteDatabase, existingIds: readonly string[], confirmReplace: (name: string) => Promise<boolean>): Promise<ImportResult> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', '*/*'] });
  if (picked.canceled) return { ok: false, canceled: true };
  let payload: ExportPayload;
  try {
    payload = JSON.parse(await picked.result.text()) as ExportPayload;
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
