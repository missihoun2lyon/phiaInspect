/**
 * Client Supabase. L'adresse du projet et la clé publique ne sont pas secrètes : les règles d'accès (RLS)
 * protègent les données. On peut les remplacer au build par EXPO_PUBLIC_SUPABASE_URL et
 * EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (configuration EAS). La clé « secret » ne doit jamais apparaître ici.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://rdctpivbsrtuiptyruri.supabase.co';
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_iiaZe4MvqqzbRw7Xhz2sJg_TNFRlt-s';

/**
 * Lien « mot de passe oublié » reçu par mail : Supabase renvoie vers le site avec la session dans l'adresse
 * (#access_token=…&type=recovery). Sur le web, la bibliothèque la lit au démarrage ; on note d'où l'on vient
 * avant qu'elle n'efface l'adresse, pour proposer tout de suite de choisir un nouveau mot de passe.
 */
export const OPENED_FROM_RECOVERY =
  Platform.OS === 'web' && typeof window !== 'undefined' && /type=recovery/.test(window.location.hash);

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === 'web',
  },
});

export const PHOTO_BUCKET = 'photos';

/** Clé sous laquelle supabase-js garde la session sur l'appareil (même règle que la bibliothèque) */
export const AUTH_STORAGE_KEY = `sb-${SUPABASE_URL.replace(/^https?:\/\//, '').split('.')[0]}-auth-token`;
