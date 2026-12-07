/**
 * Photographies : fichiers JPEG dans le dossier documents de l'application, une ligne par photo en base.
 * Les photos ne sont jamais chargées toutes en mémoire : l'écran affiche les fichiers par leur URI.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { ExportedPhoto } from '../domain/exchange';
import { newId, nowISO } from '../domain/utils';

/** Côté le plus long des photos conservées, et qualité JPEG (même réglage que le prototype : 1400 px) */
const MAX_SIDE = 1600;
const QUALITY = 0.75;
/** Photos du rapport PDF : plus légères pour que le document reste maniable avec plusieurs centaines de photos */
const REPORT_SIDE = 900;
const REPORT_QUALITY = 0.6;

function photosDir(): Directory {
  const dir = new Directory(Paths.document, 'photos');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export const photoFile = (fileName: string): File => new File(photosDir(), fileName);

export interface PhotoRecord {
  id: string;
  inspectionId: string;
  fileName: string;
  uri: string;
}

async function compress(sourceUri: string, maxSide: number, quality: number, base64 = false) {
  const ctx = ImageManipulator.manipulate(sourceUri);
  const probe = await ctx.renderAsync();
  const { width, height } = probe;
  if (Math.max(width, height) > maxSide) {
    ctx.reset();
    ctx.resize(width >= height ? { width: maxSide } : { height: maxSide });
  }
  const image = await ctx.renderAsync();
  const result = await image.saveAsync({ compress: quality, format: SaveFormat.JPEG, base64 });
  return result;
}

/** Copie une photo prise ou choisie dans le stockage de l'application, en la recompressant. */
export async function importPhoto(db: SQLiteDatabase, inspectionId: string, sourceUri: string, originalName = ''): Promise<PhotoRecord> {
  const id = newId('ph');
  const fileName = `${id}.jpg`;
  const result = await compress(sourceUri, MAX_SIDE, QUALITY);
  const target = photoFile(fileName);
  new File(result.uri).copySync(target);
  await db.runAsync(
    'INSERT INTO photos (id, inspection_id, file_name, original_name, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id, inspectionId, fileName, originalName, result.width, result.height, nowISO(),
  );
  return { id, inspectionId, fileName, uri: target.uri };
}

/** Écrit une photo reçue sous forme de data URI (import JSON du prototype ou d'un autre appareil) */
export async function importPhotoFromDataUri(db: SQLiteDatabase, inspectionId: string, id: string, photo: ExportedPhoto): Promise<boolean> {
  const m = photo.data.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/);
  if (!m) return false; // les illustrations SVG de la démonstration web ne sont pas reprises
  const fileName = `${id}.${m[1] === 'png' ? 'png' : m[1] === 'webp' ? 'webp' : 'jpg'}`;
  const file = photoFile(fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(m[2], { encoding: 'base64' });
  await db.runAsync(
    'INSERT OR REPLACE INTO photos (id, inspection_id, file_name, original_name, width, height, created_at) VALUES (?, ?, ?, ?, NULL, NULL, ?)',
    id, inspectionId, fileName, photo.name || fileName, nowISO(),
  );
  return true;
}

export async function listPhotos(db: SQLiteDatabase, inspectionId: string): Promise<PhotoRecord[]> {
  const rows = await db.getAllAsync<{ id: string; inspection_id: string; file_name: string }>(
    'SELECT id, inspection_id, file_name FROM photos WHERE inspection_id = ?', inspectionId,
  );
  return rows.map((r) => ({ id: r.id, inspectionId: r.inspection_id, fileName: r.file_name, uri: photoFile(r.file_name).uri }));
}

export async function deletePhotos(db: SQLiteDatabase, ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    const row = await db.getFirstAsync<{ file_name: string }>('SELECT file_name FROM photos WHERE id = ?', id);
    if (row) {
      const f = photoFile(row.file_name);
      if (f.exists) f.delete();
    }
    await db.runAsync('DELETE FROM photos WHERE id = ?', id);
  }
}

export async function deleteInspectionPhotos(db: SQLiteDatabase, inspectionId: string): Promise<void> {
  const list = await listPhotos(db, inspectionId);
  await deletePhotos(db, list.map((p) => p.id));
}

/** Supprime les photos qui ne sont plus rattachées à aucun constat du dossier (photo prise puis abandonnée…) */
export async function purgeOrphanPhotos(db: SQLiteDatabase, inspectionId: string, usedIds: ReadonlySet<string>): Promise<number> {
  const list = await listPhotos(db, inspectionId);
  const orphans = list.filter((p) => !usedIds.has(p.id)).map((p) => p.id);
  await deletePhotos(db, orphans);
  return orphans.length;
}

/** Photo en data URI, pour l'export JSON (pleine qualité) ou le rapport PDF (allégée) */
export async function photoAsDataUri(record: PhotoRecord, forReport: boolean): Promise<string | null> {
  const file = photoFile(record.fileName);
  if (!file.exists) return null;
  if (forReport) {
    const result = await compress(file.uri, REPORT_SIDE, REPORT_QUALITY, true);
    return result.base64 ? `data:image/jpeg;base64,${result.base64}` : null;
  }
  const mime = record.fileName.endsWith('.png') ? 'image/png' : record.fileName.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${await file.base64()}`;
}

export async function photosAsDataUris(records: PhotoRecord[], forReport: boolean): Promise<Record<string, ExportedPhoto>> {
  const out: Record<string, ExportedPhoto> = {};
  for (const r of records) {
    const data = await photoAsDataUri(r, forReport);
    if (data) out[r.id] = { name: r.fileName, data };
  }
  return out;
}

/* ------------------------------------------------------------ Synchronisation des photos */

export interface PhotoMeta {
  id: string;
  inspectionId: string;
  fileName: string;
  originalName: string;
  width: number | null;
  height: number | null;
  createdAt: string;
}

const contentTypeOf = (fileName: string) => (fileName.endsWith('.png') ? 'image/png' : fileName.endsWith('.webp') ? 'image/webp' : 'image/jpeg');

/** Photos pas encore envoyées dans le stockage en ligne (hors dossiers de démonstration) */
export async function unsyncedPhotos(db: SQLiteDatabase): Promise<PhotoMeta[]> {
  const rows = await db.getAllAsync<{ id: string; inspection_id: string; file_name: string; original_name: string; width: number | null; height: number | null; created_at: string }>(
    `SELECT p.id, p.inspection_id, p.file_name, p.original_name, p.width, p.height, p.created_at FROM photos p
     JOIN inspections i ON i.id = p.inspection_id WHERE p.synced = 0 AND i.is_demo = 0`,
  );
  return rows.map((r) => ({ id: r.id, inspectionId: r.inspection_id, fileName: r.file_name, originalName: r.original_name, width: r.width, height: r.height, createdAt: r.created_at }));
}

/** Contenu d'une photo à envoyer */
export async function photoBytes(meta: PhotoMeta, _db?: SQLiteDatabase): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const file = photoFile(meta.fileName);
  if (!file.exists) return null;
  return { bytes: await file.bytes(), contentType: contentTypeOf(meta.fileName) };
}

export async function markPhotoSynced(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync('UPDATE photos SET synced = 1 WHERE id = ?', id);
}

/** Télécharge une photo envoyée par un autre appareil (adresse signée, valable quelques minutes) */
export async function downloadPhoto(db: SQLiteDatabase, meta: PhotoMeta, url: string): Promise<string> {
  const file = photoFile(meta.fileName);
  if (file.exists) file.delete();
  await File.downloadFileAsync(url, file);
  await db.runAsync(
    'INSERT OR REPLACE INTO photos (id, inspection_id, file_name, original_name, width, height, created_at, synced) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
    meta.id, meta.inspectionId, meta.fileName, meta.originalName, meta.width, meta.height, meta.createdAt,
  );
  return file.uri;
}

/** Identifiants des photos présentes sur l'appareil */
export async function localPhotoIds(db: SQLiteDatabase): Promise<Set<string>> {
  const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM photos');
  return new Set(rows.map((r) => r.id));
}

/** Déconnexion : toutes les photos de l'appareil sont effacées */
export async function deleteAllPhotos(db: SQLiteDatabase): Promise<void> {
  const dir = new Directory(Paths.document, 'photos');
  if (dir.exists) dir.delete();
  await db.runAsync('DELETE FROM photos');
}
