/**
 * État du dossier ouvert.
 *
 * Principe : l'écran appelle `mutate(brouillon => …)` avec une fonction du domaine ; Immer produit un nouvel
 * état (les objets non modifiés sont conservés tels quels), React se met à jour, et l'enregistrement en base
 * part en arrière-plan. Seules les lignes réellement modifiées sont écrites (voir data/rows.ts → diffRows).
 */
import { freeze, produce } from 'immer';
import type { SQLiteDatabase } from 'expo-sqlite';
import { create } from 'zustand';
import { describeChange, isUndoable, MAX_UNDO, restoredState } from '../domain/history';
import { usedPhotoIds } from '../domain/inspection';
import type { Inspection, SeverityId } from '../domain/types';
import { nowISO } from '../domain/utils';
import { deletePhotos, importPhoto, listPhotos, purgeOrphanPhotos } from '../data/photos';
import { loadInspection, saveInspection } from '../data/repository';
import { emptySignatures, type Signatures } from '../data/rows';

const SAVE_DELAY_MS = 250;

export interface FindingFilters {
  q: string;
  component: string;
  severity: SeverityId | '';
  action: string;
}
export const emptyFilters = (): FindingFilters => ({ q: '', component: '', severity: '', action: '' });

interface DossierState {
  db: SQLiteDatabase | null;
  inspection: Inspection | null;
  /** URI locale de chaque photo du dossier */
  photoUris: Record<string, string>;
  status: 'idle' | 'loading' | 'ready' | 'missing';
  saveError: string | null;
  /** Interface : plusieurs niveaux sélectionnables à la fois */
  multiLevel: boolean;
  /** Interface : plusieurs travées sélectionnables à la fois */
  multiPos: boolean;
  filters: FindingFilters;
  /** États précédents (le plus récent à la fin), avec ce que la modification suivante a changé */
  undoStack: { state: Inspection; label: string }[];
  /** États annulés, à rétablir (le plus récent à la fin) */
  redoStack: { state: Inspection; label: string }[];

  open: (db: SQLiteDatabase, id: string) => Promise<void>;
  /** Relit le dossier ouvert depuis la base (changements reçus d'un autre appareil). Vide l'historique d'annulation. */
  reload: () => Promise<void>;
  close: () => Promise<void>;
  mutate: (recipe: (draft: Inspection) => void) => void;
  /** Annule la dernière modification ; renvoie ce qui a été annulé, ou null s'il n'y avait rien */
  undo: () => string | null;
  redo: () => string | null;
  flush: () => Promise<void>;
  addPhoto: (sourceUri: string, originalName?: string) => Promise<string>;
  discardPhotos: (ids: readonly string[]) => Promise<void>;
  setMultiLevel: (on: boolean) => void;
  setMultiPos: (on: boolean) => void;
  setFilters: (f: Partial<FindingFilters>) => void;
}

let signatures: Signatures = emptySignatures();
let timer: ReturnType<typeof setTimeout> | null = null;
let queue: Promise<void> = Promise.resolve();
/** Identifiant du dernier dossier demandé : une ouverture plus ancienne qui se termine après est ignorée */
let requested: string | null = null;

/** Appelé après chaque enregistrement réussi : la synchronisation s'y abonne (sans dépendance circulaire) */
let afterSave: (() => void) | null = null;
export function onDossierSaved(cb: (() => void) | null): void {
  afterSave = cb;
}

export const useDossierStore = create<DossierState>((set, get) => {
  /** Enregistre l'état courant ; les enregistrements sont mis en file pour ne jamais se chevaucher. */
  const persist = (): Promise<void> => {
    queue = queue.then(async () => {
      const { db, inspection } = get();
      if (!db || !inspection) return;
      try {
        const res = await saveInspection(db, inspection, signatures);
        signatures = res.signatures;
        if (get().saveError) set({ saveError: null });
        if (res.written) afterSave?.();
      } catch (e) {
        set({ saveError: e instanceof Error ? e.message : String(e) });
      }
    });
    return queue;
  };

  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void persist();
    }, SAVE_DELAY_MS);
  };

  return {
    db: null,
    inspection: null,
    photoUris: {},
    status: 'idle',
    saveError: null,
    multiLevel: false,
    multiPos: false,
    filters: emptyFilters(),
    undoStack: [],
    redoStack: [],

    async open(db, id) {
      requested = id;
      if (get().inspection?.id === id && get().status === 'ready') return;
      await get().flush();
      set({ status: 'loading', db, inspection: null, photoUris: {}, filters: emptyFilters(), undoStack: [], redoStack: [] });
      const loaded = await loadInspection(db, id);
      if (requested !== id) return;
      if (!loaded) {
        set({ status: 'missing' });
        return;
      }
      signatures = loaded.signatures;
      await purgeOrphanPhotos(db, id, usedPhotoIds(loaded.inspection));
      const photos = await listPhotos(db, id);
      if (requested !== id) return;
      set({
        inspection: freeze(loaded.inspection, true),
        photoUris: Object.fromEntries(photos.map((p) => [p.id, p.uri])),
        status: 'ready',
      });
    },

    async reload() {
      const { db, inspection } = get();
      if (!db || !inspection) return;
      for (let attempt = 0; attempt < 2; attempt++) {
        await get().flush();
        const before = get().inspection;
        const loaded = await loadInspection(db, inspection.id);
        if (!loaded) {
          set({ status: 'missing', inspection: null, undoStack: [], redoStack: [] });
          return;
        }
        // Une modification faite pendant la lecture : on recommence pour ne pas la perdre
        if (get().inspection !== before) continue;
        signatures = loaded.signatures;
        const photos = await listPhotos(db, inspection.id);
        set({
          inspection: freeze(loaded.inspection, true),
          photoUris: Object.fromEntries(photos.map((p) => [p.id, p.uri])),
          undoStack: [],
          redoStack: [],
        });
        return;
      }
    },

    async close() {
      await get().flush();
      signatures = emptySignatures();
      requested = null;
      set({ inspection: null, photoUris: {}, status: 'idle', undoStack: [], redoStack: [] });
    },

    mutate(recipe) {
      const current = get().inspection;
      if (!current) return;
      const next = produce(current, (draft) => {
        recipe(draft);
        draft.updatedAt = nowISO();
      });
      if (next === current) return;
      if (isUndoable(current, next)) {
        const undoStack = get().undoStack.concat({ state: current, label: describeChange(current, next) }).slice(-MAX_UNDO);
        set({ inspection: next, undoStack, redoStack: [] });
      } else {
        set({ inspection: next });
      }
      schedule();
    },

    undo() {
      const { inspection: current, undoStack, redoStack } = get();
      const step = undoStack[undoStack.length - 1];
      if (!current || !step) return null;
      set({
        inspection: restoredState(step.state, current),
        undoStack: undoStack.slice(0, -1),
        redoStack: redoStack.concat({ state: current, label: step.label }),
      });
      schedule();
      return step.label;
    },

    redo() {
      const { inspection: current, undoStack, redoStack } = get();
      const step = redoStack[redoStack.length - 1];
      if (!current || !step) return null;
      set({
        inspection: restoredState(step.state, current),
        redoStack: redoStack.slice(0, -1),
        undoStack: undoStack.concat({ state: current, label: step.label }),
      });
      schedule();
      return step.label;
    },

    async flush() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        await persist();
      }
      await queue;
    },

    async addPhoto(sourceUri, originalName) {
      const { db, inspection } = get();
      if (!db || !inspection) throw new Error('Aucun dossier ouvert');
      const rec = await importPhoto(db, inspection.id, sourceUri, originalName);
      set({ photoUris: { ...get().photoUris, [rec.id]: rec.uri } });
      return rec.id;
    },

    async discardPhotos(requested) {
      const { db, inspection, undoStack, redoStack } = get();
      // Une photo partagée par plusieurs constats (même défaut sur plusieurs travées) n'est effacée qu'une fois plus utilisée.
      // Une photo encore présente dans un état qu'on peut annuler est gardée : « Annuler » doit rendre le constat avec ses photos.
      // Celles qui ne servent plus du tout sont effacées à la prochaine ouverture du dossier.
      const used = new Set<string>();
      for (const s of [inspection, ...undoStack.map((x) => x.state), ...redoStack.map((x) => x.state)]) {
        if (s) usedPhotoIds(s).forEach((id) => used.add(id));
      }
      const ids = requested.filter((id) => !used.has(id));
      if (!db || !ids.length) return;
      await get().flush();
      await deletePhotos(db, ids);
      const uris = { ...get().photoUris };
      ids.forEach((id) => delete uris[id]);
      set({ photoUris: uris });
    },

    setMultiLevel(on) {
      set({ multiLevel: on });
    },

    setMultiPos(on) {
      set({ multiPos: on });
    },

    setFilters(f) {
      set({ filters: { ...get().filters, ...f } });
    },
  };
});

/** Dossier ouvert ; à utiliser dans les écrans d'un dossier, qui ne s'affichent qu'une fois le chargement terminé. */
export function useInspection(): Inspection {
  const insp = useDossierStore((s) => s.inspection);
  if (!insp) throw new Error('Aucun dossier ouvert');
  return insp;
}
