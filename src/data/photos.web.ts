/**
 * Photographies, version navigateur. Le système de fichiers d'Expo n'existe pas sur le web :
 * chaque photo est réduite dans un canvas puis gardée en base (colonne data_uri, migration 2).
 * Même interface que photos.ts : Metro choisit ce fichier automatiquement pour le web.
 */
import type { SQLiteDatabase } from 'expo-sqlite';
import type { ExportedPhoto } from '../domain/exchange';
import { newId, nowISO } from '../domain/utils';

const MAX_SIDE = 1600;
const QUALITY = 0.75;

export interface PhotoRecord {
  id: string;
  inspectionId: string;
  fileName: string;
  uri: string;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Cette image n'a pas pu être lue."));
    img.src = src;
  });
}

async function compress(sourceUri: string): Promise<{ data: string; width: number; height: number }> {
  const img = await loadImage(sourceUri);
  const ratio = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.round(img.naturalWidth * ratio);
  const height = Math.round(img.naturalHeight * ratio);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Traitement des images indisponible dans ce navigateur.');
  ctx.drawImage(img, 0, 0, width, height);
  return { data: canvas.toDataURL('image/jpeg', QUALITY), width, height };
}

export async function importPhoto(db: SQLiteDatabase, inspectionId: string, sourceUri: string, originalName = ''): Promise<PhotoRecord> {
  const id = newId('ph');
  const fileName = `${id}.jpg`;
  const { data, width, height } = await compress(sourceUri);
  await db.runAsync(
    'INSERT INTO photos (id, inspection_id, file_name, original_name, width, height, created_at, data_uri) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    id, inspectionId, fileName, originalName, width, height, nowISO(), data,
  );
  return { id, inspectionId, fileName, uri: data };
}

export async function importPhotoFromDataUri(db: SQLiteDatabase, inspectionId: string, id: string, photo: ExportedPhoto): Promise<boolean> {
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,/.test(photo.data)) return false;
  await db.runAsync(
    'INSERT OR REPLACE INTO photos (id, inspection_id, file_name, original_name, width, height, created_at, data_uri) VALUES (?, ?, ?, ?, NULL, NULL, ?, ?)',
    id, inspectionId, photo.name || `${id}.jpg`, photo.name || '', nowISO(), photo.data,
  );
  return true;
}

export async function listPhotos(db: SQLiteDatabase, inspectionId: string): Promise<PhotoRecord[]> {
  const rows = await db.getAllAsync<{ id: string; inspection_id: string; file_name: string; data_uri: string | null }>(
    'SELECT id, inspection_id, file_name, data_uri FROM photos WHERE inspection_id = ?', inspectionId,
  );
  return rows.filter((r) => r.data_uri).map((r) => ({ id: r.id, inspectionId: r.inspection_id, fileName: r.file_name, uri: r.data_uri as string }));
}

export async function deletePhotos(db: SQLiteDatabase, ids: readonly string[]): Promise<void> {
  for (const id of ids) await db.runAsync('DELETE FROM photos WHERE id = ?', id);
}

export async function deleteInspectionPhotos(db: SQLiteDatabase, inspectionId: string): Promise<void> {
  await db.runAsync('DELETE FROM photos WHERE inspection_id = ?', inspectionId);
}

export async function purgeOrphanPhotos(db: SQLiteDatabase, inspectionId: string, usedIds: ReadonlySet<string>): Promise<number> {
  const list = await listPhotos(db, inspectionId);
  const orphans = list.filter((p) => !usedIds.has(p.id)).map((p) => p.id);
  await deletePhotos(db, orphans);
  return orphans.length;
}

export async function photoAsDataUri(record: PhotoRecord, _forReport: boolean): Promise<string | null> {
  return record.uri || null;
}

export async function photosAsDataUris(records: PhotoRecord[], _forReport: boolean): Promise<Record<string, ExportedPhoto>> {
  return Object.fromEntries(records.filter((r) => r.uri).map((r) => [r.id, { name: r.fileName, data: r.uri }]));
}
