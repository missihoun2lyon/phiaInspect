/**
 * Synchronisation de bout en bout entre deux appareils, sans réseau :
 * deux bases SQLite réelles (node:sqlite) et un faux serveur qui imite PostgREST et le déclencheur server_updated_at.
 */
import { produce } from 'immer';
import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MIGRATIONS } from '../../data/schema';
import { insertInspection, loadInspection, saveInspection, deleteInspection, listInspections } from '../../data/repository';
import { addFindings, newDraft, removeFinding } from '../../domain/findings';
import { addPosition, createInspection } from '../../domain/inspection';
import type { Inspection } from '../../domain/types';
import { runSync } from '../engine';

jest.mock('../client', () => ({ PHOTO_BUCKET: 'photos' }));
jest.mock('../../data/photos', () => ({
  deleteInspectionPhotos: jest.fn(async () => undefined),
  unsyncedPhotos: jest.fn(async () => []),
  localPhotoIds: jest.fn(async () => new Set<string>()),
  markPhotoSynced: jest.fn(),
  photoBytes: jest.fn(),
  downloadPhoto: jest.fn(),
}));

/* ------------------------------------------------------------ Base d'un appareil */

function device(): SQLiteDatabase {
  const d = new DatabaseSync(':memory:');
  const clean = (p: unknown[]) => p.flat().map((v) => (v === undefined ? null : v)) as (string | number | null)[];
  const db = {
    getAllAsync: async (sql: string, ...p: unknown[]) => d.prepare(sql).all(...clean(p)),
    getFirstAsync: async (sql: string, ...p: unknown[]) => d.prepare(sql).get(...clean(p)) ?? null,
    runAsync: async (sql: string, ...p: unknown[]) => d.prepare(sql).run(...clean(p)),
    execAsync: async (sql: string) => d.exec(sql),
    withTransactionAsync: async (fn: () => Promise<void>) => {
      d.exec('BEGIN');
      try { await fn(); d.exec('COMMIT'); } catch (e) { d.exec('ROLLBACK'); throw e; }
    },
    prepareAsync: async (sql: string) => {
      const st = d.prepare(sql);
      return { executeAsync: async (params: unknown[]) => st.run(...clean(params)), finalizeAsync: async () => undefined };
    },
  };
  MIGRATIONS.forEach((m) => d.exec(m));
  return db as unknown as SQLiteDatabase;
}

/* -------------------------------------------------------------- Faux serveur */

type R = Record<string, unknown>;
function server() {
  const tables = new Map<string, Map<string, R>>();
  /** Dossiers que les règles d'accès cachent au compte qui lit (affectation retirée…) */
  const hidden = new Set<string>();
  let clock = 0;
  const tick = () => new Date(Date.UTC(2026, 0, 1) + ++clock * 1000).toISOString().replace('Z', '+00:00');
  const table = (t: string) => tables.get(t) ?? tables.set(t, new Map()).get(t)!;

  const client = {
    from(t: string) {
      const rows = table(t);
      return {
        upsert: async (list: R[]) => {
          const ts = tick(); // un appel = une transaction = un même horodatage, comme now() dans PostgreSQL
          list.forEach((r) => rows.set(String(r.id), { ...(rows.get(String(r.id)) ?? {}), ...r, server_updated_at: ts }));
          return { error: null };
        },
        update: (patch: R) => {
          const apply = (ids: string[]) => {
            const ts = tick();
            ids.forEach((id) => { const r = rows.get(id); if (r) rows.set(id, { ...r, ...patch, server_updated_at: ts }); });
            return { error: null };
          };
          return { eq: async (_c: string, v: string) => apply([v]), in: async (_c: string, v: string[]) => apply(v) };
        },
        select: () => {
          let cursor: { ts: string; id: string } | null = null;
          let limit = Infinity;
          let ids: string[] | null = null;
          let from = 0;
          const q = {
            order: () => q,
            limit: (n: number) => { limit = n; return q; },
            range: (a: number, b: number) => { from = a; limit = b - a + 1; return q; },
            or: (f: string) => {
              const m = f.match(/^server_updated_at\.gt\."([^"]+)",and\(server_updated_at\.eq\."[^"]+",id\.gt\."([^"]+)"\)$/);
              if (!m) throw new Error(`filtre inattendu : ${f}`);
              cursor = { ts: m[1], id: m[2] };
              return q;
            },
            in: (_c: string, v: string[]) => { ids = v; return q; },
            is: () => q,
            then: (resolve: (v: { data: R[]; error: null }) => void) => {
              let data = [...rows.values()].filter((r) => !hidden.has(String(t === 'inspections' ? r.id : r.inspection_id)));
              if (ids) data = data.filter((r) => ids!.includes(String(r.id)));
              data.sort((a, b) => String(a.server_updated_at).localeCompare(String(b.server_updated_at)) || String(a.id).localeCompare(String(b.id)));
              if (cursor) {
                const c = cursor;
                data = data.filter((r) => String(r.server_updated_at) > c.ts || (r.server_updated_at === c.ts && String(r.id) > c.id));
              }
              resolve({ data: data.slice(from, from + limit), error: null });
            },
          };
          return q;
        },
      };
    },
    storage: { from: () => ({}) },
  };
  return { client: client as unknown as SupabaseClient, tables, hidden };
}

/* ------------------------------------------------------------------ Outils */

async function edit(db: SQLiteDatabase, id: string, recipe: (d: Inspection) => void) {
  const loaded = (await loadInspection(db, id))!;
  const next = produce(loaded.inspection, recipe);
  await saveInspection(db, next, loaded.signatures);
  return next;
}

const addOne = (d: Inspection, component: string) => {
  const a = d.cells[0].aisles[0];
  d.last = { ...d.last, aisleId: a.id, posId: a.positions[0].id, posIds: [], levelIds: [d.levels[1].id] };
  addFindings(d, { ...newDraft(d)!, component, defect: 'Déformé' });
};

describe('synchronisation entre deux appareils', () => {
  test('création, constats simultanés, numéros, suppressions', async () => {
    const { client } = server();
    const A = device();
    const B = device();

    const insp = createInspection({ client: 'Client réel', aisleCounts: [1], nbLevels: 2 });
    addPosition(insp, insp.cells[0].aisles[0].id);
    await insertInspection(A, insp);

    // A envoie, B reçoit le dossier
    let r = await runSync(A, client, 'user-a');
    expect(r.pushed).toBeGreaterThan(0);
    r = await runSync(B, client, 'user-b');
    expect(r.pulled).toBeGreaterThan(0);
    const onB = (await loadInspection(B, insp.id))!.inspection;
    expect(onB.cells[0].aisles[0].positions).toHaveLength(1);
    expect(onB.client.name).toBe('Client réel');

    // Un second passage sans changement n'envoie ni ne reçoit rien
    r = await runSync(A, client, 'user-a');
    expect([r.pushed, r.pulled]).toEqual([0, 0]);

    // Chacun ajoute un constat hors ligne : les deux prennent le N°001
    await edit(A, insp.id, (d) => addOne(d, 'Lisse'));
    await edit(B, insp.id, (d) => addOne(d, 'Montant'));
    await runSync(A, client, 'user-a');
    r = await runSync(B, client, 'user-b');
    expect(r.renumbered).toBe(1);
    await runSync(A, client, 'user-a');
    const numsA = (await loadInspection(A, insp.id))!.inspection.findings.map((f) => `${f.num}:${f.component}`).sort();
    const numsB = (await loadInspection(B, insp.id))!.inspection.findings.map((f) => `${f.num}:${f.component}`).sort();
    expect(numsA).toEqual(['1:Lisse', '2:Montant']);
    expect(numsB).toEqual(numsA);
    // Le prochain constat de A prend le N°003
    const after = await edit(A, insp.id, (d) => addOne(d, 'Goupille de sécurité'));
    expect(Math.max(...after.findings.map((f) => f.num))).toBe(3);

    // La sélection (case touchée) reste propre à chaque appareil, et n'est même pas envoyée
    await edit(B, insp.id, (d) => { d.last.marker = 'B-ICI'; });
    expect(await B.getAllAsync('SELECT * FROM outbox')).toHaveLength(0);
    await runSync(A, client, 'user-a');
    await runSync(B, client, 'user-b');
    expect((await loadInspection(B, insp.id))!.inspection.last.marker).toBe('B-ICI');
    expect((await loadInspection(A, insp.id))!.inspection.last.marker).not.toBe('B-ICI');

    // Suppression d'un constat sur A : il disparaît sur B
    await edit(A, insp.id, (d) => { removeFinding(d, d.findings.find((f) => f.component === 'Lisse')!.id); });
    await runSync(A, client, 'user-a');
    await runSync(B, client, 'user-b');
    expect((await loadInspection(B, insp.id))!.inspection.findings.map((f) => f.component).sort()).toEqual(['Goupille de sécurité', 'Montant']);

    // Suppression du dossier sur B : il disparaît sur A
    await deleteInspection(B, insp.id);
    await runSync(B, client, 'user-b');
    r = await runSync(A, client, 'user-a');
    expect(r.removed.has(insp.id)).toBe(true);
    expect(await listInspections(A)).toHaveLength(0);
  });

  test('un gros envoi au même horodatage arrive en entier, page après page', async () => {
    const { client } = server();
    const A = device();
    const B = device();
    const insp = createInspection({ client: 'Gros site', aisleCounts: [1], nbLevels: 1 });
    for (let k = 0; k < 1200; k++) addPosition(insp, insp.cells[0].aisles[0].id);
    await insertInspection(A, insp);
    await runSync(A, client, 'user-a');
    await runSync(B, client, 'user-b');
    expect((await loadInspection(B, insp.id))!.inspection.cells[0].aisles[0].positions).toHaveLength(1200);
  });

  test('les dossiers de démonstration restent sur l’appareil', async () => {
    const { client, tables } = server();
    const A = device();
    const demo = createInspection({ client: 'Démo', aisleCounts: [1] });
    demo.isDemo = true;
    await insertInspection(A, demo);
    await runSync(A, client, 'user-a');
    expect(tables.get('inspections')?.size ?? 0).toBe(0);
  });

  test('un dossier qui n’est plus partagé avec ce compte quitte l’appareil, sauf modifications en attente', async () => {
    const { client, hidden } = server();
    const boss = device();
    const insp = device();
    const d = createInspection({ client: 'Partagé', aisleCounts: [1], nbLevels: 1 });
    addPosition(d, d.cells[0].aisles[0].id);
    await insertInspection(boss, d);
    await runSync(boss, client, 'resp');
    await runSync(insp, client, 'insp', { prune: true });
    expect(await listInspections(insp)).toHaveLength(1);

    // L'inspecteur modifie hors ligne, puis on lui retire l'accès : sa modification le protège tant qu'elle n'est pas partie
    await edit(insp, d.id, (x) => { x.client.name = 'Modifié'; });
    hidden.add(d.id);
    const blocked = { ...client, from: (t: string) => (t === 'inspections' || t === 'cells' ? { ...client.from(t), upsert: async () => ({ error: { message: 'refusé par les règles d’accès' } }) } : client.from(t)) } as unknown as SupabaseClient;
    let r = await runSync(insp, blocked, 'insp', { prune: true });
    expect(r.warnings.length).toBe(1);
    expect(await listInspections(insp)).toHaveLength(1);

    // Sans modification en attente, il est retiré
    await insp.runAsync('DELETE FROM outbox');
    r = await runSync(insp, client, 'insp', { prune: true });
    expect(r.removed.has(d.id)).toBe(true);
    expect(await listInspections(insp)).toHaveLength(0);
  });
});
