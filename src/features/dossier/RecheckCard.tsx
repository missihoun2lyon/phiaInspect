/**
 * Anomalies relevées lors de l'intervention précédente sur ce site, à revérifier.
 * Un emplacement est « contrôlé » dès qu'il porte un statut ou un constat dans ce dossier.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { slotInfo } from '../../domain/findings';
import { findPos } from '../../domain/inspection';
import type { Inspection } from '../../domain/types';
import { fmtDate, pad, plural } from '../../domain/utils';
import { dossierHref } from '../../navigation';
import { useDossierStore } from '../../state/dossierStore';
import { Button, Card, SectionTitle, SeverityPill } from '../../ui/components';
import { colors, font, space } from '../../ui/theme';

const SHOWN = 8;

export function RecheckCard({ insp }: { insp: Inspection }) {
  const mutate = useDossierStore((s) => s.mutate);
  const [all, setAll] = useState(false);
  const prev = insp.previous;
  if (!prev || !prev.items.length) return null;

  const rows = prev.items.map((it) => ({
    it,
    checked: it.levelIds.length > 0 && it.levelIds.every((l) => slotInfo(insp, it.posId, l).st !== 'none'),
  }));
  const left = rows.filter((r) => !r.checked).length;
  // Les emplacements pas encore contrôlés d'abord
  const ordered = rows.filter((r) => !r.checked).concat(rows.filter((r) => r.checked));

  const open = (posId: string, levelIds: string[]) => {
    const hit = findPos(insp, posId);
    if (!hit) return;
    mutate((d) => Object.assign(d.last, { cellId: hit.cell.id, aisleId: hit.aisle.id, posId, posIds: [], levelIds }));
    router.navigate(dossierHref(insp.id, 'inspection'));
  };

  return (
    <Card>
      <SectionTitle hint="Touchez une ligne pour aller à l'emplacement. Il compte comme contrôlé dès qu'il porte un statut ou un constat.">
        {`À revérifier : intervention du ${fmtDate(prev.date)}`}
      </SectionTitle>
      <Text style={font.small}>
        {left ? `${plural(left, 'anomalie reste', 'anomalies restent')} à contrôler sur ${prev.items.length}.` : `Les ${prev.items.length} emplacements ont été contrôlés.`}
        {prev.reportRef ? ` Rapport précédent : ${prev.reportRef}.` : ''}
      </Text>
      {(all ? ordered : ordered.slice(0, SHOWN)).map(({ it, checked }) => (
        <Pressable key={`${it.num}-${it.posId}`} style={styles.row} onPress={() => open(it.posId, it.levelIds)} accessibilityRole="button">
          <View style={{ flex: 1, opacity: checked ? 0.55 : 1 }}>
            <Text style={[font.body, { fontWeight: '600' }]}>N°{pad(it.num, 3)} · {it.loc}</Text>
            <Text style={font.small}>{it.component}, {it.defect.toLowerCase()}{it.action ? ` · ${it.action}` : ''}</Text>
          </View>
          {checked ? <Text style={styles.done}>Contrôlé</Text> : <SeverityPill severity={it.severity} />}
        </Pressable>
      ))}
      {ordered.length > SHOWN ? <Button label={all ? 'Réduire la liste' : `Tout afficher (${ordered.length})`} kind="ghost" onPress={() => setAll(!all)} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.lineSoft, minHeight: 48 },
  done: { color: colors.green, fontWeight: '700', fontSize: 13 },
});
