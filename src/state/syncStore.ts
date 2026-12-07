/**
 * Quand synchroniser, et ce qu'on en montre à l'écran.
 *
 * Déclencheurs : connexion, ouverture de l'application, retour au premier plan, quelques secondes après
 * chaque enregistrement, bouton « Synchroniser ». Jamais deux passages en même temps.
 */
import type { SQLiteDatabase } from 'expo-sqlite';
import { create } from 'zustand';
import { deleteAllPhotos } from '../data/photos';
import { wipeLocalData } from '../data/repository';
import { pendingCount } from '../data/syncRepository';
import { supabase } from '../sync/client';
import { runSync, type SyncResult } from '../sync/engine';
import { useAuthStore } from './authStore';
import { onDossierSaved, useDossierStore } from './dossierStore';

const AFTER_SAVE_DELAY_MS = 4000;

interface SyncState {
  db: SQLiteDatabase | null;
  running: boolean;
  /** Date ISO du dernier passage réussi */
  lastSyncAt: string | null;
  /** Modifications de cet appareil pas encore envoyées */
  pending: number;
  /** Dernier échec (réseau coupé, serveur indisponible…) */
  error: string | null;
  warnings: string[];
  /** Incrémenté quand des dossiers ont changé : l'accueil relit sa liste */
  revision: number;
  attach: (db: SQLiteDatabase) => void;
  request: (delayMs?: number) => void;
  syncNow: () => Promise<SyncResult | null>;
  refreshPending: () => Promise<void>;
  /** Avant déconnexion : dernier envoi ; renvoie le nombre de modifications qui n'ont pas pu partir */
  flushBeforeSignOut: () => Promise<number>;
  /** Après déconnexion : l'appareil oublie dossiers et photos */
  wipe: () => Promise<void>;
}

let timer: ReturnType<typeof setTimeout> | null = null;
let again = false;

function readable(e: unknown): string {
  const msg = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  if (/network|fetch|timeout|offline/i.test(msg)) return 'Pas de connexion : les modifications partiront au retour du réseau.';
  return msg;
}

export const useSyncStore = create<SyncState>((set, get) => ({
  db: null,
  running: false,
  lastSyncAt: null,
  pending: 0,
  error: null,
  warnings: [],
  revision: 0,

  attach(db) {
    if (get().db === db) return;
    set({ db });
    onDossierSaved(() => {
      void get().refreshPending();
      get().request(AFTER_SAVE_DELAY_MS);
    });
    void get().refreshPending();
  },

  request(delayMs = 0) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void get().syncNow();
    }, delayMs);
  },

  async syncNow() {
    const { db, running } = get();
    const userId = useAuthStore.getState().userId;
    if (!db || !userId) return null;
    if (running) {
      again = true;
      return null;
    }
    set({ running: true });
    try {
      // Les dernières saisies d'abord en base, pour qu'elles partent dans ce passage
      await useDossierStore.getState().flush();
      const role = useAuthStore.getState().profile?.role;
      // Retirer les dossiers devenus invisibles seulement quand le rôle est connu et donne accès à l'équipe
      const res = await runSync(db, supabase, userId, { prune: role === 'responsable' || role === 'inspecteur' });
      set({ lastSyncAt: new Date().toISOString(), error: null, warnings: res.warnings });
      const open = useDossierStore.getState().inspection;
      if (open && (res.touched.has(open.id) || res.removed.has(open.id) || res.renumbered)) {
        await useDossierStore.getState().reload();
      }
      if (res.pulled || res.touched.size || res.removed.size || res.photosDown) set({ revision: get().revision + 1 });
      return res;
    } catch (e) {
      set({ error: readable(e) });
      return null;
    } finally {
      set({ running: false });
      await get().refreshPending();
      if (again) {
        again = false;
        get().request(1000);
      }
    }
  },

  async flushBeforeSignOut() {
    if (get().pending || useDossierStore.getState().inspection) await get().syncNow();
    await get().refreshPending();
    return get().pending;
  },

  async wipe() {
    const db = get().db;
    if (timer) { clearTimeout(timer); timer = null; }
    await useDossierStore.getState().close();
    if (db) {
      await deleteAllPhotos(db);
      await wipeLocalData(db);
    }
    set({ lastSyncAt: null, pending: 0, error: null, warnings: [], revision: get().revision + 1 });
  },

  async refreshPending() {
    const db = get().db;
    if (db) set({ pending: await pendingCount(db) });
  },
}));
