/**
 * Configuration du site : cellules, allées, niveaux et conventions de nommage.
 * Les positions ne se déclarent pas ici : elles se créent pendant l'inspection.
 */
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { produce } from 'immer';
import { checkCode } from '../../../../domain/codes';
import {
  addAisle, addCell, addLevel, aisleLevelCount, duplicateAisle, duplicateCell, findingsOutsideSlots, findingsOnAisle, findingsOnCell, findingsOnLevel,
  levelLabel, logRename, removeAisle, removeCell, removeLevel, setAisleLevels, setCellLevels, sortedLevels, topLevel,
} from '../../../../domain/inspection';
import { aisleLevelsText, cellLevelsText } from '../../../../domain/stats';
import type { Aisle, Cell, Level } from '../../../../domain/types';
import { plural } from '../../../../domain/utils';
import { BoundField } from '../../../../features/report/BoundField';
import { useDossierStore, useInspection } from '../../../../state/dossierStore';
import { Button, Card, Chip, Chips, IconButton, Row, SectionTitle } from '../../../../ui/components';
import { confirm, usePrompt } from '../../../../ui/dialogs';
import { colors, font, radius, space } from '../../../../ui/theme';
import { toast } from '../../../../ui/toast';

export default function SiteScreen() {
  const insp = useInspection();
  const mutate = useDossierStore((s) => s.mutate);
  const discardPhotos = useDossierStore((s) => s.discardPhotos);
  const [promptEl, ask] = usePrompt();

  const renameCell = async (cell: Cell) => {
    const codes = insp.cells.map((c) => c.code);
    const v = await ask({ title: `Cellule ${cell.code}`, label: 'Code de la cellule', value: cell.code, maxLength: 20, okLabel: 'Renommer',
      hint: 'Les constats déjà saisis garderont la trace de l’ancien code.',
      validate: (x) => { const c = checkCode(x, codes, cell.code, 'de la cellule'); return c.ok ? null : c.error; } });
    if (!v || v === cell.code) return;
    mutate((d) => { const c = d.cells.find((x) => x.id === cell.id); if (c) { logRename(d, 'Cellule', c.code, v); c.code = v; } });
  };

  const editAisle = async (cell: Cell, aisle: Aisle) => {
    const codes = cell.aisles.map((a) => a.code);
    const v = await ask({ title: `Allée ${aisle.code}`, label: "Code de l'allée", value: aisle.code, maxLength: 20, okLabel: 'Renommer',
      validate: (x) => { const c = checkCode(x, codes, aisle.code, "de l'allée"); return c.ok ? null : c.error; } });
    if (!v || v === aisle.code) return;
    mutate((d) => { const a = d.cells.find((c) => c.id === cell.id)?.aisles.find((x) => x.id === aisle.id); if (a) { logRename(d, 'Allée', a.code, v); a.code = v; } });
  };

  const editPrefix = async (aisle: Aisle) => {
    const v = await ask({ title: `Préfixe des positions de ${aisle.code}`, label: 'Préfixe proposé pour les nouvelles positions', value: aisle.posPrefix, maxLength: 6,
      hint: `Laissez vide pour suivre la convention du site (« ${insp.conv.posPrefix} »). Exemple : P pour les allées paires, I pour les impaires.` });
    if (v == null) return;
    mutate((d) => { const a = d.cells.flatMap((c) => c.aisles).find((x) => x.id === aisle.id); if (a) a.posPrefix = v; });
  };

  const deleteAisle = async (aisle: Aisle) => {
    const n = findingsOnAisle(insp, aisle.id).length;
    const ok = await confirm({ title: `Supprimer l'allée ${aisle.code} ?`,
      message: `${plural(aisle.positions.length, 'position', 'positions')} et ${plural(n, 'constat', 'constats')} seront supprimés, avec leurs photographies. Cette suppression est définitive.`,
      okLabel: "Supprimer l'allée", danger: true });
    if (!ok) return;
    let freed: string[] = [];
    mutate((d) => { freed = removeAisle(d, aisle.id); });
    await discardPhotos(freed);
  };

  const deleteCell = async (cell: Cell) => {
    const n = findingsOnCell(insp, cell.id).length;
    const ok = await confirm({ title: `Supprimer la cellule ${cell.code} ?`,
      message: `${plural(cell.aisles.length, 'allée', 'allées')} et ${plural(n, 'constat', 'constats')} seront supprimés, avec leurs photographies. Cette suppression est définitive.`,
      okLabel: 'Supprimer la cellule', danger: true });
    if (!ok) return;
    let freed: string[] = [];
    mutate((d) => { freed = removeCell(d, cell.id); });
    await discardPhotos(freed);
  };

  /** Nombre de niveaux hors sol d'une cellule ou d'une allée. Vide = reprendre la valeur du niveau au-dessus. */
  const editLevelCount = async (cell: Cell, aisle?: Aisle) => {
    const own = aisle ? aisle.levels : cell.levels;
    const inherited = aisle ? aisleLevelCount(insp, cell, null) : topLevel(insp);
    const v = await ask({
      title: aisle ? `Niveaux de l'allée ${aisle.code}` : `Niveaux de la cellule ${cell.code}`,
      label: 'Nombre de niveaux hors sol',
      value: own == null ? '' : String(own),
      placeholder: String(inherited),
      maxLength: 2,
      keyboardType: 'number-pad',
      okLabel: 'Enregistrer',
      hint: aisle
        ? `Laissez vide pour reprendre celui de la cellule ${cell.code} (${inherited}).`
        : `Laissez vide pour reprendre celui du dossier (${inherited}). Les allées réglées une par une gardent leur valeur.`,
      validate: (x) => {
        if (!x) return null;
        const n = Number(x);
        if (!Number.isInteger(n) || n < 0 || n > 30) return 'Entrez un nombre entier entre 0 et 30.';
        // On essaie le changement sur une copie : un constat qui tomberait au-dessus d'une travée bloque la réduction
        const blocking = findingsOutsideSlots(produce(insp, (d) => (aisle ? setAisleLevels(d, aisle.id, n) : setCellLevels(d, cell.id, n))));
        return blocking.length ? `${plural(blocking.length, 'constat est posé', 'constats sont posés')} au-dessus du niveau ${n} : déplacez-les ou supprimez-les d'abord.` : null;
      },
    });
    if (v == null) return;
    const n = v === '' ? null : Number(v);
    mutate((d) => (aisle ? setAisleLevels(d, aisle.id, n) : setCellLevels(d, cell.id, n)));
  };

  const editLevel = async (lv: Level) => {
    const before = levelLabel(insp, lv);
    const v = await ask({ title: `Niveau ${before}`, label: 'Libellé affiché', value: before, maxLength: 16, okLabel: 'Renommer',
      hint: 'Laissez vide pour revenir au libellé automatique.',
      validate: (x) => (x && insp.levels.some((l) => l.id !== lv.id && levelLabel(insp, l) === x) ? 'Ce libellé est déjà utilisé.' : null) });
    if (v == null) return;
    mutate((d) => {
      const l = d.levels.find((x) => x.id === lv.id);
      if (!l) return;
      const automatic = levelLabel(d, { ...l, label: '' });
      l.label = v === automatic ? '' : v;
      logRename(d, 'Niveau', before, levelLabel(d, l));
    });
  };

  const deleteLevel = async (lv: Level) => {
    if (insp.levels.length === 1) { toast('Un dossier doit garder au moins un niveau.', true); return; }
    const n = findingsOnLevel(insp, lv.id).length;
    if (n) { toast(`${plural(n, 'constat est rattaché', 'constats sont rattachés')} au niveau ${levelLabel(insp, lv)} : suppression impossible.`, true); return; }
    let freed: string[] = [];
    mutate((d) => { freed = removeLevel(d, lv.id); });
    await discardPhotos(freed);
  };

  return (
    <>
    <ScrollView contentContainerStyle={styles.page}>
      {insp.cells.map((cell) => (
        <Card key={cell.id}>
          <Row>
            <Pressable style={{ flex: 1 }} onPress={() => editLevelCount(cell)} accessibilityRole="button" accessibilityLabel={`Niveaux de la cellule ${cell.code}`}>
              <Text style={font.h2}>Cellule {cell.code}</Text>
              <Text style={[font.small, { color: colors.navy800 }]}>Niveaux hors sol : {cellLevelsText(insp, cell)}  ✎</Text>
            </Pressable>
            <IconButton icon="create-outline" label={`Renommer la cellule ${cell.code}`} onPress={() => renameCell(cell)} />
            <IconButton icon="copy-outline" label={`Dupliquer la disposition de ${cell.code}`} onPress={() => {
              let code = '';
              mutate((d) => { code = duplicateCell(d, cell.id)?.code ?? ''; });
              toast(`Cellule ${code} créée sur le modèle de ${cell.code}, sans constats.`);
            }} />
            <IconButton icon="trash-outline" danger label={`Supprimer la cellule ${cell.code}`} onPress={() => deleteCell(cell)} />
          </Row>
          {cell.aisles.map((aisle) => (
            <View key={aisle.id} style={styles.aisle}>
              <View style={{ flex: 1 }}>
                <Text style={[font.body, { fontWeight: '700' }]}>{aisle.code}{aisle.done ? '  ✓' : ''}</Text>
                <Text style={font.small}>
                  {plural(aisle.positions.length, 'position', 'positions')}, {aisleLevelsText(insp, cell, aisle)} niveaux
                  {aisle.levels != null ? ' (propre à l’allée)' : ''}
                  {aisle.positions.some((p) => p.levels != null) ? ', hauteur réglée par travée' : ''}
                  {aisle.posPrefix ? `, préfixe ${aisle.posPrefix}` : ''}
                </Text>
              </View>
              <IconButton icon="create-outline" label={`Renommer l'allée ${aisle.code}`} onPress={() => editAisle(cell, aisle)} />
              <IconButton icon="layers-outline" label={`Niveaux de l'allée ${aisle.code}`} onPress={() => editLevelCount(cell, aisle)} />
              <IconButton icon="pricetag-outline" label={`Préfixe des positions de ${aisle.code}`} onPress={() => editPrefix(aisle)} />
              <IconButton icon="copy-outline" label={`Dupliquer la disposition de ${aisle.code}`} onPress={() => {
                let code = '';
                mutate((d) => { code = duplicateAisle(d, aisle.id)?.code ?? ''; });
                toast(`Allée ${code} créée sur le modèle de ${aisle.code}, sans constats.`);
              }} />
              <IconButton icon="trash-outline" danger label={`Supprimer l'allée ${aisle.code}`} onPress={() => deleteAisle(aisle)} />
            </View>
          ))}
          <Button label="Ajouter une allée" icon="add" kind="ghost" style={{ alignSelf: 'flex-start' }} onPress={() => mutate((d) => { addAisle(d, cell.id); })} />
        </Card>
      ))}
      <Button label="Ajouter une cellule" icon="add" onPress={() => mutate((d) => { addCell(d, 1); })} />

      <Card>
        <SectionTitle hint="Touchez un niveau pour le renommer. Un niveau portant des constats ne peut pas être supprimé. Le nombre de niveaux de chaque cellule et de chaque allée se règle plus haut.">Libellés des niveaux</SectionTitle>
        <Chips>
          {sortedLevels(insp).map((lv) => <Chip key={lv.id} label={levelLabel(insp, lv)} onPress={() => editLevel(lv)} />)}
          <Chip dashed icon="add" label="Niveau" onPress={() => mutate((d) => { addLevel(d); })} />
        </Chips>
        <Text style={font.small}>Supprimer un niveau :</Text>
        <Chips>
          {sortedLevels(insp).map((lv) => <Chip key={lv.id} small icon="close" label={levelLabel(insp, lv)} onPress={() => deleteLevel(lv)} />)}
        </Chips>
      </Card>

      <Card>
        <SectionTitle hint="Préfixes utilisés pour proposer les codes. Les codes déjà créés ne changent pas.">Conventions de nommage</SectionTitle>
        <BoundField label="Préfixe des cellules" value={insp.conv.cellPrefix} maxLength={6} onCommit={(v) => mutate((d) => { d.conv.cellPrefix = v.trim(); })} />
        <BoundField label="Préfixe des allées" value={insp.conv.aislePrefix} maxLength={6} onCommit={(v) => mutate((d) => { d.conv.aislePrefix = v.trim(); })} />
        <BoundField label="Préfixe des positions" value={insp.conv.posPrefix} maxLength={6} onCommit={(v) => mutate((d) => { d.conv.posPrefix = v.trim(); })} />
        <BoundField label="Chiffres des positions" value={String(insp.conv.posDigits)} keyboardType="number-pad"
          onCommit={(v) => mutate((d) => { d.conv.posDigits = Math.min(5, Math.max(1, Math.round(Number(v)) || 2)); })} />
        <BoundField label="Préfixe des niveaux" value={insp.conv.levelPrefix} maxLength={6} onCommit={(v) => mutate((d) => { d.conv.levelPrefix = v.trim(); })} />
        <BoundField label="Libellé du sol" value={insp.conv.groundLabel} maxLength={16} onCommit={(v) => mutate((d) => { d.conv.groundLabel = v.trim() || 'Sol'; })} />
      </Card>
    </ScrollView>
    {promptEl}
    </>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md, paddingBottom: space.xl * 2 },
  aisle: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.lineSoft, paddingTop: space.sm, borderRadius: radius.control },
});
