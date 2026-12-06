import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, font, space } from './theme';

const LOCK = 'phiainspect-base';

/**
 * La base du navigateur ne peut être ouverte que par un onglet à la fois.
 * Un deuxième onglet resterait blanc : on affiche un message et on attend que le premier soit fermé.
 */
export function OneTabGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'check' | 'busy' | 'ok'>('check');

  useEffect(() => {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (!locks) { setState('ok'); return; }
    let release: (() => void) | undefined;
    const hold = () => new Promise<void>((resolve) => { release = resolve; setState('ok'); });
    void locks.request(LOCK, { ifAvailable: true }, (lock) => {
      if (lock) return hold();
      setState('busy');
      void locks.request(LOCK, hold);
      return undefined;
    });
    return () => release?.();
  }, []);

  if (state === 'ok') return <>{children}</>;
  if (state === 'check') return null;
  return (
    <View style={styles.box}>
      <Text style={styles.title}>Phiainspect est déjà ouvert dans un autre onglet</Text>
      <Text style={font.body}>
        Fermez l'autre onglet pour continuer ici. Cette page s'ouvrira d'elle-même dès qu'il sera fermé.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, justifyContent: 'center', padding: space.xl, gap: space.md, backgroundColor: colors.paper },
  title: { ...font.h2, color: colors.navy900 },
});
