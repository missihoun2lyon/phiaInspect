/**
 * Inspection sur le terrain : choisir l'allée, avancer de position en position, toucher un niveau,
 * puis noter « sans anomalie », « incomplet » ou ajouter une anomalie.
 */
import { router } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SIDES, SLOT_LABEL } from '../../../../domain/catalogues';
import { checkCode } from '../../../../domain/codes';
import { produce } from 'immer';
import { clearMarks, codesToParts, findingRef, lastFinding, locCodes, markIncomplete, markOk, slotInfo, slotKey } from '../../../../domain/findings';
import {
  addPosition, aisleLevelCount, findingsOnPosition, findingsOutsideSlots, levelLabel, posLevelCount, removePosition, resolveSelection, setAisleLevels,
  setPosLevels, slotExists, suggestNextPosition, topLevel,
} from '../../../../domain/inspection';
import type { Finding } from '../../../../domain/types';
import { plural } from '../../../../domain/utils';
import { constatHref, dossierHref } from '../../../../navigation';
import { FindingCard } from '../../../../features/findings/FindingCard';
import { RackGrid, RackLegend } from '../../../../features/inspection/RackGrid';
import { useDossierStore, useInspection } from '../../../../state/dossierStore';
import { Button, Card, Chip, Chips, Empty, IconButton, Label, Row, SectionTitle } from '../../../../ui/components';
import { confirm, usePrompt } from '../../../../ui/dialogs';
import { colors, font, radius, space, TAP } from '../../../../ui/theme';
import { toast } from '../../../../ui/toast';

export default function InspectionScreen() {
  const insp = useInspection();
  const id = insp.id;
  const mutate = useDossierStore((s) => s.mutate);
  const discardPhotos = useDossierStore((s) => s.discardPhotos);
  const photoUris = useDossierStore((s) => s.photoUris);
  const multi = useDossierStore((s) => s.multiLevel);
  const setMulti = useDossierStore((s) => s.setMultiLevel);
  const multiPos = useDossierStore((s) => s.multiPos);
  const setMultiPos = useDossierStore((s) => s.setMultiPos);
  const [promptEl, ask] = usePrompt();

  const sel = resolveSelection(insp);
  const { cell, aisle, pos, posIds, levels, levelIds } = sel;

  /**
   * Toucher une case. Une seule travée : la case devient la sélection (ou s'ajoute aux niveaux en mode « plusieurs niveaux »).
   * Plusieurs travées : la travée s'ajoute à la sélection ; toucher de nouveau une case déjà choisie retire sa travée.
   */
  const selectSlot = useCallback((posId: string, levelId: string) => {
    const { multiLevel, multiPos: many } = useDossierStore.getState();
    mutate((d) => {
      const L = d.last;
      const current = resolveSelection(d).posIds;
      if (!many) {
        L.posIds = [];
        if (multiLevel && L.posId === posId) {
          L.levelIds = L.levelIds.includes(levelId) ? L.levelIds.filter((x) => x !== levelId) : L.levelIds.concat(levelId);
        } else {
          L.posId = posId;
          L.levelIds = [levelId];
        }
        return;
      }
      if (!current.includes(posId)) {
        L.posIds = current.concat(posId);
        L.posId = posId;
        L.levelIds = multiLevel ? Array.from(new Set(L.levelIds.concat(levelId))) : L.levelIds.includes(levelId) ? L.levelIds : [levelId];
      } else if (L.levelIds.includes(levelId) && current.length > 1 && !multiLevel) {
        L.posIds = current.filter((x) => x !== posId);
        L.posId = L.posIds[0];
      } else if (multiLevel) {
        L.posId = posId;
        L.levelIds = L.levelIds.includes(levelId) ? L.levelIds.filter((x) => x !== levelId) : L.levelIds.concat(levelId);
      } else {
        L.posId = posId;
        L.levelIds = [levelId];
      }
    });
  }, [mutate]);

  /** Toucher l'en-tête d'une travée : la choisir, ou l'ajouter / la retirer en mode « plusieurs travées ». */
  const selectPos = useCallback((posId: string) => {
    const many = useDossierStore.getState().multiPos;
    mutate((d) => {
      const L = d.last;
      if (!many) {
        L.posId = posId;
        L.posIds = [];
        return;
      }
      const current = resolveSelection(d).posIds;
      if (!current.includes(posId)) {
        L.posIds = current.concat(posId);
        L.posId = posId;
      } else if (current.length > 1) {
        L.posIds = current.filter((x) => x !== posId);
        if (L.posId === posId) L.posId = L.posIds[0];
      }
    });
  }, [mutate]);
  const openFinding = useCallback((f: Finding) => router.push(constatHref(id, { findingId: f.id })), [id]);

  if (!cell || !aisle) {
    return (
      <Empty title="Aucune allée à inspecter">
        <Text style={font.small}>Déclarez au moins une cellule et une allée dans l'onglet Site.</Text>
        <Button label="Ouvrir le site" kind="primary" onPress={() => router.navigate(dossierHref(id, 'site'))} />
      </Empty>
    );
  }

  const idx = pos ? aisle.positions.indexOf(pos) : -1;
  const next = suggestNextPosition(insp, aisle);
  const hasMark = posIds.some((p) => levelIds.some((l) => insp.slots[slotKey(p, l)]));
  const posCodes = aisle.positions.filter((p) => posIds.includes(p.id)).map((p) => p.code);
  const allPosOn = aisle.positions.length > 0 && posIds.length === aisle.positions.length;
  const here = pos ? findingsOnPosition(insp, pos.id).slice().sort((a, b) => a.num - b.num) : [];
  const markers = Array.from(new Set(insp.findings.map((f) => f.marker).filter(Boolean))).slice(-8);
  const allLevelsOn = levels.length > 0 && levels.every((l) => levelIds.includes(l.id));

  const levelCode = (lid: string) => { const lv = insp.levels.find((l) => l.id === lid); return lv ? levelLabel(insp, lv) : ''; };
  const last = lastFinding(insp);
  const aisleCount = aisleLevelCount(insp, cell, aisle);
  const ownHeight = pos?.levels ?? null;
  const heightText = !pos ? ''
    : posIds.length > 1
      ? `Hauteur des ${posIds.length} travées : ${Array.from(new Set(aisle.positions.filter((p) => posIds.includes(p.id)).map((p) => posLevelCount(insp, cell, aisle, p)))).sort((a, b) => a - b).join(', ')} niveaux hors sol`
      : `Hauteur de ${pos.code} : ${plural(posLevelCount(insp, cell, aisle, pos), 'niveau', 'niveaux')} hors sol${ownHeight == null ? ", comme l'allée" : ''}`;

  let status = '';
  if (!pos) status = 'Créez ou choisissez une position.';
  else if (!levelIds.length) status = 'Touchez un niveau sur le schéma.';
  else if (posIds.length > 1) status = `${plural(posIds.length, 'travée', 'travées')} × ${plural(levelIds.length, 'niveau', 'niveaux')} sélectionnés : chaque action s'applique à toutes.`;
  else if (levelIds.length > 1) status = `${plural(levelIds.length, 'niveau sélectionné', 'niveaux sélectionnés')}.`;
  else if (!slotExists(insp, pos.id, levelIds[0])) status = `Pas de niveau ${levelCode(levelIds[0])} sur ${pos.code} : la travée est moins haute.`;
  else {
    const info = slotInfo(insp, pos.id, levelIds[0]);
    status = SLOT_LABEL[info.st] + (info.mark?.st === 'inc' && info.mark.note ? ` : ${info.mark.note}` : '') + '.';
  }

  const needSlot = (): boolean => {
    if (!pos) { toast("Créez ou choisissez d'abord une position.", true); return false; }
    if (!levelIds.length) { toast("Touchez d'abord un niveau sur le schéma.", true); return false; }
    return true;
  };

  const onOk = () => {
    if (!needSlot() || !pos) return;
    let res = { done: 0, skipped: 0 };
    mutate((d) => { res = markOk(d, posIds, levelIds); });
    const where = posCodes.length > 1 ? plural(posCodes.length, 'travée', 'travées') : pos.code;
    if (res.done) toast(`${where} : ${plural(res.done, 'emplacement noté', 'emplacements notés')} sans anomalie relevée.${res.skipped ? ' Emplacements avec anomalie laissés tels quels.' : ''}`);
    else toast('Cet emplacement porte déjà une anomalie : il ne peut pas être noté sans anomalie.', true);
  };

  const onIncomplete = async () => {
    if (!needSlot() || !pos) return;
    const prev = insp.slots[slotKey(pos.id, levelIds[0])]?.note ?? '';
    const note = await ask({
      title: 'Contrôle incomplet ou non accessible', label: 'Motif (facultatif)', value: prev, okLabel: 'Signaler',
      placeholder: 'Palettes en débord, zone encombrée…', hint: "L'emplacement sera listé dans les limites de contrôle du rapport.",
    });
    if (note == null) return;
    mutate((d) => markIncomplete(d, posIds, levelIds, note));
    toast('Contrôle incomplet signalé.');
  };

  const onNewFinding = (favorite?: number) => {
    if (!needSlot()) return;
    router.push(constatHref(id, { favorite }));
  };

  const onAddNext = () => {
    let code = '';
    mutate((d) => {
      const p = addPosition(d, aisle.id);
      if (p) { d.last.posId = p.id; d.last.posIds = []; d.last.levelIds = []; code = p.code; }
    });
    toast(`Position ${code} créée.`);
  };

  const onAddCustom = async () => {
    const codes = aisle.positions.map((p) => p.code);
    const v = await ask({
      title: 'Position personnalisée', label: `Référence de la position dans l'allée ${aisle.code}`, placeholder: 'P038, I043, 00A…', maxLength: 20,
      okLabel: 'Créer la position', hint: 'Saisissez la référence affichée sur le rayonnage. La suivante sera proposée dans la même série.',
      validate: (x) => { const c = checkCode(x, codes, null, 'de la position'); return c.ok ? null : c.error; },
    });
    if (!v) return;
    mutate((d) => {
      const p = addPosition(d, aisle.id, v);
      if (p) { d.last.posId = p.id; d.last.posIds = []; d.last.levelIds = []; }
    });
  };

  const onDeletePos = async () => {
    if (!pos) return;
    const fs = findingsOnPosition(insp, pos.id);
    const marks = Object.keys(insp.slots).filter((k) => k.startsWith(pos.id + '|')).length;
    if (fs.length || marks) {
      const ok = await confirm({
        title: `Supprimer la position ${pos.code} ?`,
        message: fs.length
          ? `Elle porte ${plural(fs.length, 'constat', 'constats')}, qui seront supprimés avec leurs photographies, ainsi que les statuts de ses niveaux. Cette suppression est définitive.`
          : 'Les statuts de contrôle de ses niveaux seront effacés. Aucun constat n’y est rattaché.',
        okLabel: fs.length ? 'Supprimer la position et ses constats' : 'Supprimer la position',
        danger: true,
      });
      if (!ok) return;
    }
    let freed: string[] = [];
    mutate((d) => { freed = removePosition(d, pos.id); });
    await discardPhotos(freed);
    toast(`Position ${pos.code} supprimée${fs.length ? ` avec ${plural(fs.length, 'constat', 'constats')}` : ''}.`);
  };

  /** Hauteur propre de la travée (ou des travées sélectionnées). Vide = celle de l'allée. */
  const onSetHeight = async () => {
    if (!pos) return;
    const targets = aisle.positions.filter((p) => posIds.includes(p.id));
    const names = targets.map((p) => p.code).join(', ');
    const v = await ask({
      title: targets.length > 1 ? `Hauteur des travées ${names}` : `Hauteur de la travée ${pos.code}`,
      label: 'Nombre de niveaux hors sol', value: ownHeight != null && targets.length === 1 ? String(ownHeight) : '', placeholder: String(aisleCount),
      keyboardType: 'number-pad', okLabel: 'Enregistrer',
      hint: `Laissez vide pour reprendre la hauteur de l'allée ${aisle.code} (${aisleCount}). Les cases au-dessus apparaissent en gris et ne comptent pas dans l'avancement.`,
      validate: (x) => (x === '' || (/^\d+$/.test(x) && Number(x) <= 30) ? null : 'Entrez un nombre entier entre 0 et 30, ou laissez vide.'),
    });
    if (v == null) return;
    const n = v === '' ? null : Number(v);
    const ids = targets.map((p) => p.id);
    const lost = findingsOutsideSlots(produce(insp, (d) => setPosLevels(d, ids, n)));
    if (lost.length) {
      toast(`Impossible : ${plural(lost.length, 'constat est posé', 'constats sont posés')} plus haut (${lost.slice(0, 4).map(findingRef).join(', ')}). Déplacez-${lost.length > 1 ? 'les' : 'le'} d'abord.`, true);
      return;
    }
    mutate((d) => setPosLevels(d, ids, n));
    toast(n == null ? `${names} : hauteur de l'allée (${plural(aisleCount, 'niveau', 'niveaux')}).` : `${names} : ${plural(n, 'niveau', 'niveaux')} hors sol.`);
  };

  /** Ajoute un niveau à l'allée affichée seulement. Un nouveau niveau n'est créé dans le dossier que si aucune autre allée ne l'a déjà. */
  const onAddLevel = async () => {
    const n = aisleLevelCount(insp, cell, aisle) + 1;
    if (n <= topLevel(insp)) {
      mutate((d) => setAisleLevels(d, aisle.id, n));
      toast(`Allée ${aisle.code} : ${n} niveaux hors sol.`);
      return;
    }
    const def = insp.conv.levelPrefix + n;
    const v = await ask({
      title: 'Ajouter un niveau', label: 'Libellé du niveau', value: def, maxLength: 16, okLabel: 'Ajouter',
      validate: (x) => (!x ? 'Le libellé ne peut pas être vide.' : insp.levels.some((l) => levelLabel(insp, l) === x) ? 'Ce niveau existe déjà.' : null),
    });
    if (!v) return;
    mutate((d) => {
      setAisleLevels(d, aisle.id, n);
      const lv = d.levels.find((l) => l.n === n);
      if (lv) lv.label = v === def ? '' : v;
    });
    toast(`Niveau ${v} ajouté à l'allée ${aisle.code}.`);
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Card>
          <View style={styles.pickRow}>
          <Text style={styles.pickLabel}>Cellule</Text>
          <Chips scroll>
            {insp.cells.map((c) => (
              <Chip key={c.id} label={c.code} on={c.id === cell.id} onPress={() => mutate((d) => Object.assign(d.last, { cellId: c.id, aisleId: c.aisles[0]?.id ?? null, posId: null, posIds: [], levelIds: [] }))} />
            ))}
          </Chips>
          </View>
          <View style={styles.pickRow}>
          <Text style={styles.pickLabel}>Allée</Text>
          <Chips scroll>
            {cell.aisles.map((a) => (
              <Chip key={a.id} label={a.code} icon={a.done ? 'checkmark' : undefined} on={a.id === aisle.id} onPress={() => mutate((d) => Object.assign(d.last, { aisleId: a.id, posId: null, posIds: [], levelIds: [] }))} />
            ))}
          </Chips>
          </View>

          <Row>
            <IconButton icon="chevron-back" label="Position précédente" disabled={idx <= 0} onPress={() => mutate((d) => { d.last.posId = aisle.positions[idx - 1].id; d.last.posIds = []; })} />
            <IconButton icon="chevron-forward" label="Position suivante" disabled={idx < 0 || idx >= aisle.positions.length - 1} onPress={() => mutate((d) => { d.last.posId = aisle.positions[idx + 1].id; d.last.posIds = []; })} />
            <Button label={`Position ${next}`} icon="add" kind="primary" onPress={onAddNext} style={{ flexGrow: 1 }} />
            <Button label="Autre réf." onPress={onAddCustom} />
            {pos ? <IconButton icon="trash-outline" danger label={`Supprimer la position ${pos.code}`} onPress={onDeletePos} /> : null}
          </Row>

          {aisle.positions.length ? (
            <>
              <RackGrid insp={insp} aisle={aisle} levels={levels} posId={pos?.id ?? null} posIds={posIds} levelIds={levelIds} onSelectSlot={selectSlot} onSelectPos={selectPos} />
              <RackLegend />
              {pos ? (
                <View style={styles.heightRow}>
                  <Text style={[font.small, { flex: 1 }]}>{heightText}</Text>
                  <Button label="Modifier" icon="resize-outline" kind="ghost" onPress={onSetHeight} />
                </View>
              ) : null}
            </>
          ) : (
            <Empty title="Aucune position dans cette allée">
              <Text style={font.small}>Créez la première au moment où vous êtes devant.</Text>
            </Empty>
          )}

          {multiPos ? (
            <>
              <Label>Travées sélectionnées</Label>
              <Chips>
                <Chip small label="Toute l'allée" on={allPosOn} onPress={() => mutate((d) => {
                  if (allPosOn) { d.last.posIds = []; return; }
                  d.last.posIds = aisle.positions.map((p) => p.id);
                  d.last.posId = d.last.posId ?? aisle.positions[0]?.id ?? null;
                })} />
                <Text style={[font.small, { alignSelf: 'center' }]}>{posCodes.length ? posCodes.join(', ') : 'Touchez les en-têtes des travées'}</Text>
              </Chips>
            </>
          ) : null}

          <Label>Niveau</Label>
          <Chips>
            <Chip small label="Tous" on={allLevelsOn} onPress={() => {
              if (!pos) { toast("Créez ou choisissez d'abord une position.", true); return; }
              mutate((d) => { d.last.levelIds = allLevelsOn ? [] : levels.map((l) => l.id); });
              setMulti(!allLevelsOn && levels.length > 1);
            }} />
            {levels.map((lv) => (
              <Chip key={lv.id} small label={levelLabel(insp, lv)} on={levelIds.includes(lv.id)} onPress={() => mutate((d) => {
                const L = d.last;
                L.levelIds = multi ? (L.levelIds.includes(lv.id) ? L.levelIds.filter((x) => x !== lv.id) : L.levelIds.concat(lv.id)) : [lv.id];
              })} />
            ))}
            <Chip small dashed icon="add" label="" onPress={onAddLevel} />
          </Chips>
          <View style={styles.toggles}>
            <View style={styles.toggle}>
              <Switch value={multi} onValueChange={(v) => { setMulti(v); if (!v) mutate((d) => { d.last.levelIds = d.last.levelIds.slice(0, 1); }); }} />
              <Text style={font.body}>Plusieurs niveaux</Text>
            </View>
            <View style={styles.toggle}>
              <Switch value={multiPos} onValueChange={(v) => { setMultiPos(v); if (!v) mutate((d) => { d.last.posIds = []; }); }} />
              <Text style={font.body}>Plusieurs travées</Text>
            </View>
            <View style={styles.toggle}>
              <Switch value={aisle.done} onValueChange={(v) => { mutate((d) => { const a = d.cells.flatMap((c) => c.aisles).find((x) => x.id === aisle.id); if (a) a.done = v; }); toast(v ? `Allée ${aisle.code} déclarée terminée.` : `Allée ${aisle.code} rouverte.`); }} />
              <Text style={font.body}>Allée {aisle.code} terminée</Text>
            </View>
          </View>
        </Card>

        <Card>
          <View style={styles.here}>
            <Text style={font.small}>Emplacement sélectionné</Text>
            <Text style={styles.loc}>
              {posCodes.length > 1
                ? [cell.code, aisle.code, posCodes.join(', '), ...codesToParts(locCodes(insp, { aisleId: aisle.id, posId: pos?.id, levelIds }), sel).slice(3)].join('  ›  ')
                : codesToParts(locCodes(insp, { aisleId: aisle.id, posId: pos?.id, levelIds }), sel).join('  ›  ')}
            </Text>
            <Text style={font.small}>{status}</Text>
          </View>

          <Label optional>Repère complémentaire</Label>
          <Chips>
            {SIDES.map((s) => (
              <Chip key={s} small label={s} on={sel.sides.includes(s)} onPress={() => mutate((d) => {
                const L = d.last;
                L.sides = L.sides.includes(s) ? L.sides.filter((x) => x !== s) : SIDES.filter((x) => x === s || L.sides.includes(x));
              })} />
            ))}
          </Chips>
          <TextInput
            style={styles.marker}
            placeholder="Repère du site : 00A, D1, T1…"
            placeholderTextColor="#9AA0B8"
            value={sel.marker}
            maxLength={30}
            autoCapitalize="characters"
            onChangeText={(t) => mutate((d) => { d.last.marker = t; })}
          />
          {markers.length ? (
            <Chips scroll>
              {markers.map((m) => <Chip key={m} small label={m} on={sel.marker === m} onPress={() => mutate((d) => { d.last.marker = d.last.marker === m ? '' : m; })} />)}
            </Chips>
          ) : null}

          <Row>
            <Button label="Incomplet ou non accessible" icon="ban-outline" onPress={onIncomplete} style={{ flexGrow: 1 }} />
            {hasMark && pos ? <Button label="Effacer le statut" kind="ghost" onPress={() => mutate((d) => clearMarks(d, posIds, levelIds))} /> : null}
          </Row>

          {last ? (
            <>
              <Label>Reprendre le dernier constat</Label>
              <Chips>
                <Chip small icon="repeat" label={`Même défaut ici : ${last.component}, ${last.defect === 'Autre' ? last.defectText.toLowerCase() : last.defect.toLowerCase()} (${findingRef(last)})`}
                  onPress={() => { if (needSlot()) router.push(constatHref(id, { copyOf: last.id, from: 'here' })); }} />
              </Chips>
            </>
          ) : null}

          {insp.favorites.length ? (
            <>
              <Label>Défauts favoris</Label>
              <Chips>
                {insp.favorites.map((f, i) => <Chip key={`${f.component}-${f.defect}`} small icon="star-outline" label={`${f.component}, ${f.defect.toLowerCase()}`} onPress={() => onNewFinding(i)} />)}
              </Chips>
            </>
          ) : null}
        </Card>

        <Card>
          <SectionTitle>{pos ? `Constats sur ${pos.code}` : 'Constats de la position'}</SectionTitle>
          {here.length ? here.map((f) => <FindingCard key={f.id} insp={insp} finding={f} photoUris={photoUris} onPress={openFinding} />) : <Text style={font.small}>Aucun constat sur cette position.</Text>}
        </Card>
      </ScrollView>

      {/* Les deux gestes les plus fréquents restent toujours sous le pouce */}
      <View style={styles.sticky}>
        <Button label="Sans anomalie" icon="checkmark" kind="ok" big style={{ flex: 1 }} onPress={onOk} />
        <Button label="Anomalie" icon="add" kind="primary" big style={{ flex: 1 }} onPress={() => onNewFinding()} />
      </View>
      {promptEl}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md, paddingBottom: 110 },
  toggles: { gap: space.sm },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pickLabel: { width: 54, fontSize: 13, fontWeight: '700', color: colors.ink },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  heightRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  here: { backgroundColor: colors.sky50, borderRadius: radius.control, padding: space.md, gap: 2 },
  loc: { fontSize: 18, fontWeight: '700', color: colors.navy900 },
  marker: {
    minHeight: TAP, borderWidth: 1, borderColor: colors.line, borderRadius: radius.control, paddingHorizontal: space.md, fontSize: 16, color: colors.ink,
  },
  sticky: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: space.sm, padding: space.md,
    backgroundColor: 'rgba(245,245,250,0.97)', borderTopWidth: 1, borderTopColor: colors.line,
  },
});
