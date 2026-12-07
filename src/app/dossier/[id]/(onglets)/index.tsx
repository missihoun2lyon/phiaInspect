/** Synthèse du dossier : avancement, criticités, reste à traiter, sauvegarde. */
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SEVERITIES } from '../../../../domain/catalogues';
import { levelLabel } from '../../../../domain/inspection';
import { computeStats } from '../../../../domain/stats';
import { fmtDate, plural } from '../../../../domain/utils';
import { shareCsv, shareJsonBackup } from '../../../../data/files';
import { dossierHref } from '../../../../navigation';
import { newInterventionFrom } from '../../../../domain/intervention';
import { insertInspection } from '../../../../data/repository';
import { RecheckCard } from '../../../../features/dossier/RecheckCard';
import { TeamCard } from '../../../../features/dossier/TeamCard';
import { useSyncStore } from '../../../../state/syncStore';
import { confirm } from '../../../../ui/dialogs';
import { useAuthStore } from '../../../../state/authStore';
import { useDossierStore, useInspection } from '../../../../state/dossierStore';
import { Button, Card, Note, SectionTitle } from '../../../../ui/components';
import { colors, font, radius, severityColors, space } from '../../../../ui/theme';
import { useAction } from '../../../../ui/useAction';

export default function SynthesisScreen() {
  const insp = useInspection();
  const id = insp.id;
  const db = useSQLiteContext();
  const mutate = useDossierStore((s) => s.mutate);
  const setFilters = useDossierStore((s) => s.setFilters);
  const flush = useDossierStore((s) => s.flush);
  const s = useMemo(() => computeStats(insp), [insp]);
  const [busy, run] = useAction();
  const isResponsable = useAuthStore((st) => st.profile?.role === 'responsable');

  const todo: { title: string; sub: string; onPress: () => void }[] = [];
  insp.cells.forEach((cell) => cell.aisles.filter((a) => !a.done).forEach((aisle) => todo.push({
    title: `Allée ${cell.code} › ${aisle.code}`,
    sub: aisle.positions.length ? `${plural(aisle.positions.length, 'position relevée', 'positions relevées')}, allée non déclarée terminée` : 'Non commencée',
    onPress: () => {
      mutate((d) => Object.assign(d.last, { cellId: cell.id, aisleId: aisle.id, posId: null, levelIds: [] }));
      router.navigate(dossierHref(id, 'inspection'));
    },
  })));
  s.incList.forEach((x) => todo.push({
    title: `Contrôle incomplet : ${[x.cell.code, x.aisle.code, x.pos.code, levelLabel(insp, x.lv)].join(' / ')}`,
    sub: x.note || 'Motif non précisé',
    onPress: () => {
      mutate((d) => Object.assign(d.last, { cellId: x.cell.id, aisleId: x.aisle.id, posId: x.pos.id, levelIds: [x.lv.id] }));
      router.navigate(dossierHref(id, 'inspection'));
    },
  }));
  if (s.sev.aq) todo.push({
    title: plural(s.sev.aq, 'constat à qualifier', 'constats à qualifier'),
    sub: "Criticité à fixer par l'inspecteur",
    onPress: () => { setFilters({ q: '', component: '', action: '', severity: 'aq' }); router.navigate(dossierHref(id, 'constats')); },
  });
  if (s.checkNotVerified) todo.push({
    title: plural(s.checkNotVerified, 'point de contrôle non vérifié', 'points de contrôle non vérifiés'),
    sub: 'Bilan général',
    onPress: () => router.navigate(dossierHref(id, 'bilan')),
  });
  if (!insp.report.validated) todo.push({
    title: 'Conclusion technique non validée',
    sub: "À rédiger et valider dans l'onglet Rapport",
    onPress: () => router.navigate(dossierHref(id, 'rapport')),
  });

  const total = s.findings || 1;
  return (
    <ScrollView contentContainerStyle={styles.page}>
      {insp.isDemo ? <Note tone="warn">Dossier de démonstration : client, constats et criticités sont fictifs. Tout est modifiable.</Note> : null}

      <View style={styles.hero}>
        <Text style={{ color: colors.sky300, fontSize: 13 }}>Dossier en cours</Text>
        <Text style={styles.heroTitle}>{insp.client.name || 'Client à renseigner'}</Text>
        <Text style={{ color: '#C9D6E8' }}>{[insp.site.name, insp.site.address].filter(Boolean).join(', ')}</Text>
        <View style={styles.heroGrid}>
          {[
            ['Date', fmtDate(insp.date)],
            ['Intervenants', insp.inspector || '—'],
            ['Référence', insp.ref || '—'],
            ['Périmètre', `${plural(insp.cells.length, 'cellule', 'cellules')}, ${plural(s.aisles, 'allée', 'allées')}`],
          ].map(([k, v]) => (
            <View key={k} style={{ width: '50%', paddingVertical: 6 }}>
              <Text style={{ color: colors.sky300, fontSize: 12 }}>{k}</Text>
              <Text style={{ color: colors.white, fontWeight: '600' }}>{v}</Text>
            </View>
          ))}
        </View>
        <View style={{ gap: space.sm }}>
          <Button label="Reprendre l'inspection" icon="grid-outline" kind="primary" style={{ backgroundColor: colors.brand, borderColor: colors.brand }} onPress={() => router.navigate(dossierHref(id, 'inspection'))} />
          <Button label="Modifier les informations" icon="create-outline" onPress={() => router.push(dossierHref(id, 'informations'))} />
        </View>
      </View>

      <View style={styles.kpis}>
        <Kpi n={`${s.aislesDone} / ${s.aisles}`} label="allées déclarées terminées" pct={s.aisles ? s.aislesDone / s.aisles : 0} />
        <Kpi n={`${s.visited} / ${s.slots}`} label="emplacements visités, sur ceux déclarés à ce jour" pct={s.slots ? s.visited / s.slots : 0} />
        <Kpi n={String(s.findings)} label={s.findings > 1 ? 'anomalies relevées' : 'anomalie relevée'} />
        <Kpi n={String(s.inc)} label={s.inc > 1 ? 'contrôles incomplets ou non accessibles' : 'contrôle incomplet ou non accessible'} />
      </View>

      <Card>
        <SectionTitle>Répartition par criticité</SectionTitle>
        {s.findings ? (
          <View style={styles.sevbar}>
            {SEVERITIES.map((v) => (s.sev[v.id] ? <View key={v.id} style={{ flex: s.sev[v.id] / total, backgroundColor: severityColors[v.id].solid }} /> : null))}
          </View>
        ) : (
          <Text style={font.small}>Aucune anomalie relevée pour l'instant.</Text>
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          {SEVERITIES.map((v) => (
            <View key={v.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: severityColors[v.id].solid }} />
              <Text style={font.body}>{v.label} <Text style={{ fontWeight: '700' }}>{s.sev[v.id]}</Text></Text>
            </View>
          ))}
        </View>
        <Text style={font.small}>La criticité est fixée par l'inspecteur selon le référentiel de l'intervention. Aucun avis n'est déduit de ces chiffres.</Text>
      </Card>

      <RecheckCard insp={insp} />

      <Card>
        <SectionTitle>Reste à traiter</SectionTitle>
        {todo.length ? todo.map((t, i) => (
          <View key={i} style={styles.todo}>
            <View style={{ flex: 1 }}>
              <Text style={[font.body, { fontWeight: '600' }]}>{t.title}</Text>
              <Text style={font.small}>{t.sub}</Text>
            </View>
            <Button label="Ouvrir" onPress={t.onPress} />
          </View>
        )) : <Text style={font.small}>Rien en attente dans ce qui a été saisi. Cela ne prouve pas que toute l'installation a été contrôlée.</Text>}
      </Card>

      {isResponsable && !insp.isDemo ? <TeamCard inspectionId={insp.id} /> : null}

      <Card>
        <SectionTitle hint="La sauvegarde JSON contient le dossier et ses photographies ; elle se réimporte sur n'importe quel appareil.">Sauvegarde et exports</SectionTitle>
        <Button label="Exporter la sauvegarde (JSON)" icon="share-outline" busy={busy === 'json'} onPress={() => run('json', async () => { await flush(); await shareJsonBackup(db, insp); })} />
        <Button label="Exporter les constats (CSV)" icon="grid-outline" busy={busy === 'csv'} disabled={!insp.findings.length} onPress={() => run('csv', () => shareCsv(insp))} />
      </Card>

      <Card>
        <SectionTitle hint="Pour la visite suivante sur le même site : la structure est reprise, la visite repart à zéro.">Revenir sur ce site</SectionTitle>
        <Text style={font.small}>
          Repris : client, site, cellules, allées, travées, niveaux et hauteurs, conventions, repères matériel, textes du rapport.
          Remis à zéro : constats, photos, statuts, grille de contrôle, conclusion, dates et références.
          {insp.findings.length ? ` Les ${plural(insp.findings.length, 'anomalie', 'anomalies')} de cette visite seront listées à revérifier.` : ''}
        </Text>
        <Button label="Nouvelle intervention sur ce site" icon="duplicate-outline" kind="primary" busy={busy === 'next'} onPress={() => run('next', async () => {
          const ok = await confirm({
            title: 'Nouvelle intervention sur ce site ?',
            message: `Un nouveau dossier daté d'aujourd'hui est créé à partir de « ${insp.client.name || 'ce dossier'} ». Ce dossier-ci ne change pas.`,
            okLabel: 'Créer le dossier',
          });
          if (!ok) return;
          await flush();
          const next = newInterventionFrom(insp);
          await insertInspection(db, next);
          useSyncStore.getState().request(1000);
          router.dismissTo('/');
          router.push(dossierHref(next.id));
        })} />
      </Card>
    </ScrollView>
  );
}

function Kpi({ n, label, pct }: { n: string; label: string; pct?: number }) {
  return (
    <View style={styles.kpi}>
      <Text style={styles.kpiN}>{n}</Text>
      <Text style={font.small}>{label}</Text>
      {pct != null ? (
        <View style={styles.bar}><View style={{ width: `${Math.round(pct * 100)}%`, height: '100%', backgroundColor: colors.navy800 }} /></View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md },
  hero: { backgroundColor: colors.navy900, borderRadius: radius.card, padding: space.lg, gap: space.sm },
  heroTitle: { color: colors.white, fontSize: 22, fontWeight: '700' },
  heroGrid: { flexDirection: 'row', flexWrap: 'wrap', marginVertical: space.sm },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  kpi: { flexGrow: 1, flexBasis: '45%', backgroundColor: colors.white, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, padding: space.md, gap: 4 },
  kpiN: { fontSize: 24, fontWeight: '700', color: colors.navy900 },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.sky100, overflow: 'hidden', marginTop: 4 },
  sevbar: { flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: colors.sky100 },
  todo: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.lineSoft },
});
