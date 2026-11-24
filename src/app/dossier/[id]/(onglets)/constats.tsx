/** Registre des constats : recherche, filtres, accès à la modification. Liste virtualisée (1 000 constats et plus). */
import { router } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { ACTIONS, SEVERITIES } from '../../../../domain/catalogues';
import { actionText, codesToParts, defectText, findingRef, locText } from '../../../../domain/findings';
import type { Finding } from '../../../../domain/types';
import { norm, plural } from '../../../../domain/utils';
import { constatHref, dossierHref } from '../../../../navigation';
import { FindingCard } from '../../../../features/findings/FindingCard';
import { emptyFilters, useDossierStore, useInspection } from '../../../../state/dossierStore';
import { Button, Chip, Chips, Empty } from '../../../../ui/components';
import { colors, font, radius, severityColors, space, TAP } from '../../../../ui/theme';

export default function FindingsScreen() {
  const insp = useInspection();
  const id = insp.id;
  const photoUris = useDossierStore((s) => s.photoUris);
  const filters = useDossierStore((s) => s.filters);
  const setFilters = useDossierStore((s) => s.setFilters);

  const components = useMemo(() => Array.from(new Set(insp.findings.map((f) => f.component))).sort(), [insp.findings]);

  const list = useMemo(() => {
    const tokens = norm(filters.q).split(/[\s/›>,;]+/).filter(Boolean);
    return insp.findings
      .filter((f) => {
        if (filters.component && f.component !== filters.component) return false;
        if (filters.severity && f.severity !== filters.severity) return false;
        if (filters.action && f.action !== filters.action) return false;
        if (!tokens.length) return true;
        const hay = norm([findingRef(f), locText(insp, f, ' '), f.snap ? codesToParts(f.snap).join(' ') : '', f.component, defectText(f), actionText(f), f.desc, f.notes, f.partRef].join(' '));
        return tokens.every((t) => hay.includes(t));
      })
      .sort((a, b) => a.num - b.num);
  }, [insp, filters]);

  const open = useCallback((f: Finding) => router.push(constatHref(id, { findingId: f.id })), [id]);
  const filtered = filters.q || filters.component || filters.severity || filters.action;

  return (
    <FlatList
      data={list}
      keyExtractor={(f) => f.id}
      contentContainerStyle={styles.page}
      initialNumToRender={12}
      windowSize={7}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ gap: space.sm, marginBottom: space.sm }}>
          <TextInput
            style={styles.search}
            value={filters.q}
            onChangeText={(q) => setFilters({ q })}
            placeholder="Rechercher : A01 T02, lisse, N°003…"
            placeholderTextColor="#9AA0B8"
            clearButtonMode="while-editing"
            returnKeyType="search"
          />
          <Chips scroll>
            {SEVERITIES.map((s) => (
              <Chip key={s.id} small label={s.label} dotColor={severityColors[s.id].solid} on={filters.severity === s.id} onPress={() => setFilters({ severity: filters.severity === s.id ? '' : s.id })} />
            ))}
          </Chips>
          {components.length > 1 ? (
            <Chips scroll>
              {components.map((c) => <Chip key={c} small label={c} on={filters.component === c} onPress={() => setFilters({ component: filters.component === c ? '' : c })} />)}
            </Chips>
          ) : null}
          <Chips scroll>
            {ACTIONS.map((a) => <Chip key={a} small label={a} on={filters.action === a} onPress={() => setFilters({ action: filters.action === a ? '' : a })} />)}
          </Chips>
          <View style={styles.countRow}>
            <Text style={font.h2}>
              {list.length === insp.findings.length ? plural(insp.findings.length, 'constat', 'constats') : `${list.length} sur ${plural(insp.findings.length, 'constat', 'constats')}`}
            </Text>
            {filtered ? <Button label="Effacer les filtres" kind="ghost" onPress={() => setFilters(emptyFilters())} /> : null}
          </View>
        </View>
      }
      ListEmptyComponent={
        insp.findings.length ? (
          <Empty title="Aucun constat ne correspond"><Text style={font.small}>Modifiez la recherche ou les filtres.</Text></Empty>
        ) : (
          <Empty title="Aucun constat enregistré">
            <Text style={font.small}>Les anomalies saisies pendant l'inspection apparaissent ici.</Text>
            <Button label="Ouvrir l'inspection" kind="primary" onPress={() => router.navigate(dossierHref(id, 'inspection'))} />
          </Empty>
        )
      }
      renderItem={({ item }) => <FindingCard insp={insp} finding={item} photoUris={photoUris} onPress={open} full />}
      ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
    />
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg },
  search: { minHeight: TAP, borderWidth: 1, borderColor: colors.line, borderRadius: radius.control, paddingHorizontal: space.md, fontSize: 16, backgroundColor: colors.white, color: colors.ink },
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.sm },
});
