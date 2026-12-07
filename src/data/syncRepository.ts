/**
 * Requêtes SQLite de la synchronisation : file d'envoi (outbox), curseurs de réception (sync_state)
 * et écriture des lignes reçues du serveur.
 *
 * Les lignes reçues sont écrites directement, sans passer par la file d'envoi : sinon chaque réception
 * repartirait vers le serveur, qui la renverrait, et ainsi de suite.
 */
import type { SQLiteDatabase } from 'expo-sqlite';
import { CHILD_TABLES, TABLES, type Row, type TableName } from './rows';

export const SYNC_TABLES: TableName[] = ['inspections', ...CHILD_TABLES];

export interface OutboxItem {
  seq: number;
  table: TableName;
  rowId: string;
  inspectionId: string;
  op: 'upsert' | 'delete';
}

export async function getState(db: SQLiteDatabase, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM sync_state WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setState(db: SQLiteDatabase, key: string, value: string): Promise<void> {
  await db.runAsync('INSERT OR REPLACE INTO sync_state (key, value) VALUES (?, ?)', key, value);
}

export async function clearState(db: SQLiteDatabase): Promise<void> {
  await db.runAsync('DELETE FROM sync_state');
}

/** Modifications en attente d'envoi ; pour une même ligne, seule la dernière opération compte */
export async function pendingOutbox(db: SQLiteDatabase): Promise<OutboxItem[]> {
  const rows = await db.getAllAsync<{ seq: number; table_name: string; row_id: string; inspection_id: string; op: string }>(
    `SELECT o.seq, o.table_name, o.row_id, o.inspection_id, o.op FROM outbox o
     JOIN (SELECT table_name, row_id, MAX(seq) AS seq FROM outbox GROUP BY table_name, row_id) last
       ON last.table_name = o.table_name AND last.row_id = o.row_id AND last.seq = o.seq
     ORDER BY o.seq`,
  );
  return rows
    .filter((r) => (SYNC_TABLES as string[]).includes(r.table_name))
    .map((r) => ({ seq: r.seq, table: r.table_name as TableName, rowId: r.row_id, inspectionId: r.inspection_id, op: r.op === 'delete' ? 'delete' : 'upsert' }));
}

export async function pendingCount(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(DISTINCT table_name || row_id) AS n FROM outbox');
  return row?.n ?? 0;
}

/** Retire de la file ce qui a été envoyé ; une modification faite pendant l'envoi (numéro plus grand) reste en file */
export async function clearOutbox(db: SQLiteDatabase, upToSeq: number): Promise<void> {
  await db.runAsync('DELETE FROM outbox WHERE seq <= ?', upToSeq);
}

/** Lignes en attente d'envoi : on ne les écrase pas avec une version reçue plus ancienne */
export async function pendingRowIds(db: SQLiteDatabase): Promise<Set<string>> {
  const rows = await db.getAllAsync<{ table_name: string; row_id: string }>('SELECT DISTINCT table_name, row_id FROM outbox');
  return new Set(rows.map((r) => `${r.table_name}|${r.row_id}`));
}

/** Première connexion sur cet appareil : tous les dossiers réels partent vers le serveur */
export async function enqueueAllLocal(db: SQLiteDatabase): Promise<void> {
  const ids = (await db.getAllAsync<{ id: string }>('SELECT id FROM inspections WHERE is_demo = 0')).map((r) => r.id);
  await db.withTransactionAsync(async () => {
    for (const id of ids) {
      await db.runAsync("INSERT INTO outbox (table_name, row_id, inspection_id, op) VALUES ('inspections', ?, ?, 'upsert')", id, id);
      for (const t of CHILD_TABLES) {
        await db.runAsync(
          `INSERT INTO outbox (table_name, row_id, inspection_id, op) SELECT ?, id, inspection_id, 'upsert' FROM ${TABLES[t].name} WHERE inspection_id = ?`,
          t, id,
        );
      }
    }
  });
}

/** Lignes locales à envoyer, colonnes du serveur seulement */
export async function readLocalRows(db: SQLiteDatabase, table: TableName, ids: string[]): Promise<Row[]> {
  const out: Row[] = [];
  const cols = [...TABLES[table].columns, 'row_updated_at'];
  for (let i = 0; i < ids.length; i += 400) {
    const chunk = ids.slice(i, i + 400);
    const rows = await db.getAllAsync<Row>(
      `SELECT ${cols.join(', ')} FROM ${TABLES[table].name} WHERE id IN (${chunk.map(() => '?').join(', ')})`, ...chunk,
    );
    out.push(...rows);
  }
  return out;
}

/** Dossiers réels de l'appareil (hors démonstration) */
export async function localSharedInspectionIds(db: SQLiteDatabase): Promise<string[]> {
  return (await db.getAllAsync<{ id: string }>('SELECT id FROM inspections WHERE is_demo = 0')).map((r) => r.id);
}

export async function isDemo(db: SQLiteDatabase, inspectionId: string): Promise<boolean> {
  const row = await db.getFirstAsync<{ is_demo: number }>('SELECT is_demo FROM inspections WHERE id = ?', inspectionId);
  return !!row?.is_demo;
}

export async function hasInspection(db: SQLiteDatabase, inspectionId: string): Promise<boolean> {
  return !!(await db.getFirstAsync('SELECT 1 FROM inspections WHERE id = ?', inspectionId));
}

/**
 * Écrit des lignes reçues. L'en-tête d'un dossier garde la sélection de cet appareil
 * (la case touchée en dernier n'est pas partagée entre inspecteurs).
 */
export async function applyRemoteRows(db: SQLiteDatabase, table: TableName, rows: Row[]): Promise<void> {
  const cols = [...TABLES[table].columns, 'row_updated_at'];
  const updates = cols.filter((c) => c !== 'id' && !(table === 'inspections' && c === 'selection')).map((c) => `${c} = excluded.${c}`).join(', ');
  const sql = `INSERT INTO ${TABLES[table].name} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT(id) DO UPDATE SET ${updates}`;
  const stmt = await db.prepareAsync(sql);
  try {
    for (const row of rows) await stmt.executeAsync(cols.map((c) => (c === 'selection' && table === 'inspections' ? row[c] ?? '{}' : row[c] ?? null)));
  } finally {
    await stmt.finalizeAsync();
  }
}

export async function deleteLocalRows(db: SQLiteDatabase, table: TableName, ids: string[]): Promise<void> {
  for (const id of ids) await db.runAsync(`DELETE FROM ${TABLES[table].name} WHERE id = ?`, id);
}

/** Dossier supprimé sur un autre appareil : on l'efface ici aussi, sans rien renvoyer */
export async function deleteLocalInspection(db: SQLiteDatabase, inspectionId: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const t of CHILD_TABLES) await db.runAsync(`DELETE FROM ${TABLES[t].name} WHERE inspection_id = ?`, inspectionId);
    await db.runAsync('DELETE FROM inspections WHERE id = ?', inspectionId);
    await db.runAsync('DELETE FROM outbox WHERE inspection_id = ?', inspectionId);
  });
}

/**
 * Deux appareils ont pu donner le même numéro à deux constats différents d'un même dossier.
 * Le constat relevé en premier garde son numéro, l'autre prend le suivant libre. La règle donne le même
 * résultat sur tous les appareils, quel que soit celui qui s'en aperçoit.
 * Renvoie le nombre de constats renumérotés.
 */
export async function fixNumberCollisions(db: SQLiteDatabase, inspectionId: string): Promise<number> {
  const rows = await db.getAllAsync<{ id: string; num: number }>(
    'SELECT id, num FROM findings WHERE inspection_id = ? ORDER BY num, observed_at, id', inspectionId,
  );
  const byNum = new Map<number, string[]>();
  rows.forEach((r) => byNum.set(r.num, [...(byNum.get(r.num) ?? []), r.id]));
  let next = Math.max(0, ...rows.map((r) => r.num));
  const head = await db.getFirstAsync<{ seq: number }>('SELECT seq FROM inspections WHERE id = ?', inspectionId);
  next = Math.max(next, head?.seq ?? 0);
  let changed = 0;
  for (const ids of byNum.values()) {
    if (ids.length < 2) continue;
    const keep = ids[0];
    for (const id of ids) {
      if (id === keep) continue;
      next++;
      await db.runAsync('UPDATE findings SET num = ? WHERE id = ?', next, id);
      await db.runAsync("INSERT INTO outbox (table_name, row_id, inspection_id, op) VALUES ('findings', ?, ?, 'upsert')", id, inspectionId);
      changed++;
    }
  }
  if (head && next > head.seq) {
    await db.runAsync('UPDATE inspections SET seq = ? WHERE id = ?', next, inspectionId);
    await db.runAsync("INSERT INTO outbox (table_name, row_id, inspection_id, op) VALUES ('inspections', ?, ?, 'upsert')", inspectionId, inspectionId);
  }
  return changed;
}

/** Photos citées par les dossiers réels de l'appareil (constats et schéma de terminologie) */
export async function referencedPhotoIds(db: SQLiteDatabase): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const f = await db.getAllAsync<{ inspection_id: string; photo_ids: string }>(
    'SELECT f.inspection_id, f.photo_ids FROM findings f JOIN inspections i ON i.id = f.inspection_id WHERE i.is_demo = 0',
  );
  f.forEach((r) => {
    try { (JSON.parse(r.photo_ids) as string[]).forEach((id) => out.set(id, r.inspection_id)); } catch { /* ligne illisible : ignorée */ }
  });
  const reps = await db.getAllAsync<{ id: string; report: string }>('SELECT id, report FROM inspections WHERE is_demo = 0');
  reps.forEach((r) => {
    try { const id = (JSON.parse(r.report) as { termImageId?: string }).termImageId; if (id) out.set(id, r.id); } catch { /* idem */ }
  });
  return out;
}
