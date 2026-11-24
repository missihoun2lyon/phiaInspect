/** Message bref en bas de l'écran (« Constat N°012 enregistré »), sans bloquer la saisie. */
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';
import { colors, radius, space } from './theme';

interface ToastState {
  message: string | null;
  error: boolean;
  seq: number;
}
const useToastStore = create<ToastState>(() => ({ message: null, error: false, seq: 0 }));

export function toast(message: string, error = false): void {
  useToastStore.setState((s) => ({ message, error, seq: s.seq + 1 }));
}

export function ToastHost({ bottom = 90 }: { bottom?: number }) {
  const { message, error, seq } = useToastStore();
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => useToastStore.setState({ message: null }), error ? 5000 : 2800);
    return () => clearTimeout(t);
  }, [seq, message, error]);
  if (!message) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { bottom }]}>
      <View style={[styles.toast, error && { backgroundColor: colors.red }]} accessibilityLiveRegion="polite">
        <Text style={styles.text}>{message}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.lg, right: space.lg, alignItems: 'center' },
  toast: { backgroundColor: colors.ink, borderRadius: radius.control, paddingVertical: space.md, paddingHorizontal: space.lg, maxWidth: 520 },
  text: { color: colors.white, fontSize: 15 },
});
