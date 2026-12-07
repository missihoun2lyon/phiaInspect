/**
 * Accès SQLite aux dossiers. Le reste de l'application ne connaît que des objets du domaine :
 * aucune requête SQL en dehors de ce fichier (et de photos.ts pour la table des photos).
 */
import type { SQLiteDatabase } from 'expo-sqlite';
import type { Inspection, InspectionSummary } from '../domain/types';
import { nowISO } from '../domain/utils';
import { CHILD_TABLES, TABLES, assemble, diffRows, emptySignatures, toRows, type Row, type RowDiff, type RowSet, type Signatures, type TableName } from './rows';

export async function listInspections(db: SQLiteDatabase): Promise<InspectionSummary[]> {
  const rows = await db.getAllAsync<{
    id: string; client_name: string; site_name: string; date: string; ref: string; is_demo: number; updated_at: string; findings_count: number;
  }>(
    `SELECT i.id, i.client_name, i.site_name, i.date, i.ref, i.is_demo, i.updated_at,
       (SELECT COUNT(*) FROM findings f WHERE f.inspection_id = i.id) AS findings_count
     FROM inspections i ORDER BY i.updated_at DESC`,
  );
  return rows.map((r) => ({
    id: r.id, clientName: r.client_name, siteName: r.site_name, date: r.date, ref: r.ref, isDemo: r.is_demo === 1,
    findingsCount: r.findings_count, updatedAt: r.updated_at,
  }));
}

async function readRows(db: SQLiteDatabase, inspectionId: string): Promise<RowSet> {
  const out = {} as RowSet;
  out.inspections = await db.getAllAsync<Row>('SELECT * FROM inspections WHERE id = ?', inspectionId);
  for (const t of CHILD_TABLES) {
    out[t] = await db.getAllAsync<Row>(`SELECT * FROM ${TABLES[t].name} WHERE inspection_id = ?`, inspectionId);
  }
  return out;
}

/** Charge un dossier complet et les empreintes de ses lignes (point de départ des enregistrements suivants). */
export async function loadInspection(db: SQLiteDatabase, inspectionId: string): Promise<{ inspection: Inspection; signatures: Signatures } | null> {
  const rows = await readRows(db, inspectionId);
  if (!rows.inspections.length) return null;
  const inspection = assemble(rows);
  // Les empreintes sont recalculées à partir du dossier reconstruit : mêmes colonnes, même ordre que toRows
  const signatures = diffRows(toRows(inspection), emptySignatures()).next;
  return { inspection, signatures };
}

function upsertSql(table: TableName): string {
  const cols = [...TABLES[table].columns, 'row_updated_at'];
  const updates = cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ');
  return `INSERT INTO ${TABLES[table].name} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})
    ON CONFLICT(id) DO UPDATE SET ${updates}`;
}

async function applyDiff(db: SQLiteDatabase, inspectionId: string, diff: RowDiff): Promise<void> {
  const stamp = nowISO();
  await db.withTransactionAsync(async () => {
    for (const t of Object.keys(diff.upserts) as TableName[]) {
      const rows = diff.upserts[t] ?? [];
      if (!rows.length) continue;
      const stmt = await db.prepareAsync(upsertSql(t));
      try {
        for (const row of rows) {
          await stmt.executeAsync([...TABLES[t].columns.map((c) => row[c] ?? null), stamp]);
        }
      } finally {
        await stmt.finalizeAsync();
      }
    }
    // Une ligne supprimée puis rendue par « Annuler » n'est plus supprimée : on retire sa trace de suppression,
    // sinon la synchronisation l'effacerait plus tard sur les autres appareils
    const inserted = Object.entries(diff.inserted).flatMap(([t, ids]) => (ids ?? []).map((id) => `${t}|${id}`));
    if (inserted.length) {
      const dead = await db.getAllAsync<{ table_name: string; row_id: string }>('SELECT table_name, row_id FROM tombstones WHERE inspection_id = ?', inspectionId);
      const back = new Set(inserted);
      for (const d of dead) {
        if (back.has(`${d.table_name}|${d.row_id}`)) await db.runAsync('DELETE FROM tombstones WHERE table_name = ? AND row_id = ?', d.table_name, d.row_id);
      }
    }
    for (const t of Object.keys(diff.deletes) as TableName[]) {
      for (const id of diff.deletes[t] ?? []) {
        await db.runAsync(`DELETE FROM ${TABLES[t].name} WHERE id = ?`, id);
        await db.runAsync(
          'INSERT OR REPLACE INTO tombstones (table_name, row_id, inspection_id, deleted_at) VALUES (?, ?, ?, ?)',
          t, id, inspectionId, stamp,
        );
      }
    }
  });
}

/**
 * Enregistre un dossier : seules les lignes modifiées depuis `previous` sont écrites.
 * Renvoie les nouvelles empreintes à conserver pour l'enregistrement suivant.
 */
export async function saveInspection(db: SQLiteDatabase, insp: Inspection, previous: Signatures): Promise<{ signatures: Signatures; written: number }> {
  const diff = diffRows(toRows(insp), previous);
  if (diff.count) await applyDiff(db, insp.id, diff);
  return { signatures: diff.next, written: diff.count };
}

/** Enregistre un dossier entier (création, import) en remplaçant une éventuelle version existante. */
export async function insertInspection(db: SQLiteDatabase, insp: Inspection): Promise<Signatures> {
  await deleteInspectionRows(db, insp.id, false);
  const { signatures } = await saveInspection(db, insp, emptySignatures());
  return signatures;
}

async function deleteInspectionRows(db: SQLiteDatabase, inspectionId: string, tombstone: boolean): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const t of CHILD_TABLES) await db.runAsync(`DELETE FROM ${TABLES[t].name} WHERE inspection_id = ?`, inspectionId);
    await db.runAsync('DELETE FROM inspections WHERE id = ?', inspectionId);
    if (tombstone) {
      await db.runAsync(
        'INSERT OR REPLACE INTO tombstones (table_name, row_id, inspection_id, deleted_at) VALUES (?, ?, ?, ?)',
        'inspections', inspectionId, inspectionId, nowISO(),
      );
    }
  });
}

/** Supprime le dossier et ses lignes. Les fichiers photo sont effacés par photos.ts. */
export async function deleteInspection(db: SQLiteDatabase, inspectionId: string): Promise<void> {
  await deleteInspectionRows(db, inspectionId, true);
}
