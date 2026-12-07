/** Rapport : textes, en-tête, matériel, pièces, conclusion, puis génération du PDF. */
import * as ImagePicker from 'expo-image-picker';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo, useState, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { DEFAULT_AVIS } from '../../../../domain/catalogues';
import { nextFreeLike } from '../../../../domain/codes';
import { partsList } from '../../../../domain/stats';
import type { Inspection, Material } from '../../../../domain/types';
import { fmtDateTime, isIsoDate, newId, nowISO } from '../../../../domain/utils';
import { printReport, shareReportPdf } from '../../../../data/files';
import { FooterPreview } from '../../../../features/report/FooterPreview';
import { BoundField } from '../../../../features/report/BoundField';
import { useDossierStore, useInspection } from '../../../../state/dossierStore';
import { Button, Card, IconButton, Note, Row } from '../../../../ui/components';
import { confirm, inform } from '../../../../ui/dialogs';
import { colors, font, radius, space } from '../../../../ui/theme';
import { toast } from '../../../../ui/toast';
import { useAction } from '../../../../ui/useAction';

function Section({ title, children, open: initiallyOpen = false }: { title: string; children: ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <Card>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" style={{ minHeight: 36, justifyContent: 'center' }}>
        <Text style={font.h2}>{open ? '▾' : '▸'} {title}</Text>
      </Pressable>
      {open ? <View style={{ gap: space.md }}>{children}</View> : null}
    </Card>
  );
}

export default function ReportScreen() {
  const insp = useInspection();
  const db = useSQLiteContext();
  const mutate = useDossierStore((s) => s.mutate);
  const flush = useDossierStore((s) => s.flush);
  const addPhoto = useDossierStore((s) => s.addPhoto);
  const discardPhotos = useDossierStore((s) => s.discardPhotos);
  const photoUris = useDossierStore((s) => s.photoUris);
  const [busy, run] = useAction();
  const parts = useMemo(() => partsList(insp), [insp]);
  const r = insp.report;

  const edit = (fn: (d: Inspection) => void) => mutate(fn);
  const setMaterial = (id: string, patch: Partial<Material>) => edit((d) => { const m = d.materials.find((x) => x.id === id); if (m) Object.assign(m, patch); });

  /** Schéma de terminologie : une image choisie par l'inspecteur, affichée en section 3 du rapport */
  const pickTermImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { inform('Autorisation refusée', "Autorisez l'accès aux photos dans les réglages du téléphone."); return; }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (res.canceled || !res.assets[0]) return;
    const previous = r.termImageId;
    const id = await addPhoto(res.assets[0].uri, res.assets[0].fileName ?? 'schema-terminologie');
    edit((d) => { d.report.termImageId = id; });
    if (previous) await discardPhotos([previous]);
    toast('Schéma de terminologie ajouté au rapport.');
  };

  const removeTermImage = async () => {
    const previous = r.termImageId;
    edit((d) => { d.report.termImageId = ''; });
    if (previous) await discardPhotos([previous]);
  };

  const validate = async (on: boolean) => {
    if (on && !r.conclusion.trim()) { toast('Rédigez la conclusion avant de la valider.', true); return; }
    if (on) {
      const ok = await confirm({ title: 'Valider la conclusion ?', message: 'Le rapport ne portera plus la mention « projet ». La conclusion ne sera plus modifiable tant que la validation n’est pas retirée.', okLabel: 'Valider' });
      if (!ok) return;
    }
    edit((d) => {
      d.report.validated = on;
      d.report.validatedBy = on ? d.inspector : '';
      d.report.validatedAt = on ? nowISO() : '';
    });
  };

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={font.h2}>Rapport au plan PHIATEC</Text>
        <Text style={font.small}>Le rapport se remplit à partir des saisies de terrain. Les textes ci-dessous se modifient ici.</Text>
        {!r.validated ? <Note tone="warn">Conclusion non validée : le PDF portera la mention « projet de rapport ».</Note> : null}
        <Button label="Générer et partager le PDF" icon="share-outline" kind="primary" big busy={busy === 'pdf'} onPress={() => run('pdf', async () => { await flush(); await shareReportPdf(db, insp); })} />
        <Button label="Aperçu avant impression" icon="print-outline" busy={busy === 'print'} onPress={() => run('print', async () => { await flush(); await printReport(db, insp); })} />
      </Card>

      <Section title="En-tête : destinataire, références, intervenants">
        <BoundField label="Destinataire (à l'attention de)" value={insp.meta.recipient} onCommit={(v) => edit((d) => { d.meta.recipient = v.trim(); })} />
        <BoundField label="Fonction du destinataire" value={insp.meta.recipientRole} onCommit={(v) => edit((d) => { d.meta.recipientRole = v.trim(); })} />
        <BoundField label="N/Réf. du rapport" value={insp.meta.reportRef} onCommit={(v) => edit((d) => { d.meta.reportRef = v.trim(); })} />
        <BoundField label="Référence de l'offre" value={insp.meta.offerRef} onCommit={(v) => edit((d) => { d.meta.offerRef = v.trim(); })} />
        <BoundField label="Accompagnateur sur site" value={insp.meta.escort} onCommit={(v) => edit((d) => { d.meta.escort = v.trim(); })} />
        <BoundField label="Intervenants PHIATEC" value={insp.inspector} onCommit={(v) => edit((d) => { d.inspector = v.trim(); })} />
        <BoundField label="Dernier jour d'intervention (AAAA-MM-JJ)" hint="Si l'intervention a duré plusieurs jours." value={insp.meta.dateEnd} keyboardType="numbers-and-punctuation"
          onCommit={(v) => { const t = v.trim(); if (t && !isIsoDate(t)) { toast('Date au format AAAA-MM-JJ.', true); return; } edit((d) => { d.meta.dateEnd = t; }); }} />
        <BoundField label="Mention légale de pied de page" hint="Reprise en bas de chaque page du rapport, avec la N/Réf. à gauche et le numéro de page à droite." value={insp.meta.footer} multiline onCommit={(v) => edit((d) => { d.meta.footer = v.trim(); })} />
        <FooterPreview insp={insp} />
      </Section>

      <Section title="1. Objet, 2. Référentiel, 4. Conditions et limites">
        <BoundField label="Objet et contexte" value={r.scope} multiline onCommit={(v) => edit((d) => { d.report.scope = v; })} />
        <BoundField label="Référentiel" value={r.referential} multiline onCommit={(v) => edit((d) => { d.report.referential = v; })} />
        <BoundField label="Conditions d'inspection" value={r.conditions} multiline onCommit={(v) => edit((d) => { d.report.conditions = v; })} />
        <BoundField label="Limites de contrôle" hint="Les emplacements signalés incomplets sont ajoutés automatiquement." value={r.limits} multiline onCommit={(v) => edit((d) => { d.report.limits = v; })} />
      </Section>

      <Section title="3. Terminologie : schéma">
        <Text style={font.small}>
          Le schéma s'affiche au-dessus de la liste numérotée des 17 éléments (INRS ED 771). Choisissez l'image dont les numéros correspondent à cette liste.
        </Text>
        {r.termImageId && photoUris[r.termImageId] ? (
          <Image source={{ uri: photoUris[r.termImageId] }} style={styles.termImage} resizeMode="contain" accessibilityLabel="Schéma de terminologie" />
        ) : (
          <Text style={font.small}>Aucun schéma : le rapport n'affiche que la liste.</Text>
        )}
        <Row>
          <Button label={r.termImageId ? 'Remplacer le schéma' : 'Choisir le schéma'} icon="image-outline" busy={busy === 'term'} onPress={() => run('term', pickTermImage)} />
          {r.termImageId ? <Button label="Retirer" kind="danger" onPress={removeTermImage} /> : null}
        </Row>
      </Section>

      <Section title="4. Identification des rayonnages">
        <BoundField label="Fabricant" value={insp.install.manufacturer} onCommit={(v) => edit((d) => { d.install.manufacturer = v.trim(); })} />
        <BoundField label="Modèle ou type" value={insp.install.model} onCommit={(v) => edit((d) => { d.install.model = v.trim(); })} />
        <BoundField label="Configuration" value={insp.install.config} multiline onCommit={(v) => edit((d) => { d.install.config = v; })} />
        <BoundField label="Caractéristiques des composants" value={insp.install.components} multiline onCommit={(v) => edit((d) => { d.install.components = v; })} />
        <Text style={font.h3}>Repères matériel</Text>
        <Text style={font.small}>Un constat peut pointer un repère (LS1, E2…) ; les pièces à prévoir se regroupent alors par repère.</Text>
        {insp.materials.map((m) => (
          <View key={m.id} style={styles.material}>
            <Row>
              <TextInput style={[styles.input, { width: 80, fontWeight: '700' }]} defaultValue={m.code} maxLength={12} autoCapitalize="characters"
                onEndEditing={(e) => {
                  const v = e.nativeEvent.text.trim();
                  if (!v || v === m.code) return;
                  if (insp.materials.some((x) => x.id !== m.id && x.code === v)) { toast(`Le repère « ${v} » existe déjà.`, true); return; }
                  setMaterial(m.id, { code: v });
                }} />
              <TextInput style={[styles.input, { flex: 1 }]} defaultValue={m.label} placeholder="Désignation" placeholderTextColor="#9AA0B8" onEndEditing={(e) => setMaterial(m.id, { label: e.nativeEvent.text.trim() })} />
              <IconButton icon="trash-outline" danger label={`Supprimer le repère ${m.code}`} onPress={async () => {
                const used = insp.findings.filter((f) => f.materialId === m.id).length;
                if (used && !(await confirm({ title: `Supprimer le repère ${m.code} ?`, message: `${used} constat(s) y font référence ; ils garderont leur composant.`, okLabel: 'Supprimer', danger: true }))) return;
                edit((d) => { d.materials = d.materials.filter((x) => x.id !== m.id); d.findings.forEach((f) => { if (f.materialId === m.id) f.materialId = ''; }); });
              }} />
            </Row>
            <Row>
              <TextInput style={[styles.input, { flex: 1 }]} defaultValue={m.section} placeholder="Section" placeholderTextColor="#9AA0B8" onEndEditing={(e) => setMaterial(m.id, { section: e.nativeEvent.text.trim() })} />
              <TextInput style={[styles.input, { flex: 1 }]} defaultValue={m.dims} placeholder="Dimensions" placeholderTextColor="#9AA0B8" onEndEditing={(e) => setMaterial(m.id, { dims: e.nativeEvent.text.trim() })} />
              <TextInput style={[styles.input, { flex: 1 }]} defaultValue={m.finish} placeholder="Finition" placeholderTextColor="#9AA0B8" onEndEditing={(e) => setMaterial(m.id, { finish: e.nativeEvent.text.trim() })} />
            </Row>
          </View>
        ))}
        <Button label="Ajouter un repère" icon="add" onPress={() => edit((d) => {
          const codes = d.materials.map((x) => x.code);
          d.materials.push({ id: newId('mat'), code: codes.length ? nextFreeLike(codes[codes.length - 1], codes) : 'R1', label: '', section: '', dims: '', finish: '' });
        })} />
      </Section>

      <Section title="5. Méthodologie et grille de criticité">
        <BoundField label="Méthodologie" value={r.method} multiline onCommit={(v) => edit((d) => { d.report.method = v; })} />
        <BoundField label="Grille d'évaluation" value={r.grid} multiline onCommit={(v) => edit((d) => { d.report.grid = v; })} />
      </Section>

      <Section title={`Pièces à prévoir (${parts.length})`}>
        {parts.length ? parts.map((p) => (
          <View key={p.key} style={styles.material}>
            <Text style={[font.body, { fontWeight: '700' }]}>{p.component} · {p.action}</Text>
            {p.ref ? <Text style={font.small}>{p.ref}</Text> : null}
            <Text style={font.small}>Proposé : {p.proposed} (constats {p.refs.slice(0, 8).join(', ')}{p.refs.length > 8 ? '…' : ''})</Text>
            <Row>
              <TextInput style={[styles.input, { width: 90 }]} defaultValue={String(p.qty)} keyboardType="number-pad"
                onEndEditing={(e) => { const t = e.nativeEvent.text.trim(); edit((d) => { (d.parts[p.key] ??= {}).qty = t === '' ? '' : Math.max(0, Math.round(Number(t) || 0)); }); }} />
              <TextInput style={[styles.input, { flex: 1 }]} defaultValue={p.charac} placeholder="Caractéristiques" placeholderTextColor="#9AA0B8"
                onEndEditing={(e) => { const t = e.nativeEvent.text.trim(); edit((d) => { (d.parts[p.key] ??= {}).charac = t; }); }} />
            </Row>
            <Row>
              <Switch value={p.ok} onValueChange={(v) => edit((d) => { (d.parts[p.key] ??= {}).ok = v; })} />
              <Text style={font.body}>{p.ok ? 'Quantité confirmée' : 'À confirmer'}</Text>
            </Row>
          </View>
        )) : <Text style={font.small}>Aucun constat « à ajouter » ou « à remplacer ».</Text>}
      </Section>

      <Section title="7. Conclusion" open>
        <TextInput
          style={[styles.input, styles.conclusion, r.validated && { backgroundColor: colors.sky50 }]}
          multiline
          editable={!r.validated}
          defaultValue={r.conclusion}
          key={r.conclusion /* recharge le champ quand la formule type est insérée */}
          placeholder="Conclusion technique rédigée par l'intervenant"
          placeholderTextColor="#9AA0B8"
          onEndEditing={(e) => { if (e.nativeEvent.text !== r.conclusion) edit((d) => { d.report.conclusion = e.nativeEvent.text; }); }}
        />
        <Button label="Insérer la formule d'avis type" icon="document-text-outline" disabled={r.validated}
          onPress={() => edit((d) => { d.report.conclusion = d.report.conclusion.trim() ? `${d.report.conclusion.trim()}\n\n${DEFAULT_AVIS}` : DEFAULT_AVIS; })} />
        <Row>
          <Switch value={r.validated} onValueChange={validate} />
          <Text style={[font.body, { flex: 1 }]}>
            {r.validated ? `Validée par ${r.validatedBy || '—'} le ${fmtDateTime(r.validatedAt)}` : 'Conclusion validée par l’intervenant'}
          </Text>
        </Row>
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md, paddingBottom: space.xl * 2 },
  input: { minHeight: 44, borderWidth: 1, borderColor: colors.line, borderRadius: radius.control, paddingHorizontal: space.md, fontSize: 15, color: colors.ink, backgroundColor: colors.white },
  material: { borderWidth: 1, borderColor: colors.lineSoft, borderRadius: radius.control, padding: space.md, gap: space.sm },
  conclusion: { minHeight: 180, paddingTop: space.md, textAlignVertical: 'top' },
  termImage: { width: '100%', height: 260, borderRadius: radius.control, backgroundColor: colors.sky50 },
});
