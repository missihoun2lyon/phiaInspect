/**
 * Branche la synchronisation sur la vie de l'application : base ouverte, session retrouvée,
 * retour au premier plan. Ne s'affiche pas.
 */
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuthStore } from '../../state/authStore';
import { useSyncStore } from '../../state/syncStore';

export function SyncBridge() {
  const db = useSQLiteContext();
  const status = useAuthStore((s) => s.status);
  const userId = useAuthStore((s) => s.userId);

  useEffect(() => {
    useSyncStore.getState().attach(db);
    void useAuthStore.getState().init();
  }, [db]);

  // Connexion, ou session retrouvée au démarrage : premier passage
  useEffect(() => {
    if (status === 'signedIn' && userId) useSyncStore.getState().request(500);
  }, [status, userId]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && useAuthStore.getState().status === 'signedIn') useSyncStore.getState().request(500);
    });
    return () => sub.remove();
  }, []);

  return null;
}
