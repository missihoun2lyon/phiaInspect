import { useCallback, useState } from 'react';
import { inform } from './dialogs';

/** Lance une action asynchrone, indique qu'elle est en cours, et affiche l'erreur éventuelle. */
export function useAction(): [string | null, (key: string, fn: () => Promise<void>) => Promise<void>] {
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      inform('Opération impossible', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, []);
  return [busy, run];
}
