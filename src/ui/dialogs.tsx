/** Confirmations et saisies courtes. Alert.prompt n'existe que sur iOS : la saisie passe par une fenêtre maison. */
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput, View } from 'react-native';

// Sur le web, Alert.alert ne fait rien : on passe par les fenêtres du navigateur.
const isWeb = Platform.OS === 'web';
import { Button } from './components';
import { colors, font, radius, space, TAP } from './theme';

export function confirm(o: { title: string; message?: string; okLabel?: string; danger?: boolean }): Promise<boolean> {
  if (isWeb) return Promise.resolve(window.confirm(o.message ? `${o.title}\n\n${o.message}` : o.title));
  return new Promise((resolve) => {
    Alert.alert(o.title, o.message, [
      { text: 'Annuler', style: 'cancel', onPress: () => resolve(false) },
      { text: o.okLabel ?? 'Confirmer', style: o.danger ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

export function inform(title: string, message?: string): void {
  if (isWeb) {
    window.alert(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
}

export interface PromptOptions {
  title: string;
  label?: string;
  value?: string;
  placeholder?: string;
  hint?: string;
  okLabel?: string;
  maxLength?: number;
  /** Clavier numérique pour les nombres */
  keyboardType?: 'default' | 'number-pad';
  /** Renvoie un message d'erreur pour refuser la saisie */
  validate?: (v: string) => string | null;
}

/**
 * Saisie courte dans une fenêtre. Usage :
 *   const [promptElement, ask] = usePrompt();
 *   const v = await ask({ title: 'Code de la position' });   // null si annulé
 *   … et rendre {promptElement} dans l'écran.
 */
export function usePrompt(): [ReactElement, (o: PromptOptions) => Promise<string | null>] {
  const [opts, setOpts] = useState<PromptOptions | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const resolver = useRef<((v: string | null) => void) | null>(null);

  const ask = useCallback((o: PromptOptions) => {
    setOpts(o);
    setValue(o.value ?? '');
    setError(null);
    return new Promise<string | null>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const finish = (v: string | null) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpts(null);
  };

  const submit = () => {
    const v = value.trim();
    const err = opts?.validate?.(v) ?? null;
    if (err) setError(err);
    else finish(v);
  };

  const element = (
    <Modal visible={!!opts} transparent animationType="fade" onRequestClose={() => finish(null)}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <View style={styles.box}>
          <Text style={font.h2}>{opts?.title}</Text>
          {opts?.label ? <Text style={styles.label}>{opts.label}</Text> : null}
          <TextInput
            autoFocus
            value={value}
            onChangeText={(t) => { setValue(t); setError(null); }}
            placeholder={opts?.placeholder}
            placeholderTextColor="#9AA0B8"
            maxLength={opts?.maxLength ?? 140}
            keyboardType={opts?.keyboardType ?? 'default'}
            onSubmitEditing={submit}
            style={[styles.input, error ? { borderColor: colors.red } : null]}
          />
          {error ? <Text style={{ color: colors.red }}>{error}</Text> : opts?.hint ? <Text style={font.small}>{opts.hint}</Text> : null}
          <View style={styles.actions}>
            <Button label="Annuler" onPress={() => finish(null)} />
            <Button label={opts?.okLabel ?? 'Valider'} kind="primary" onPress={submit} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
  return [element, ask];
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(16,14,60,0.45)', justifyContent: 'center', padding: space.lg },
  box: { backgroundColor: colors.white, borderRadius: radius.card, padding: space.lg, gap: space.md },
  label: { fontSize: 13, fontWeight: '700', color: colors.ink },
  input: { minHeight: TAP, borderWidth: 1, borderColor: colors.line, borderRadius: radius.control, paddingHorizontal: space.md, fontSize: 16, color: colors.ink },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
});
