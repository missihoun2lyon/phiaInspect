/**
 * Compte connecté. La session est gardée sur l'appareil : on ne se reconnecte pas à chaque ouverture,
 * et l'application reste utilisable hors réseau.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { create } from 'zustand';
import { AUTH_STORAGE_KEY, OPENED_FROM_RECOVERY, supabase } from '../sync/client';

export type Role = 'responsable' | 'inspecteur' | 'aucun';

export interface Profile {
  fullName: string;
  email: string;
  role: Role;
}

interface AuthState {
  status: 'loading' | 'signedOut' | 'signedIn';
  userId: string | null;
  email: string;
  profile: Profile | null;
  /** Connecté par un lien « mot de passe oublié » : il faut en choisir un nouveau */
  mustChangePassword: boolean;
  init: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<string | null>;
  /** Déconnexion locale (pas besoin de réseau) */
  signOut: () => Promise<void>;
  changePassword: (password: string) => Promise<string | null>;
}

const PROFILE_KEY = 'phiainspect.profile';
let started = false;

/** Messages d'erreur de connexion, en clair */
function frenchError(msg: string): string {
  if (/invalid login credentials/i.test(msg)) return 'Adresse ou mot de passe incorrect.';
  if (/email not confirmed/i.test(msg)) return "Ce compte n'est pas encore activé. Demandez au responsable de le confirmer.";
  if (/network|fetch|failed to fetch/i.test(msg)) return 'Pas de connexion internet. Réessayez quand le téléphone capte.';
  if (/should be different/i.test(msg)) return "Le nouveau mot de passe doit être différent de l'ancien.";
  if (/at least|weak|short/i.test(msg)) return 'Mot de passe trop court ou trop simple : 8 caractères au moins, avec des chiffres.';
  if (/rate limit|too many/i.test(msg)) return 'Trop de tentatives. Patientez une minute.';
  return msg;
}

async function readStoredSession(): Promise<{ id: string; email: string } | null> {
  try {
    const raw = await AsyncStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as { refresh_token?: string; user?: { id?: string; email?: string } };
    return s.refresh_token && s.user?.id ? { id: s.user.id, email: s.user.email ?? '' } : null;
  } catch {
    return null;
  }
}

export const useAuthStore = create<AuthState>((set, get) => {
  const loadCachedProfile = async (userId: string) => {
    try {
      const cached = await AsyncStorage.getItem(PROFILE_KEY);
      if (!cached) return;
      const p = JSON.parse(cached) as Profile & { userId?: string };
      if (p.userId === userId) set({ profile: { fullName: p.fullName, email: p.email, role: p.role } });
    } catch { /* cache illisible : ignoré */ }
  };

  const loadProfile = async (session: Session | null) => {
    if (!session) {
      set({ status: 'signedOut', userId: null, email: '', profile: null });
      return;
    }
    const email = session.user.email ?? '';
    set({ status: 'signedIn', userId: session.user.id, email });
    // Profil gardé en mémoire de l'appareil : il s'affiche même hors réseau
    if (!get().profile) await loadCachedProfile(session.user.id);
    const { data } = await supabase.from('profiles').select('full_name, email, role').eq('id', session.user.id).maybeSingle();
    if (data) {
      const profile: Profile = { fullName: String(data.full_name ?? ''), email: String(data.email ?? email), role: (data.role as Role) ?? 'aucun' };
      set({ profile });
      await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify({ ...profile, userId: session.user.id })).catch(() => undefined);
    }
  };

  return {
    status: 'loading',
    userId: null,
    email: '',
    profile: null,
    mustChangePassword: OPENED_FROM_RECOVERY,

    async init() {
      if (started) return;
      started = true;
      // Lecture de la session ; si le réseau ne répond pas, on n'attend pas plus de 5 secondes
      const timeout = new Promise<{ data: { session: null } }>((resolve) => setTimeout(() => resolve({ data: { session: null } }), 5000));
      const { data } = await Promise.race([supabase.auth.getSession(), timeout]);
      if (data.session) {
        await loadProfile(data.session);
      } else {
        // Hors réseau avec une session expirée, la bibliothèque ne peut pas la renouveler et n'en renvoie aucune.
        // La session reste pourtant gardée sur l'appareil : on reste connecté et on travaille hors ligne ;
        // elle sera renouvelée au retour du réseau. Un vrai refus (compte supprimé) arrive par SIGNED_OUT.
        const stored = await readStoredSession();
        if (stored) {
          set({ status: 'signedIn', userId: stored.id, email: stored.email });
          await loadCachedProfile(stored.id);
        } else {
          set({ status: 'signedOut' });
        }
      }
      supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') set({ mustChangePassword: true });
        if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED' || event === 'PASSWORD_RECOVERY') void loadProfile(session);
      });
    },

    async signIn(email, password) {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error) return frenchError(error.message);
      await loadProfile(data.session);
      return null;
    },

    async signOut() {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      await AsyncStorage.removeItem(AUTH_STORAGE_KEY).catch(() => undefined);
      await AsyncStorage.removeItem(PROFILE_KEY).catch(() => undefined);
      set({ status: 'signedOut', userId: null, email: '', profile: null });
    },

    async changePassword(password) {
      const { error } = await supabase.auth.updateUser({ password });
      if (!error) set({ mustChangePassword: false });
      return error ? frenchError(error.message) : null;
    },
  };
});

export const ROLE_LABEL: Record<Role, string> = { responsable: 'Responsable', inspecteur: 'Inspecteur', aucun: 'Sans accès' };
