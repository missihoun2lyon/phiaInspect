/**
 * Synchronisation entre la base de l'appareil et Supabase.
 *
 * Un passage = envoyer, puis recevoir, puis les photos.
 * 1. Envoi : chaque modification faite ici est notée dans la file `outbox` au moment de l'enregistrement.
 *    On envoie les lignes concernées telles qu'elles sont maintenant, dossier par dossier.
 *    Une suppression est envoyée comme une marque `deleted_at`, pour que les autres appareils l'apprennent.
 * 2. Réception : le serveur date chaque ligne (`server_updated_at`). On demande tout ce qui a changé depuis
 *    le dernier passage, table par table, et on l'écrit ici sans repasser par la file d'envoi.
 * 3. Photos : envoi des nouvelles photos dans le stockage privé, téléchargement de celles qui manquent.
 *
 * En cas de modification d'une même ligne sur deux appareils, la dernière envoyée l'emporte. Comme chaque
 * constat, case ou allée est une ligne à part, deux inspecteurs sur deux allées ne se gênent pas.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SQLiteDatabase } from 'expo-sqlite';
import { deleteInspectionPhotos, downloadPhoto, localPhotoIds, markPhotoSynced, photoBytes, unsyncedPhotos, type PhotoMeta } from '../data/photos';
import { TABLES, type Row, type TableName } from '../data/rows';
import {
  applyRemoteRows, clearState, deleteLocalInspection, deleteLocalRows, enqueueAllLocal, fixNumberCollisions, getState, hasInspection, localSharedInspectionIds,
  pendingOutbox, pendingRowIds, readLocalRows, referencedPhotoIds, setState, SYNC_TABLES, type OutboxItem,
} from '../data/syncRepository';
import { PHOTO_BUCKET } from './client';

export interface SyncResult {
  pushed: number;
  pulled: number;
  photosUp: number;
  photosDown: number;
  renumbered: number;
  /** Dossiers modifiés par un autre appareil pendant ce passage */
  touched: Set<string>;
  /** Dossiers supprimés par un autre appareil */
  removed: Set<string>;
  /** Problèmes qui n'ont pas arrêté le passage (un dossier refusé, une photo absente…) */
  warnings: string[];
}

const PAGE = 500;
const key = (t: string, id: string) => `${t}|${id}`;

/** Colonnes envoyées : celles de l'appareil, sauf la sélection (propre à chaque appareil) */
function toServer(table: TableName, row: Row): Row {
  const out: Row = {};
  for (const c of [...TABLES[table].columns, 'row_updated_at']) out[c] = row[c] ?? null;
  // Une ligne rendue par « Annuler » redevient visible. L'en-tête, lui, ne ressuscite jamais un dossier supprimé ailleurs.
  if (table === 'inspections') out.selection = '{}';
  else out.deleted_at = null;
  return out;
}

function fromServer(table: TableName, row: Record<string, unknown>): Row {
  const out: Row = {};
  for (const c of [...TABLES[table].columns, 'row_updated_at']) {
    const v = row[c];
    out[c] = v == null ? null : typeof v === 'number' || typeof v === 'string' ? v : String(v);
  }
  return out;
}

function message(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}

/* ----------------------------------------------------------------- Envoi */

async function push(db: SQLiteDatabase, sb: SupabaseClient, res: SyncResult, sent: Map<string, string | null>): Promise<void> {
  const items = await pendingOutbox(db);
  if (!items.length) return;
  const byInspection = new Map<string, OutboxItem[]>();
  items.forEach((i) => byInspection.set(i.inspectionId, [...(byInspection.get(i.inspectionId) ?? []), i]));

  for (const [inspectionId, list] of byInspection) {
    const maxSeq = Math.max(...list.map((i) => i.seq));
    try {
      const removeAll = list.some((i) => i.table === 'inspections' && i.op === 'delete');
      if (removeAll) {
        const { error } = await sb.from('inspections').update({ deleted_at: new Date().toISOString() }).eq('id', inspectionId);
        if (error) throw error;
        res.pushed++;
      } else {
        // L'en-tête d'abord : les règles d'accès des autres tables s'appuient sur lui
        for (const t of SYNC_TABLES) {
          const ups = list.filter((i) => i.table === t && i.op === 'upsert').map((i) => i.rowId);
          if (ups.length) {
            const rows = await readLocalRows(db, t, ups);
            for (let k = 0; k < rows.length; k += PAGE) {
              const chunk = rows.slice(k, k + PAGE).map((r) => toServer(t, r));
              const { error } = await sb.from(t).upsert(chunk, { onConflict: 'id' });
              if (error) throw error;
            }
            rows.forEach((r) => sent.set(key(t, String(r.id)), (r.row_updated_at as string | null) ?? null));
            res.pushed += rows.length;
          }
        }
        for (const t of [...SYNC_TABLES].reverse()) {
          const dels = list.filter((i) => i.table === t && i.op === 'delete').map((i) => i.rowId);
          for (let k = 0; k < dels.length; k += PAGE) {
            const { error } = await sb.from(t).update({ deleted_at: new Date().toISOString() }).in('id', dels.slice(k, k + PAGE));
            if (error) throw error;
          }
          res.pushed += dels.length;
        }
      }
      await db.runAsync('DELETE FROM outbox WHERE inspection_id = ? AND seq <= ?', inspectionId, maxSeq);
    } catch (e) {
      // Un dossier refusé (droits, données invalides) n'empêche pas d'envoyer les autres ; il reste en file
      res.warnings.push(`Dossier ${inspectionId} non envoyé : ${message(e)}`);
    }
  }
}

/* ------------------------------------------------------------- Réception */

interface Cursor { ts: string; id: string }

async function pullTable(db: SQLiteDatabase, sb: SupabaseClient, t: TableName, res: SyncResult, sent: Map<string, string | null>): Promise<void> {
  const raw = await getState(db, `cursor:${t}`);
  let cursor: Cursor | null = raw ? (JSON.parse(raw) as Cursor) : null;
  for (;;) {
    let q = sb.from(t).select('*').order('server_updated_at', { ascending: true }).order('id', { ascending: true }).limit(PAGE);
    if (cursor) q = q.or(`server_updated_at.gt."${cursor.ts}",and(server_updated_at.eq."${cursor.ts}",id.gt."${cursor.id}")`);
    const { data, error } = await q;
    if (error) throw error;
    const rows = (data ?? []) as Record<string, unknown>[];
    if (!rows.length) break;

    const pending = await pendingRowIds(db);
    const upserts: Row[] = [];
    const deletes: string[] = [];
    for (const r of rows) {
      const id = String(r.id);
      const inspectionId = t === 'inspections' ? id : String(r.inspection_id);
      if (r.deleted_at) {
        if (t === 'inspections') {
          if (await hasInspection(db, id)) {
            await deleteInspectionPhotos(db, id);
            await deleteLocalInspection(db, id);
            res.removed.add(id);
          }
        } else if (!pending.has(key(t, id))) {
          deletes.push(id);
          res.touched.add(inspectionId);
        }
        continue;
      }
      // Écho de ce que cet appareil vient d'envoyer : rien de neuf
      if (sent.has(key(t, id)) && sent.get(key(t, id)) === ((r.row_updated_at as string | null) ?? null)) continue;
      // Modifiée ici entre-temps : la version de l'appareil partira au prochain envoi
      if (pending.has(key(t, id))) continue;
      if (t !== 'inspections' && !(await hasInspection(db, inspectionId))) continue;
      upserts.push(fromServer(t, r));
      res.touched.add(inspectionId);
    }
    if (upserts.length) await applyRemoteRows(db, t, upserts);
    if (deletes.length) await deleteLocalRows(db, t, deletes);
    res.pulled += upserts.length + deletes.length;

    const last = rows[rows.length - 1];
    cursor = { ts: String(last.server_updated_at), id: String(last.id) };
    await setState(db, `cursor:${t}`, JSON.stringify(cursor));
    if (rows.length < PAGE) break;
  }
}

/**
 * Dossiers qui ne sont plus visibles pour ce compte (affectation retirée par le responsable, droits changés) :
 * on les retire de l'appareil. Un dossier qui a encore des modifications en attente d'envoi est gardé.
 */
async function prune(db: SQLiteDatabase, sb: SupabaseClient, res: SyncResult): Promise<void> {
  const visible = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('inspections').select('id').is('deleted_at', null).order('id').range(from, from + 999);
    if (error) return; // pas de liste fiable : on ne retire rien
    (data ?? []).forEach((r: { id: string }) => visible.add(r.id));
    if (!data || data.length < 1000) break;
  }
  const pending = new Set((await pendingOutbox(db)).map((i) => i.inspectionId));
  for (const id of await localSharedInspectionIds(db)) {
    if (visible.has(id) || pending.has(id)) continue;
    await deleteInspectionPhotos(db, id);
    await deleteLocalInspection(db, id);
    res.removed.add(id);
  }
}

/* ---------------------------------------------------------------- Photos */

async function pushPhotos(db: SQLiteDatabase, sb: SupabaseClient, res: SyncResult): Promise<void> {
  for (const meta of await unsyncedPhotos(db)) {
    try {
      const content = await photoBytes(meta, db);
      if (!content) continue;
      const path = `${meta.inspectionId}/${meta.fileName}`;
      const body = content.bytes.buffer.slice(content.bytes.byteOffset, content.bytes.byteOffset + content.bytes.byteLength) as ArrayBuffer;
      const up = await sb.storage.from(PHOTO_BUCKET).upload(path, body, { contentType: content.contentType, upsert: true });
      if (up.error) throw up.error;
      const { error } = await sb.from('photos').upsert({
        id: meta.id, inspection_id: meta.inspectionId, file_name: meta.fileName, original_name: meta.originalName,
        width: meta.width, height: meta.height, created_at: meta.createdAt, storage_path: path, deleted_at: null,
      }, { onConflict: 'id' });
      if (error) throw error;
      await markPhotoSynced(db, meta.id);
      res.photosUp++;
    } catch (e) {
      res.warnings.push(`Photo ${meta.id} non envoyée : ${message(e)}`);
    }
  }
}

async function pullPhotos(db: SQLiteDatabase, sb: SupabaseClient, res: SyncResult): Promise<Set<string>> {
  const got = new Set<string>();
  const refs = await referencedPhotoIds(db);
  const have = await localPhotoIds(db);
  const missing = [...refs.keys()].filter((id) => !have.has(id));
  for (let k = 0; k < missing.length; k += 100) {
    const { data, error } = await sb.from('photos').select('*').in('id', missing.slice(k, k + 100)).is('deleted_at', null);
    if (error) throw error;
    for (const p of (data ?? []) as Record<string, unknown>[]) {
      if (!p.storage_path) continue;
      try {
        const signed = await sb.storage.from(PHOTO_BUCKET).createSignedUrl(String(p.storage_path), 300);
        if (signed.error || !signed.data) throw signed.error ?? new Error('adresse refusée');
        const meta: PhotoMeta = {
          id: String(p.id), inspectionId: String(p.inspection_id), fileName: String(p.file_name), originalName: String(p.original_name ?? ''),
          width: (p.width as number | null) ?? null, height: (p.height as number | null) ?? null, createdAt: String(p.created_at),
        };
        await downloadPhoto(db, meta, signed.data.signedUrl);
        got.add(meta.inspectionId);
        res.photosDown++;
      } catch (e) {
        res.warnings.push(`Photo ${String(p.id)} non reçue : ${message(e)}`);
      }
    }
  }
  return got;
}

/* --------------------------------------------------------------- Passage */

/**
 * Un passage complet. `userId` : compte connecté. Au premier passage d'un compte sur cet appareil, les curseurs
 * repartent de zéro ; au tout premier passage de l'appareil, ses dossiers existants sont mis en file d'envoi.
 */
export async function runSync(db: SQLiteDatabase, sb: SupabaseClient, userId: string, opts: { prune?: boolean } = {}): Promise<SyncResult> {
  const res: SyncResult = { pushed: 0, pulled: 0, photosUp: 0, photosDown: 0, renumbered: 0, touched: new Set(), removed: new Set(), warnings: [] };

  const lastUser = await getState(db, 'user');
  if (lastUser !== userId) {
    const seeded = await getState(db, 'seeded');
    await clearState(db);
    await setState(db, 'user', userId);
    if (!seeded) await enqueueAllLocal(db);
    await setState(db, 'seeded', '1');
  }

  const sent = new Map<string, string | null>();
  await push(db, sb, res, sent);
  for (const t of SYNC_TABLES) await pullTable(db, sb, t, res, sent);

  // Constats arrivés d'ailleurs : deux appareils ont pu prendre le même numéro
  for (const id of res.touched) res.renumbered += await fixNumberCollisions(db, id);
  if (res.renumbered) await push(db, sb, res, sent);
  if (opts.prune) await prune(db, sb, res);

  await pushPhotos(db, sb, res);
  for (const id of await pullPhotos(db, sb, res)) res.touched.add(id);
  return res;
}
