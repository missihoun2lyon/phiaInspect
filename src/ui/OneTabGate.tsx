import type { ReactNode } from 'react';

/** Sur téléphone, une seule instance de l'application existe : rien à vérifier. */
export function OneTabGate({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
