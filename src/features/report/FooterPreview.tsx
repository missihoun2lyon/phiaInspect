/**
 * Aperçu du pied de page tel qu'il sera imprimé en bas de chaque page du rapport (sans référence ni numéro sur la page de garde).
 * Il suit la N/Réf. et la mention légale saisies au-dessus.
 */
import { StyleSheet, Text, View } from 'react-native';
import type { Inspection } from '../../domain/types';
import { footerParts } from '../../report/reportHtml';
import { colors, radius, space } from '../../ui/theme';

export function FooterPreview({ insp }: { insp: Inspection }) {
  const parts = footerParts(insp);
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.caption}>Aperçu du pied de page (page 2 et suivantes)</Text>
      <View style={styles.sheet} accessibilityLabel="Aperçu du pied de page">
        <View style={styles.content} />
        <View style={styles.footer}>
          <Text style={[styles.text, styles.left]}>{parts.left}</Text>
          <Text style={[styles.text, styles.center]} numberOfLines={5}>{parts.center.join('\n') || 'Mention légale vide'}</Text>
          <Text style={[styles.text, styles.right]}>Page 2 sur 10</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  caption: { fontSize: 12, color: colors.muted },
  sheet: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.control, backgroundColor: colors.white, paddingHorizontal: space.md, paddingBottom: space.sm },
  content: { height: 18, borderBottomWidth: 1.5, borderBottomColor: colors.navy900, marginBottom: space.sm },
  footer: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  text: { fontSize: 9, lineHeight: 12, color: '#1F4E79' },
  left: { width: '27%' },
  center: { flex: 1, textAlign: 'center' },
  right: { width: '13%', textAlign: 'right' },
});
