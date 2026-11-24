/** Ouverture et migration de la base locale. */
import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import { setIdGenerator } from '../domain/utils';
import { MIGRATIONS } from './schema';

export const DATABASE_NAME = 'phiainspect.db';

/** Appelée une fois au démarrage par <SQLiteProvider onInit={…}> */
export async function initDatabase(db: SQLiteDatabase): Promise<void> {
  setIdGenerator(randomUUID);
  await db.execAsync('PRAGMA journal_mode = WAL;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    const sql = MIGRATIONS[version];
    await db.withTransactionAsync(async () => {
      await db.execAsync(sql);
    });
    version++;
    // PRAGMA n'accepte pas de paramètre lié : la valeur est un entier calculé ici
    await db.execAsync(`PRAGMA user_version = ${version}`);
  }
}
