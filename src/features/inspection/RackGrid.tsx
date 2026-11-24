/**
 * Schéma de l'allée : une colonne par position, une ligne par niveau (le sol en bas).
 * Chaque case est un emplacement ; sa couleur indique son état.
 */
import { Ionicons } from '@expo/vector-icons';
import { memo, useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { SLOT_LABEL } from '../../domain/catalogues';
import { slotInfo } from '../../domain/findings';
import { levelLabel, sortedLevels } from '../../domain/inspection';
import type { Aisle, Inspection } from '../../domain/types';
import { colors, severityColors, slotColors, space } from '../../ui/theme';

const COL = 58;
const ROW = 50;
const LABEL_W = 46;

interface Props {
  insp: Inspection;
  aisle: Aisle;
  posId: string | null;
  levelIds: string[];
  onSelectSlot: (posId: string, levelId: string) => void;
  onSelectPos: (posId: string) => void;
}

function RackGridBase({ insp, aisle, posId, levelIds, onSelectSlot, onSelectPos }: Props) {
  const scroll = useRef<ScrollViewInstance>(null);
  const levels = sortedLevels(insp).reverse();
  const index = aisle.positions.findIndex((p) => p.id === posId);

  useEffect(() => {
    if (index >= 0) scroll.current?.scrollTo({ x: Math.max(0, index * COL - 2 * COL), animated: true });
  }, [index, aisle.id]);

  return (
    <View style={styles.wrap}>
      <View style={{ width: LABEL_W }}>
        <View style={{ height: 36 }} />
        {levels.map((lv) => (
          <View key={lv.id} style={[styles.levelLabel, { height: ROW }]}>
            <Text style={styles.levelText} numberOfLines={1}>{levelLabel(insp, lv)}</Text>
          </View>
        ))}
      </View>
      <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator>
        <View>
          <View style={{ flexDirection: 'row', height: 36 }}>
            {aisle.positions.map((p) => {
              const on = p.id === posId;
              return (
                <Pressable key={p.id} onPress={() => onSelectPos(p.id)} style={[styles.posHead, on && styles.posHeadOn]} accessibilityRole="button" accessibilityLabel={`Position ${p.code}`}>
                  <Text style={[styles.posText, on && { color: colors.white }]} numberOfLines={1}>{p.code}</Text>
                </Pressable>
              );
            })}
          </View>
          {levels.map((lv) => (
            <View key={lv.id} style={{ flexDirection: 'row' }}>
              {aisle.positions.map((p) => {
                const info = slotInfo(insp, p.id, lv.id);
                const selected = p.id === posId && levelIds.includes(lv.id);
                const c = slotColors[info.st];
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => onSelectSlot(p.id, lv.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${p.code} ${levelLabel(insp, lv)} : ${SLOT_LABEL[info.st]}`}
                    style={[styles.slot, { backgroundColor: c.bg }, lv.ground && styles.ground, selected && styles.selected]}
                  >
                    {info.st === 'ok' ? <Ionicons name="checkmark" size={24} color={c.fg} /> : null}
                    {info.st === 'inc' ? <Ionicons name="ban-outline" size={22} color={c.fg} /> : null}
                    {info.st === 'ano' ? (
                      <View style={{ alignItems: 'center' }}>
                        <View style={{ flexDirection: 'row', gap: 3 }}>
                          {info.findings.slice(0, 3).map((f) => (
                            <View key={f.id} style={[styles.dot, { backgroundColor: severityColors[f.severity].solid }]} />
                          ))}
                        </View>
                        {info.findings.length > 1 ? <Text style={styles.count}>{info.findings.length}</Text> : null}
                        {info.mark?.st === 'inc' ? <Ionicons name="ban-outline" size={13} color={colors.inc} /> : null}
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

export const RackGrid = memo(RackGridBase);

export function RackLegend() {
  const items: [keyof typeof slotColors, string][] = [['none', 'Non inspecté'], ['ok', 'Sans anomalie'], ['ano', 'Anomalie'], ['inc', 'Incomplet']];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
      {items.map(([k, label]) => (
        <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 14, height: 14, borderRadius: 3, borderWidth: 1, borderColor: colors.line, backgroundColor: slotColors[k].bg }} />
          <Text style={{ fontSize: 12, color: colors.muted }}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', borderWidth: 1, borderColor: colors.line, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.white },
  levelLabel: { justifyContent: 'center', paddingLeft: 8, borderTopWidth: 1, borderTopColor: colors.lineSoft },
  levelText: { fontSize: 12, fontWeight: '700', color: colors.muted },
  posHead: { width: COL, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: colors.lineSoft },
  posHeadOn: { backgroundColor: colors.navy800 },
  posText: { fontSize: 12, fontWeight: '700', color: colors.navy800 },
  slot: {
    width: COL, height: ROW, alignItems: 'center', justifyContent: 'center',
    borderLeftWidth: 1, borderTopWidth: 1, borderColor: colors.lineSoft,
  },
  ground: { borderBottomWidth: 3, borderBottomColor: '#8E9BAE' },
  selected: { borderWidth: 3, borderColor: colors.brand },
  dot: { width: 10, height: 10, borderRadius: 5 },
  count: { fontSize: 11, fontWeight: '700', color: colors.ink },
});
