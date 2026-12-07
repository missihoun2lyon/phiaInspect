/**
 * Client Supabase. L'adresse du projet et la clé publique ne sont pas secrètes : les règles d'accès (RLS)
 * protègent les données. On peut les remplacer au build par EXPO_PUBLIC_SUPABASE_URL et
 * EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (configuration EAS). La clé « secret » ne doit jamais apparaître ici.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://rdctpivbsrtuiptyruri.supabase.co';
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_iiaZe4MvqqzbRw7Xhz2sJg_TNFRlt-s';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

export const PHOTO_BUCKET = 'photos';

/** Clé sous laquelle supabase-js garde la session sur l'appareil (même règle que la bibliothèque) */
export const AUTH_STORAGE_KEY = `sb-${SUPABASE_URL.replace(/^https?:\/\//, '').split('.')[0]}-auth-token`;
