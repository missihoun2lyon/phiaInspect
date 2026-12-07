/**
 * Accès SQLite aux dossiers. Le reste de l'application ne connaît que des objets du domaine :
 * aucune requête SQL en dehors de ce fichier, de photos.ts (table des photos) et de syncRepository.ts
 * (file d'envoi et curseurs de la synchronisation).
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

/**
 * L'en-tête d'un dossier a-t-il changé pour les autres ? On compare à la ligne en base, sans la sélection
 * (propre à chaque appareil) ni la date de mise à jour : toucher une case ne déclenche aucun envoi.
 */
async function headerChanged(db: SQLiteDatabase, row: Row): Promise<boolean> {
  const before = await db.getFirstAsync<Row>('SELECT * FROM inspections WHERE id = ?', String(row.id));
  if (!before) return true;
  return TABLES.inspections.columns.some((c) => c !== 'selection' && c !== 'updated_at' && (before[c] ?? null) !== (row[c] ?? null));
}

const enqueueSql = 'INSERT INTO outbox (table_name, row_id, inspection_id, op) VALUES (?, ?, ?, ?)';

async function applyDiff(db: SQLiteDatabase, inspectionId: string, diff: RowDiff, share: boolean): Promise<void> {
  const stamp = nowISO();
  await db.withTransactionAsync(async () => {
    // File d'envoi vers le serveur (les dossiers de démonstration restent sur l'appareil)
    if (share) {
      for (const t of Object.keys(diff.upserts) as TableName[]) {
        for (const row of diff.upserts[t] ?? []) {
          if (t === 'inspections' && !(await headerChanged(db, row))) continue;
          await db.runAsync(enqueueSql, t, String(row.id), inspectionId, 'upsert');
        }
      }
      for (const t of Object.keys(diff.deletes) as TableName[]) {
        for (const id of diff.deletes[t] ?? []) await db.runAsync(enqueueSql, t, id, inspectionId, 'delete');
      }
    }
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
  if (diff.count) await applyDiff(db, insp.id, diff, !insp.isDemo);
  return { signatures: diff.next, written: diff.count };
}

/** Enregistre un dossier entier (création, import) en remplaçant une éventuelle version existante. */
export async function insertInspection(db: SQLiteDatabase, insp: Inspection): Promise<Signatures> {
  await deleteInspectionRows(db, insp.id, false);
  const { signatures } = await saveInspection(db, insp, emptySignatures());
  return signatures;
}

async function deleteInspectionRows(db: SQLiteDatabase, inspectionId: string, tombstone: boolean): Promise<void> {
  const head = await db.getFirstAsync<{ is_demo: number }>('SELECT is_demo FROM inspections WHERE id = ?', inspectionId);
  await db.withTransactionAsync(async () => {
    // Ce qui attendait d'être envoyé pour ce dossier n'a plus lieu d'être ; la suppression, elle, est envoyée
    await db.runAsync('DELETE FROM outbox WHERE inspection_id = ?', inspectionId);
    if (tombstone && head && !head.is_demo) await db.runAsync(enqueueSql, 'inspections', inspectionId, inspectionId, 'delete');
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

/**
 * Déconnexion : l'appareil oublie tous les dossiers (ils restent en ligne et reviennent à la prochaine connexion).
 * Les fichiers photo sont effacés par photos.ts (deleteAllPhotos).
 */
export async function wipeLocalData(db: SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const t of CHILD_TABLES) await db.runAsync(`DELETE FROM ${TABLES[t].name}`);
    await db.runAsync('DELETE FROM inspections');
    await db.runAsync('DELETE FROM tombstones');
    await db.runAsync('DELETE FROM outbox');
    await db.runAsync('DELETE FROM sync_state');
  });
}
