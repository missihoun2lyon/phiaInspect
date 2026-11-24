import { memo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { actionText, defectText, findingRef, locAtCapture, locText, sidesText } from '../../domain/findings';
import type { Finding, Inspection } from '../../domain/types';
import { SeverityPill } from '../../ui/components';
import { colors, font, radius, space } from '../../ui/theme';

interface Props {
  insp: Inspection;
  finding: Finding;
  photoUris: Record<string, string>;
  onPress: (f: Finding) => void;
  /** Affiche la localisation complète (registre) plutôt que les seuls niveaux (écran d'inspection) */
  full?: boolean;
}

function FindingCardBase({ insp, finding: f, photoUris, onPress, full }: Props) {
  const was = full ? locAtCapture(insp, f) : '';
  const where = full
    ? locText(insp, f, ' › ')
    : [f.marker ? `repère ${f.marker}` : '', f.sides.length ? sidesText(f.sides).toLowerCase() : ''].filter(Boolean).join(', ');
  const action = actionText(f);
  return (
    <Pressable onPress={() => onPress(f)} style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]} accessibilityRole="button">
      <View style={styles.head}>
        <Text style={styles.ref}>{findingRef(f)}</Text>
        <SeverityPill severity={f.severity} />
        <View style={{ flex: 1 }} />
        {f.photoIds.length ? <Text style={font.small}>{f.photoIds.length} photo{f.photoIds.length > 1 ? 's' : ''}</Text> : null}
      </View>
      <Text style={styles.title}>{f.component}, {defectText(f).toLowerCase()}</Text>
      {where ? <Text style={font.small}>{where}</Text> : null}
      {was ? <Text style={[font.small, { fontStyle: 'italic' }]}>Relevé sous : {was}</Text> : null}
      {action ? <Text style={[font.small, { color: colors.ink }]}>Action : {action.toLowerCase()}{f.qty > 1 ? ` (${f.qty})` : ''}</Text> : null}
      {f.desc ? <Text style={font.small} numberOfLines={2}>{f.desc}</Text> : null}
      {f.photoIds.length ? (
        <View style={styles.thumbs}>
          {f.photoIds.slice(0, 4).map((id) => (photoUris[id] ? <Image key={id} source={{ uri: photoUris[id] }} style={styles.thumb} /> : null))}
        </View>
      ) : null}
    </Pressable>
  );
}

export const FindingCard = memo(FindingCardBase);

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: radius.control, borderWidth: 1, borderColor: colors.line, padding: space.md, gap: 3 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  ref: { fontWeight: '700', color: colors.navy800, fontVariant: ['tabular-nums'] },
  title: { fontSize: 15, fontWeight: '600', color: colors.ink },
  thumbs: { flexDirection: 'row', gap: 6, marginTop: 6 },
  thumb: { width: 56, height: 56, borderRadius: 6, backgroundColor: colors.sky100 },
});
