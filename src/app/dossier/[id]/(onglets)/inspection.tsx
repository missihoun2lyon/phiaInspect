/**
 * Inspection sur le terrain : choisir l'allée, avancer de position en position, toucher un niveau,
 * puis noter « sans anomalie », « incomplet » ou ajouter une anomalie.
 */
import { router } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SIDES, SLOT_LABEL } from '../../../../domain/catalogues';
import { checkCode } from '../../../../domain/codes';
import { clearMarks, codesToParts, locCodes, markIncomplete, markOk, slotInfo, slotKey } from '../../../../domain/findings';
import { addLevel, addPosition, findingsOnPosition, levelLabel, removePosition, resolveSelection, sortedLevels, suggestNextPosition } from '../../../../domain/inspection';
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
  const [promptEl, ask] = usePrompt();

  const sel = resolveSelection(insp);
  const { cell, aisle, pos, levelIds } = sel;
  const levels = sortedLevels(insp);

  const selectSlot = useCallback((posId: string, levelId: string) => {
    mutate((d) => {
      const L = d.last;
      if (useDossierStore.getState().multiLevel && L.posId === posId) {
        L.levelIds = L.levelIds.includes(levelId) ? L.levelIds.filter((x) => x !== levelId) : L.levelIds.concat(levelId);
      } else {
        L.posId = posId;
        L.levelIds = [levelId];
      }
    });
  }, [mutate]);
  const selectPos = useCallback((posId: string) => mutate((d) => { d.last.posId = posId; }), [mutate]);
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
  const hasMark = !!pos && levelIds.some((l) => insp.slots[slotKey(pos.id, l)]);
  const here = pos ? findingsOnPosition(insp, pos.id).slice().sort((a, b) => a.num - b.num) : [];
  const markers = Array.from(new Set(insp.findings.map((f) => f.marker).filter(Boolean))).slice(-8);
  const allLevelsOn = levels.length > 0 && levels.every((l) => levelIds.includes(l.id));

  let status = '';
  if (!pos) status = 'Créez ou choisissez une position.';
  else if (!levelIds.length) status = 'Touchez un niveau sur le schéma.';
  else if (levelIds.length > 1) status = `${plural(levelIds.length, 'niveau sélectionné', 'niveaux sélectionnés')}.`;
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
    mutate((d) => { res = markOk(d, pos.id, levelIds); });
    if (res.done) toast(`${pos.code} : ${plural(res.done, 'niveau noté', 'niveaux notés')} sans anomalie relevée.${res.skipped ? ' Niveaux avec anomalie laissés tels quels.' : ''}`);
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
    mutate((d) => markIncomplete(d, pos.id, levelIds, note));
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
      if (p) { d.last.posId = p.id; d.last.levelIds = []; code = p.code; }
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
      if (p) { d.last.posId = p.id; d.last.levelIds = []; }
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

  const onAddLevel = async () => {
    const n = Math.max(0, ...insp.levels.map((l) => l.n)) + 1;
    const def = insp.conv.levelPrefix + n;
    const v = await ask({
      title: 'Ajouter un niveau', label: 'Libellé du niveau', value: def, maxLength: 16, okLabel: 'Ajouter',
      validate: (x) => (!x ? 'Le libellé ne peut pas être vide.' : insp.levels.some((l) => levelLabel(insp, l) === x) ? 'Ce niveau existe déjà.' : null),
    });
    if (!v) return;
    mutate((d) => { const lv = addLevel(d); lv.label = v === def ? '' : v; });
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Card>
          <View style={styles.pickRow}>
          <Text style={styles.pickLabel}>Cellule</Text>
          <Chips scroll>
            {insp.cells.map((c) => (
              <Chip key={c.id} label={c.code} on={c.id === cell.id} onPress={() => mutate((d) => Object.assign(d.last, { cellId: c.id, aisleId: c.aisles[0]?.id ?? null, posId: null, levelIds: [] }))} />
            ))}
          </Chips>
          </View>
          <View style={styles.pickRow}>
          <Text style={styles.pickLabel}>Allée</Text>
          <Chips scroll>
            {cell.aisles.map((a) => (
              <Chip key={a.id} label={a.code} icon={a.done ? 'checkmark' : undefined} on={a.id === aisle.id} onPress={() => mutate((d) => Object.assign(d.last, { aisleId: a.id, posId: null, levelIds: [] }))} />
            ))}
          </Chips>
          </View>

          <Row>
            <IconButton icon="chevron-back" label="Position précédente" disabled={idx <= 0} onPress={() => mutate((d) => { d.last.posId = aisle.positions[idx - 1].id; })} />
            <IconButton icon="chevron-forward" label="Position suivante" disabled={idx < 0 || idx >= aisle.positions.length - 1} onPress={() => mutate((d) => { d.last.posId = aisle.positions[idx + 1].id; })} />
            <Button label={`Position ${next}`} icon="add" kind="primary" onPress={onAddNext} style={{ flexGrow: 1 }} />
            <Button label="Autre réf." onPress={onAddCustom} />
            {pos ? <IconButton icon="trash-outline" danger label={`Supprimer la position ${pos.code}`} onPress={onDeletePos} /> : null}
          </Row>

          {aisle.positions.length ? (
            <>
              <RackGrid insp={insp} aisle={aisle} posId={pos?.id ?? null} levelIds={levelIds} onSelectSlot={selectSlot} onSelectPos={selectPos} />
              <RackLegend />
            </>
          ) : (
            <Empty title="Aucune position dans cette allée">
              <Text style={font.small}>Créez la première au moment où vous êtes devant.</Text>
            </Empty>
          )}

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
              <Switch value={aisle.done} onValueChange={(v) => { mutate((d) => { const a = d.cells.flatMap((c) => c.aisles).find((x) => x.id === aisle.id); if (a) a.done = v; }); toast(v ? `Allée ${aisle.code} déclarée terminée.` : `Allée ${aisle.code} rouverte.`); }} />
              <Text style={font.body}>Allée {aisle.code} terminée</Text>
            </View>
          </View>
        </Card>

        <Card>
          <View style={styles.here}>
            <Text style={font.small}>Emplacement sélectionné</Text>
            <Text style={styles.loc}>{codesToParts(locCodes(insp, { aisleId: aisle.id, posId: pos?.id, levelIds }), sel).join('  ›  ')}</Text>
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
            {hasMark && pos ? <Button label="Effacer le statut" kind="ghost" onPress={() => mutate((d) => clearMarks(d, pos.id, levelIds))} /> : null}
          </Row>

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
