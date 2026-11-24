/** Bilan : synthèse des anomalies et examen d'état général (grille PHIATEC A à O). */
import { useMemo, useState } from 'react';
import { SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import { CHECK_STATUSES, SEVERITIES } from '../../../../domain/catalogues';
import { synthesis, type SynthRow } from '../../../../domain/stats';
import type { ChecklistItem } from '../../../../domain/types';
import { newId, plural } from '../../../../domain/utils';
import { useDossierStore, useInspection } from '../../../../state/dossierStore';
import { Button, Card, SectionTitle, Segmented } from '../../../../ui/components';
import { usePrompt } from '../../../../ui/dialogs';
import { colors, font, radius, severityColors, space } from '../../../../ui/theme';

function Bars({ rows, max }: { rows: SynthRow[]; max: number }) {
  return (
    <View style={{ gap: 6 }}>
      {rows.map((r) => (
        <View key={r.label} style={styles.hbar}>
          <Text style={[font.small, { width: 120, color: colors.ink }]} numberOfLines={1}>{r.label}</Text>
          <View style={styles.track}>
            {SEVERITIES.map((s) => {
              const n = r.list.filter((f) => f.severity === s.id).length;
              return n ? <View key={s.id} style={{ width: `${(100 * n) / max}%`, backgroundColor: severityColors[s.id].solid }} /> : null;
            })}
          </View>
          <Text style={{ width: 34, textAlign: 'right', fontWeight: '700' }}>{r.list.length}</Text>
        </View>
      ))}
    </View>
  );
}

const CheckRow = ({ item, onStatus, onNote }: { item: ChecklistItem; onStatus: (v: ChecklistItem['st']) => void; onNote: (v: string) => void }) => {
  const [note, setNote] = useState(item.note);
  return (
    <View style={styles.point}>
      <Text style={font.body}>{item.label}</Text>
      <Segmented options={CHECK_STATUSES} value={item.st} onChange={onStatus} />
      <TextInput
        style={styles.note}
        value={note}
        onChangeText={setNote}
        onEndEditing={() => { if (note.trim() !== item.note) onNote(note.trim()); }}
        placeholder="Commentaire"
        placeholderTextColor="#9AA0B8"
      />
    </View>
  );
};

export default function BilanScreen() {
  const insp = useInspection();
  const mutate = useDossierStore((s) => s.mutate);
  const [promptEl, ask] = usePrompt();
  const sy = useMemo(() => synthesis(insp), [insp]);
  const max = Math.max(1, insp.findings.length);
  const sections = useMemo(() => {
    const fams = Array.from(new Set(insp.checklist.map((p) => p.fam)));
    return fams.map((fam) => ({ title: fam, data: insp.checklist.filter((p) => p.fam === fam) }));
  }, [insp.checklist]);

  const setPoint = (id: string, patch: Partial<ChecklistItem>) => mutate((d) => {
    const p = d.checklist.find((x) => x.id === id);
    if (p) Object.assign(p, patch);
  });

  const addPoint = async (fam: string) => {
    const label = await ask({ title: 'Ajouter un point de contrôle', label: fam, maxLength: 160, okLabel: 'Ajouter', validate: (v) => (v ? null : 'Le libellé ne peut pas être vide.') });
    if (!label) return;
    mutate((d) => {
      const lastIndex = d.checklist.map((p) => p.fam).lastIndexOf(fam);
      d.checklist.splice(lastIndex + 1, 0, { id: newId('pt'), fam, label, st: 'nv', note: '' });
    });
  };

  return (
    <>
      <SectionList
        sections={sections}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.page}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <View style={{ gap: space.md, marginBottom: space.md }}>
            <Card>
              <SectionTitle hint={plural(insp.findings.length, 'constat', 'constats')}>Synthèse des anomalies</SectionTitle>
              {insp.findings.length ? (
                <>
                  <Text style={font.h3}>Par cellule</Text><Bars rows={sy.byCell} max={max} />
                  <Text style={font.h3}>Par criticité</Text><Bars rows={sy.bySev} max={max} />
                  <Text style={font.h3}>Par composant</Text><Bars rows={sy.byComp} max={max} />
                </>
              ) : <Text style={font.small}>Aucune anomalie relevée pour l'instant.</Text>}
            </Card>
            <Card>
              <SectionTitle hint="Indépendant des constats ponctuels : se renseigne point par point et figure tel quel dans le rapport.">Examen d'état général</SectionTitle>
              <Text style={font.small}>
                {CHECK_STATUSES.map((c) => `${insp.checklist.filter((p) => p.st === c.id).length} ${c.label.toLowerCase()}`).join(' · ')}
              </Text>
            </Card>
          </View>
        }
        renderSectionHeader={({ section }) => <Text style={styles.fam}>{section.title}</Text>}
        renderSectionFooter={({ section }) => <Button label="Ajouter un point" icon="add" kind="ghost" onPress={() => addPoint(section.title)} style={{ alignSelf: 'flex-start' }} />}
        renderItem={({ item }) => (
          <CheckRow item={item} onStatus={(st) => setPoint(item.id, { st })} onNote={(note) => setPoint(item.id, { note })} />
        )}
      />
      {promptEl}
    </>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, paddingBottom: space.xl },
  hbar: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  track: { flex: 1, height: 12, borderRadius: 6, backgroundColor: colors.sky100, flexDirection: 'row', overflow: 'hidden' },
  fam: { ...font.h3, fontSize: 15, marginTop: space.md, marginBottom: space.sm },
  point: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: radius.control, padding: space.md, gap: space.sm, marginBottom: space.sm },
  note: { minHeight: 40, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: radius.control, paddingHorizontal: space.md, fontSize: 15, color: colors.ink },
});
