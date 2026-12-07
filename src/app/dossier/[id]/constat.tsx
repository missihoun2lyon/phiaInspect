/**
 * Saisie ou modification d'un constat. Ouvert en fenêtre au-dessus de l'inspection.
 * Paramètres : `findingId` (modification), `favorite` (nouveau constat prérempli par un favori)
 * ou `copyOf` + `from` (nouveau constat repris d'un autre : « Même défaut ici » ou « Copier vers… »).
 */
import * as ImagePicker from 'expo-image-picker';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ACTIONS, DEFECTS, MAX_PHOTOS_PER_FINDING, MAX_QUICK, SEVERITIES, SIDES, UNITS } from '../../../domain/catalogues';
import {
  addFindings, codesToParts, draftCopyOf, draftFromFinding, findingRef, locCodes, newDraft, removeFinding, suggestSeverity, updateFinding, validateDraft,
  type FindingDraft,
} from '../../../domain/findings';
import { allAisles, allComponents, findAisle, levelLabel, levelsForAisle, levelsForPos, slotExists } from '../../../domain/inspection';
import { constatHref } from '../../../navigation';
import { useDossierStore, useInspection } from '../../../state/dossierStore';
import { Button, Card, Chip, Chips, Empty, Field, Label, Row } from '../../../ui/components';
import { confirm, inform } from '../../../ui/dialogs';
import { colors, font, radius, severityColors, space, TAP } from '../../../ui/theme';
import { toast } from '../../../ui/toast';

export default function FindingScreen() {
  const params = useLocalSearchParams<{ findingId?: string; favorite?: string; copyOf?: string; from?: string }>();
  const insp = useInspection();
  const mutate = useDossierStore((s) => s.mutate);
  const addPhoto = useDossierStore((s) => s.addPhoto);
  const discardPhotos = useDossierStore((s) => s.discardPhotos);
  const photoUris = useDossierStore((s) => s.photoUris);

  const original = params.findingId ? insp.findings.find((f) => f.id === params.findingId) ?? null : null;
  const isNew = !params.findingId;
  const source = params.copyOf ? insp.findings.find((f) => f.id === params.copyOf) ?? null : null;
  const copyHere = params.from === 'here';
  const [draft, setDraft] = useState<FindingDraft | null>(() =>
    original ? draftFromFinding(original)
      : source ? draftCopyOf(insp, source, copyHere ? 'selection' : 'source')
        : newDraft(insp, params.favorite != null ? Number(params.favorite) : undefined),
  );
  const [errors, setErrors] = useState<string[]>([]);
  // Une copie part de l'emplacement d'origine : la localisation est ouverte pour la changer tout de suite
  const [showLoc, setShowLoc] = useState(!!source && !copyHere);
  const [showCatalogue, setShowCatalogue] = useState(false);
  const [showDetails, setShowDetails] = useState(!isNew);
  const [customComp, setCustomComp] = useState('');
  const [sevHint, setSevHint] = useState(isNew && draft?.severity === 'rouge');
  const [photoBusy, setPhotoBusy] = useState(false);

  // Photos ajoutées pendant cette saisie : effacées si l'on quitte sans enregistrer
  const addedPhotos = useRef<string[]>([]);
  const saved = useRef(false);
  useEffect(() => () => {
    if (!saved.current && addedPhotos.current.length) void discardPhotos(addedPhotos.current);
  }, [discardPhotos]);

  if (!draft) {
    return (
      <Empty title={params.findingId ? 'Constat introuvable' : 'Choisissez d’abord une position et un niveau'}>
        <Button label="Fermer" onPress={() => router.back()} />
      </Empty>
    );
  }

  const set = <K extends keyof FindingDraft>(k: K, v: FindingDraft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const toggleIn = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : list.concat(v));

  const pick = (k: 'component' | 'defect', v: string) => {
    const next = { ...draft, [k]: v };
    const sg = suggestSeverity(next.component, next.defect);
    // La couleur proposée ne remplace jamais un choix fait par l'inspecteur
    if (sg && next.severity === 'aq') {
      next.severity = sg;
      setSevHint(true);
    }
    setDraft(next);
  };

  const quick = draft.component && !insp.quick.includes(draft.component) ? insp.quick.concat(draft.component) : insp.quick;
  const hit = findAisle(insp, draft.aisleId);
  // Une seule travée : seulement ses niveaux (une travée peut être moins haute que son allée)
  const onePos = draft.posIds.length <= 1 ? hit?.aisle.positions.find((p) => p.id === draft.posId) : undefined;
  const levels = onePos ? levelsForPos(insp, hit?.cell, hit?.aisle, onePos) : levelsForAisle(insp, hit?.cell, hit?.aisle);
  const posCodes = hit ? hit.aisle.positions.filter((p) => draft.posIds.includes(p.id)).map((p) => p.code) : [];
  const many = isNew && draft.posIds.length > 1;

  const addPhotos = async (source: 'camera' | 'library') => {
    const room = MAX_PHOTOS_PER_FINDING - draft.photoIds.length;
    if (room <= 0) { toast(`${MAX_PHOTOS_PER_FINDING} photographies au plus par constat.`, true); return; }
    const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      inform('Autorisation refusée', source === 'camera' ? "Autorisez l'appareil photo dans les réglages du téléphone." : "Autorisez l'accès aux photos dans les réglages du téléphone.");
      return;
    }
    const res = source === 'camera'
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsMultipleSelection: true, selectionLimit: room });
    if (res.canceled) return;
    setPhotoBusy(true);
    try {
      const ids: string[] = [];
      for (const a of res.assets.slice(0, room)) {
        const id = await addPhoto(a.uri, a.fileName ?? '');
        ids.push(id);
        addedPhotos.current.push(id);
      }
      setDraft((d) => (d ? { ...d, photoIds: d.photoIds.concat(ids) } : d));
    } catch (e) {
      inform('Photo non enregistrée', e instanceof Error ? e.message : String(e));
    } finally {
      setPhotoBusy(false);
    }
  };

  const save = async () => {
    const errs = validateDraft(insp, draft);
    setErrors(errs);
    if (errs.length) return;
    let label = '';
    let removed: string[] = [];
    let count = 1;
    let skipped: string[] = [];
    mutate((d) => {
      if (isNew) {
        const created = addFindings(d, draft);
        count = created.length;
        skipped = (hit?.aisle.positions ?? []).filter((p) => draft.posIds.includes(p.id) && !created.some((f) => f.posId === p.id)).map((p) => p.code);
        label = created.length > 1 ? `${findingRef(created[0])} à ${findingRef(created[created.length - 1])}` : findingRef(created[0]);
      } else if (params.findingId) {
        const r = updateFinding(d, params.findingId, draft);
        if (r) { label = findingRef(r.finding); removed = r.removedPhotos; }
      }
    });
    saved.current = true;
    // Photos retirées du constat, y compris celles prises puis retirées pendant cette saisie
    const dropped = removed.concat(addedPhotos.current.filter((p) => !draft.photoIds.includes(p)));
    if (dropped.length) await discardPhotos(dropped);
    const gap = skipped.length ? ` ${skipped.join(', ')} sautée${skipped.length > 1 ? 's' : ''} : pas de niveau choisi sur ${skipped.length > 1 ? 'ces travées' : 'cette travée'}.` : '';
    toast((count > 1 ? `${count} constats enregistrés (${label}), un par travée.` : `Constat ${label} ${isNew ? 'enregistré' : 'mis à jour'}.`) + gap);
    router.back();
  };

  const remove = async () => {
    if (!original) return;
    const ok = await confirm({ title: `Supprimer le constat ${findingRef(original)} ?`, message: 'Ses photographies seront supprimées. Le numéro ne sera pas réattribué.', okLabel: 'Supprimer le constat', danger: true });
    if (!ok) return;
    let freed: string[] = [];
    mutate((d) => { freed = removeFinding(d, original.id); });
    saved.current = true;
    await discardPhotos([...freed, ...addedPhotos.current]);
    toast(`Constat ${findingRef(original)} supprimé.`);
    router.back();
  };

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: source ? (copyHere ? 'Même défaut ici' : 'Copier un constat') : isNew ? 'Nouvelle anomalie' : `Constat ${original ? findingRef(original) : ''}` }} />
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        {errors.length ? (
          <View style={styles.errors} accessibilityLiveRegion="assertive">
            <Text style={{ fontWeight: '700', color: colors.red }}>À corriger avant d'enregistrer</Text>
            {errors.map((e) => <Text key={e} style={{ color: colors.red }}>• {e}</Text>)}
          </View>
        ) : null}

        {source ? (
          <View style={styles.copyBanner}>
            <Text style={{ fontWeight: '700', color: colors.navy900 }}>
              {copyHere ? `Même défaut que le constat ${findingRef(source)}` : `Copie du constat ${findingRef(source)}`}
            </Text>
            <Text style={font.small}>
              {copyHere
                ? "Composant, défaut, criticité, action et quantité sont repris. Vérifiez, ajoutez la photo de cet endroit, puis enregistrez."
                : 'Choisissez ci-dessous la nouvelle allée, les travées et les niveaux. Composant, défaut, criticité, action et quantité sont repris.'}
            </Text>
            {source.photoIds.length ? (
              <Pressable
                style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center', minHeight: 40 }}
                onPress={() => set('photoIds', draft.photoIds.some((p) => source.photoIds.includes(p))
                  ? draft.photoIds.filter((p) => !source.photoIds.includes(p))
                  : source.photoIds.concat(draft.photoIds).slice(0, MAX_PHOTOS_PER_FINDING))}
              >
                <Text style={{ fontSize: 20 }}>{draft.photoIds.some((p) => source.photoIds.includes(p)) ? '☑' : '☐'}</Text>
                <Text style={font.body}>Reprendre {source.photoIds.length > 1 ? `ses ${source.photoIds.length} photos` : 'sa photo'}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <Card>
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={font.small}>Localisation</Text>
              <Text style={styles.loc}>
                {many && hit
                  ? [hit.cell.code, hit.aisle.code, posCodes.join(', '), ...codesToParts(locCodes(insp, draft), draft).slice(3)].join('  ›  ')
                  : codesToParts(locCodes(insp, draft), draft).join('  ›  ')}
              </Text>
              {many ? <Text style={font.small}>Un constat sera créé pour chacune des {draft.posIds.length} travées, avec les mêmes informations et photos.</Text> : null}
            </View>
            <Button label={showLoc ? 'Replier' : 'Modifier'} onPress={() => setShowLoc(!showLoc)} />
          </Row>
          {showLoc ? (
            <View style={{ gap: space.sm }}>
              <Label>Cellule et allée</Label>
              <Chips scroll>
                {allAisles(insp).map(({ cell, aisle }) => (
                  <Chip key={aisle.id} small label={`${cell.code} › ${aisle.code}`} on={aisle.id === draft.aisleId}
                    onPress={() => {
                      const first = aisle.positions[0]?.id ?? null;
                      const keep = levelsForAisle(insp, cell, aisle).map((l) => l.id);
                      setDraft({ ...draft, cellId: cell.id, aisleId: aisle.id, posId: first, posIds: first ? [first] : [], levelIds: draft.levelIds.filter((id) => keep.includes(id)) });
                    }} />
                ))}
              </Chips>
              <Label>{isNew ? 'Travées (plusieurs possibles)' : 'Position'}</Label>
              {hit?.aisle.positions.length ? (
                <Chips scroll>
                  {hit.aisle.positions.map((p) => (
                    <Chip key={p.id} small label={p.code} on={draft.posIds.includes(p.id)} onPress={() => {
                      if (!isNew) {
                        // Une travée moins haute perd les niveaux qu'elle n'a pas
                        setDraft({ ...draft, posId: p.id, posIds: [p.id], levelIds: draft.levelIds.filter((l) => slotExists(insp, p.id, l)) });
                        return;
                      }
                      const next = draft.posIds.includes(p.id) ? draft.posIds.filter((x) => x !== p.id) : draft.posIds.concat(p.id);
                      if (!next.length) return;
                      // Les constats sont créés dans l'ordre de l'allée
                      const ordered = hit.aisle.positions.map((q) => q.id).filter((id) => next.includes(id));
                      setDraft({ ...draft, posId: ordered[0], posIds: ordered });
                    }} />
                  ))}
                </Chips>
              ) : <Text style={font.small}>Aucune position dans cette allée.</Text>}
              <Label>Niveaux concernés</Label>
              <Chips>
                {levels.map((l) => <Chip key={l.id} small label={levelLabel(insp, l)} on={draft.levelIds.includes(l.id)} onPress={() => set('levelIds', toggleIn(draft.levelIds, l.id))} />)}
              </Chips>
              <Label optional>Repère complémentaire</Label>
              <Chips>
                {SIDES.map((s) => <Chip key={s} small label={s} on={draft.sides.includes(s)} onPress={() => set('sides', SIDES.filter((x) => x === s ? !draft.sides.includes(s) : draft.sides.includes(x)))} />)}
              </Chips>
              <TextInput style={styles.input} value={draft.marker} onChangeText={(t) => set('marker', t)} placeholder="00A, D1, T1…" placeholderTextColor="#9AA0B8" maxLength={30} autoCapitalize="characters" />
            </View>
          ) : null}
        </Card>

        <Card>
          <Label required>Composant concerné</Label>
          <Chips>
            {quick.map((c) => <Chip key={c} label={c} on={draft.component === c} onPress={() => pick('component', c)} />)}
            <Chip dashed label={showCatalogue ? 'Fermer le catalogue' : 'Catalogue complet'} onPress={() => setShowCatalogue(!showCatalogue)} />
          </Chips>
          {showCatalogue ? (
            <View style={{ gap: 4 }}>
              {allComponents(insp).map((c) => {
                const starred = insp.quick.includes(c);
                return (
                  <View key={c} style={[styles.catItem, draft.component === c && { borderColor: colors.navy800, backgroundColor: colors.sky50 }]}>
                    <Pressable style={{ flex: 1, minHeight: TAP, justifyContent: 'center' }} onPress={() => pick('component', c)}>
                      <Text style={font.body}>{c}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityLabel={starred ? 'Retirer des composants courants' : 'Afficher parmi les composants courants'}
                      onPress={() => {
                        if (!starred && insp.quick.length >= MAX_QUICK) { toast(`${MAX_QUICK} composants courants au plus.`, true); return; }
                        mutate((d) => { d.quick = starred ? d.quick.filter((x) => x !== c) : d.quick.concat(c); });
                      }}
                      style={{ width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Text style={{ fontSize: 22, color: starred ? colors.brand : colors.sky300 }}>★</Text>
                    </Pressable>
                  </View>
                );
              })}
              <Row>
                <TextInput style={[styles.input, { flex: 1 }]} value={customComp} onChangeText={setCustomComp} placeholder="Autre composant…" placeholderTextColor="#9AA0B8" maxLength={60} />
                <Button label="Ajouter" onPress={() => {
                  const v = customComp.trim();
                  if (!v) return;
                  if (!allComponents(insp).includes(v)) mutate((d) => { d.customComponents.push(v); });
                  pick('component', v);
                  setCustomComp('');
                }} />
              </Row>
              <Text style={font.small}>L'étoile choisit les composants affichés en premier ({MAX_QUICK} au plus).</Text>
            </View>
          ) : null}

          {insp.materials.length ? (
            <>
              <Label optional>Repère matériel</Label>
              <Chips>
                {insp.materials.map((m) => <Chip key={m.id} small label={`${m.code} ${m.label}`} on={draft.materialId === m.id} onPress={() => set('materialId', draft.materialId === m.id ? '' : m.id)} />)}
              </Chips>
            </>
          ) : null}

          <Label required>Nature du défaut</Label>
          <Chips>{DEFECTS.map((x) => <Chip key={x} label={x} on={draft.defect === x} onPress={() => pick('defect', x)} />)}</Chips>
          {draft.defect === 'Autre' ? <TextInput style={styles.input} value={draft.defectText} onChangeText={(t) => set('defectText', t)} placeholder="Décrivez le défaut" placeholderTextColor="#9AA0B8" maxLength={80} /> : null}

          <Label required>Criticité</Label>
          <View style={styles.sevGrid}>
            {SEVERITIES.map((s) => {
              const on = draft.severity === s.id;
              return (
                <Pressable key={s.id} onPress={() => { set('severity', s.id); setSevHint(false); }} accessibilityRole="button" accessibilityState={{ selected: on }}
                  style={[styles.sev, on && { borderColor: severityColors[s.id].solid, backgroundColor: severityColors[s.id].bg }]}>
                  <View style={[styles.sevDot, { backgroundColor: severityColors[s.id].solid }]} />
                  <Text style={[font.body, { fontWeight: on ? '700' : '500' }]}>{s.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={font.small}>{sevHint ? "Couleur proposée d'après la grille de criticité PHIATEC. Vous pouvez la changer." : "Choix de l'inspecteur selon le référentiel de l'intervention."}</Text>

          <Label optional>Action préconisée</Label>
          <Chips>{ACTIONS.map((x) => <Chip key={x} small label={x} on={draft.action === x} onPress={() => set('action', draft.action === x ? '' : x)} />)}</Chips>
          {draft.action === 'Autre' ? <TextInput style={styles.input} value={draft.actionText} onChangeText={(t) => set('actionText', t)} placeholder="Précisez l'action" placeholderTextColor="#9AA0B8" maxLength={80} /> : null}
        </Card>

        <Card>
          <Label optional>{`Photographies, ${draft.photoIds.length} sur ${MAX_PHOTOS_PER_FINDING}`}</Label>
          <Row>
            <Button label="Prendre une photo" icon="camera-outline" busy={photoBusy} onPress={() => addPhotos('camera')} style={{ flexGrow: 1 }} />
            <Button label="Galerie" icon="images-outline" disabled={photoBusy} onPress={() => addPhotos('library')} />
          </Row>
          {draft.photoIds.length ? (
            <View style={styles.thumbs}>
              {draft.photoIds.map((pid) => (
                <View key={pid}>
                  {photoUris[pid] ? <Image source={{ uri: photoUris[pid] }} style={styles.thumb} /> : <View style={[styles.thumb, { alignItems: 'center', justifyContent: 'center' }]}><Text style={font.small}>Absente</Text></View>}
                  <Pressable style={styles.thumbRemove} accessibilityLabel="Retirer la photographie" onPress={() => set('photoIds', draft.photoIds.filter((x) => x !== pid))}>
                    <Text style={{ color: colors.white, fontWeight: '700' }}>✕</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
        </Card>

        <Card>
          <Pressable onPress={() => setShowDetails(!showDetails)} style={{ minHeight: 36, justifyContent: 'center' }}>
            <Text style={[font.h3, { fontSize: 15 }]}>{showDetails ? '▾' : '▸'} Détails facultatifs : description, mesure, quantité, référence</Text>
          </Pressable>
          {showDetails ? (
            <View style={{ gap: space.md }}>
              <Field label="Description" value={draft.desc} onChangeText={(t) => set('desc', t)} multiline />
              <Label>Mesure</Label>
              <Row>
                <TextInput style={[styles.input, { width: 110 }]} value={draft.measure} onChangeText={(t) => set('measure', t)} keyboardType="decimal-pad" placeholder="12" placeholderTextColor="#9AA0B8" />
                <Chips>{UNITS.map((u) => <Chip key={u} small label={u} on={draft.unit === u} onPress={() => set('unit', u)} />)}</Chips>
              </Row>
              <Field label="Quantité d'éléments concernés" value={draft.qty} onChangeText={(t) => set('qty', t)} keyboardType="number-pad" />
              <Field label="Référence technique de la pièce" value={draft.partRef} onChangeText={(t) => set('partRef', t)} maxLength={80} />
              <Field label="Observations complémentaires" value={draft.notes} onChangeText={(t) => set('notes', t)} multiline />
              <Pressable onPress={() => set('addToFavorites', !draft.addToFavorites)} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center', minHeight: 40 }}>
                <Text style={{ fontSize: 20 }}>{draft.addToFavorites ? '☑' : '☐'}</Text>
                <Text style={font.body}>Ajouter ce couple composant et défaut aux favoris</Text>
              </Pressable>
            </View>
          ) : null}
        </Card>

        {!isNew && original ? (
          <Button label="Copier vers d'autres emplacements" icon="copy-outline"
            onPress={() => router.replace(constatHref(insp.id, { copyOf: original.id, from: 'source' }))} />
        ) : null}
        {!isNew ? <Button label="Supprimer le constat" icon="trash-outline" kind="danger" onPress={remove} /> : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button label="Annuler" style={{ flex: 1 }} onPress={() => router.back()} />
        <Button label="Enregistrer" kind="primary" icon="checkmark" style={{ flex: 2 }} onPress={save} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md, paddingBottom: 100 },
  copyBanner: { borderWidth: 1, borderColor: colors.sky300, backgroundColor: colors.sky50, borderRadius: radius.control, padding: space.md, gap: 4 },
  errors: { borderWidth: 1, borderColor: '#F1C4C4', backgroundColor: colors.redBg, borderRadius: radius.control, padding: space.md, gap: 2 },
  loc: { fontSize: 17, fontWeight: '700', color: colors.navy900 },
  input: { minHeight: TAP, borderWidth: 1, borderColor: colors.line, borderRadius: radius.control, paddingHorizontal: space.md, fontSize: 16, color: colors.ink, backgroundColor: colors.white },
  catItem: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.lineSoft, borderRadius: radius.control, paddingLeft: space.md },
  sevGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sev: { flexGrow: 1, flexBasis: '45%', minHeight: TAP, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, borderWidth: 2, borderColor: colors.line, borderRadius: radius.control, backgroundColor: colors.white },
  sevDot: { width: 16, height: 16, borderRadius: 8 },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  thumb: { width: 88, height: 88, borderRadius: 8, backgroundColor: colors.sky100 },
  thumbRemove: { position: 'absolute', top: 4, right: 4, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: space.sm, padding: space.md, backgroundColor: 'rgba(245,245,250,0.97)', borderTopWidth: 1, borderTopColor: colors.line },
});
