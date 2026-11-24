/** Composants d'interface communs. Un seul fichier tant que la bibliothèque reste courte. */
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { SEVERITY_LABEL } from '../domain/catalogues';
import type { SeverityId } from '../domain/types';
import { colors, font, radius, severityColors, space, TAP } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

type ButtonKind = 'primary' | 'secondary' | 'ok' | 'danger' | 'ghost';

export function Button(props: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  disabled?: boolean;
  busy?: boolean;
  big?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const kind = props.kind ?? 'secondary';
  const palette = {
    primary: { bg: colors.navy800, fg: colors.white, border: colors.navy800 },
    secondary: { bg: colors.white, fg: colors.navy800, border: colors.line },
    ok: { bg: colors.green, fg: colors.white, border: colors.green },
    danger: { bg: colors.white, fg: colors.red, border: '#F1C4C4' },
    ghost: { bg: 'transparent', fg: colors.navy800, border: 'transparent' },
  }[kind];
  const disabled = props.disabled || props.busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.btn,
        props.big && styles.btnBig,
        { backgroundColor: palette.bg, borderColor: palette.border, opacity: disabled ? 0.5 : pressed ? 0.75 : 1 },
        props.style,
      ]}
    >
      {props.busy ? <ActivityIndicator color={palette.fg} /> : props.icon ? <Ionicons name={props.icon} size={20} color={palette.fg} /> : null}
      {props.label ? <Text style={[styles.btnText, { color: palette.fg }]}>{props.label}</Text> : null}
    </Pressable>
  );
}

export function IconButton(props: { icon: IconName; onPress: () => void; label: string; danger?: boolean; disabled?: boolean; color?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      disabled={props.disabled}
      onPress={props.onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.iconBtn, { opacity: props.disabled ? 0.35 : pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={props.icon} size={22} color={props.color ?? (props.danger ? colors.red : colors.navy800)} />
    </Pressable>
  );
}

export function Chip(props: { label: string; on?: boolean; onPress: () => void; small?: boolean; dashed?: boolean; dotColor?: string; icon?: IconName }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!props.on }}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.chip,
        props.small && styles.chipSmall,
        props.on && styles.chipOn,
        props.dashed && styles.chipDashed,
        pressed && { opacity: 0.7 },
      ]}
    >
      {props.dotColor ? <View style={[styles.dot, { backgroundColor: props.dotColor }]} /> : null}
      {props.icon ? <Ionicons name={props.icon} size={16} color={props.on ? colors.white : colors.navy800} /> : null}
      <Text style={[styles.chipText, props.on && { color: colors.white }]}>{props.label}</Text>
    </Pressable>
  );
}

export function Chips({ children, scroll }: { children: ReactNode; scroll?: boolean }) {
  if (scroll) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={styles.chipsRow}>
        {children}
      </ScrollView>
    );
  }
  return <View style={styles.chipsWrap}>{children}</View>;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children, right, hint }: { children: ReactNode; right?: ReactNode; hint?: string }) {
  return (
    <View style={styles.sectionHead}>
      <View style={{ flex: 1 }}>
        <Text style={font.h2}>{children}</Text>
        {hint ? <Text style={[font.small, { marginTop: 2 }]}>{hint}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Label({ children, required, optional }: { children: ReactNode; required?: boolean; optional?: boolean }) {
  return (
    <Text style={styles.label}>
      {children}
      {required ? <Text style={{ color: colors.red }}> *</Text> : null}
      {optional ? <Text style={styles.optional}> facultatif</Text> : null}
    </Text>
  );
}

export function Field(props: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  const { label, hint, error, style, ...input } = props;
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <TextInput
        placeholderTextColor="#9AA0B8"
        {...input}
        style={[styles.input, input.multiline && styles.inputMulti, error ? { borderColor: colors.red } : null, style]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={font.small}>{hint}</Text> : null}
    </View>
  );
}

export function SeverityPill({ severity }: { severity: SeverityId }) {
  const c = severityColors[severity];
  return (
    <View style={[styles.pill, { backgroundColor: c.bg }]}>
      <Text style={[styles.pillText, { color: c.fg }]}>{SEVERITY_LABEL[severity]}</Text>
    </View>
  );
}

export function Segmented<T extends string>(props: { options: readonly { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={styles.seg}>
      {props.options.map((o) => {
        const on = o.id === props.value;
        return (
          <Pressable key={o.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => props.onChange(o.id)} style={[styles.segItem, on && styles.segOn]}>
            <Text style={[styles.segText, on && { color: colors.white }]} numberOfLines={1}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <Text style={[font.h2, { textAlign: 'center' }]}>{title}</Text>
      {children ? <View style={{ marginTop: space.sm, alignItems: 'center', gap: space.md }}>{children}</View> : null}
    </View>
  );
}

export function Note({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' }) {
  return (
    <View style={[styles.note, tone === 'warn' && { backgroundColor: colors.orangeBg, borderColor: '#F0D79B' }]}>
      <Ionicons name={tone === 'warn' ? 'warning-outline' : 'information-circle-outline'} size={20} color={tone === 'warn' ? '#8A4B00' : colors.navy800} />
      <Text style={[font.body, { flex: 1, fontSize: 14 }]}>{children}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export const styles = StyleSheet.create({
  btn: {
    minHeight: TAP, paddingHorizontal: space.lg, borderRadius: radius.control, borderWidth: 1,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm,
  },
  btnBig: { minHeight: 56, paddingHorizontal: space.xl },
  btnText: { fontSize: 15, fontWeight: '600' },
  iconBtn: { width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center', borderRadius: radius.control },
  chip: {
    minHeight: 40, paddingHorizontal: 14, borderRadius: radius.chip, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white,
    flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  chipSmall: { minHeight: 36, paddingHorizontal: 12 },
  chipOn: { backgroundColor: colors.navy800, borderColor: colors.navy800 },
  chipDashed: { borderStyle: 'dashed', borderColor: colors.sky300 },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.navy800 },
  chipsRow: { gap: space.sm, paddingVertical: 2 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  card: { backgroundColor: colors.white, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, padding: space.lg, gap: space.md },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  label: { fontSize: 13, fontWeight: '700', color: colors.ink, marginBottom: 6 },
  optional: { fontWeight: '400', color: colors.muted },
  field: { gap: 2 },
  input: {
    minHeight: TAP, borderWidth: 1, borderColor: colors.line, borderRadius: radius.control, paddingHorizontal: space.md,
    fontSize: 16, color: colors.ink, backgroundColor: colors.white,
  },
  inputMulti: { minHeight: 96, paddingTop: space.md, textAlignVertical: 'top' },
  error: { color: colors.red, fontSize: 13, marginTop: 2 },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, alignSelf: 'flex-start' },
  pillText: { fontSize: 12, fontWeight: '700' },
  seg: { flexDirection: 'row', borderWidth: 1, borderColor: colors.line, borderRadius: radius.control, overflow: 'hidden' },
  segItem: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, backgroundColor: colors.white },
  segOn: { backgroundColor: colors.navy800 },
  segText: { fontSize: 13, fontWeight: '600', color: colors.navy800 },
  empty: { padding: space.xl, alignItems: 'center' },
  note: {
    flexDirection: 'row', gap: space.sm, padding: space.md, borderRadius: radius.control, borderWidth: 1,
    borderColor: colors.sky300, backgroundColor: colors.sky50, alignItems: 'flex-start',
  },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
});
