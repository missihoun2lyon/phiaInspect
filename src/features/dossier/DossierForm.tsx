/** Informations générales d'un dossier : création et modification. */
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { isIsoDate, todayStr } from '../../domain/utils';
import { Button, Card, Field } from '../../ui/components';
import { font, space } from '../../ui/theme';

export interface DossierValues {
  client: string;
  siteName: string;
  address: string;
  date: string;
  inspector: string;
  ref: string;
  mission: string;
}

export interface StructureValues {
  nbLevels: number;
  aisleCounts: number[];
  /** Niveaux hors sol de chaque cellule */
  levelCounts: number[];
}

interface Props {
  initial?: Partial<DossierValues>;
  withStructure?: boolean;
  submitLabel: string;
  onSubmit: (v: DossierValues, s: StructureValues) => Promise<void> | void;
}

const clampInt = (v: string, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export function DossierForm({ initial, withStructure, submitLabel, onSubmit }: Props) {
  const [v, setV] = useState<DossierValues>({
    client: '', siteName: '', address: '', date: todayStr(), inspector: '', ref: '', mission: '', ...initial,
  });
  const [nbLevels, setNbLevels] = useState('5');
  const [nbCells, setNbCells] = useState('1');
  const [aisles, setAisles] = useState<string[]>(['1']);
  // Niveaux par cellule : vide = valeur par défaut
  const [cellLevels, setCellLevels] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const set = (k: keyof DossierValues) => (t: string) => setV((o) => ({ ...o, [k]: t }));
  const cells = clampInt(nbCells, 1, 30, 1);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!v.client.trim()) e.client = 'Indiquez le client.';
    if (!isIsoDate(v.date.trim())) e.date = 'Date au format AAAA-MM-JJ, par exemple 2026-11-24.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const trimmed = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()])) as unknown as DossierValues;
      const def = clampInt(nbLevels, 0, 20, 5);
      await onSubmit(trimmed, {
        nbLevels: def,
        aisleCounts: Array.from({ length: cells }, (_x, i) => clampInt(aisles[i] ?? '1', 0, 200, 1)),
        levelCounts: Array.from({ length: cells }, (_x, i) => (cellLevels[i]?.trim() ? clampInt(cellLevels[i], 0, 20, def) : def)),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }} keyboardShouldPersistTaps="handled">
      <Card>
        <Field label="Client *" value={v.client} onChangeText={set('client')} error={errors.client} autoCapitalize="words" />
        <Field label="Site" value={v.siteName} onChangeText={set('siteName')} placeholder="Plateforme logistique…" />
        <Field label="Adresse du site" value={v.address} onChangeText={set('address')} />
        <Field label="Date de début (AAAA-MM-JJ) *" value={v.date} onChangeText={set('date')} error={errors.date} keyboardType="numbers-and-punctuation" />
        <Field label="Intervenants" value={v.inspector} onChangeText={set('inspector')} placeholder="M. Missihoun, …" />
        <Field label="Référence de l'affaire" value={v.ref} onChangeText={set('ref')} autoCapitalize="characters" />
        <Field label="Intitulé de la mission" value={v.mission} onChangeText={set('mission')} placeholder="Inspection des rayonnages métalliques" />
      </Card>
      {withStructure ? (
        <Card>
          <Text style={font.h2}>Point de départ</Text>
          <Text style={font.small}>
            Déclarez seulement les cellules et le nombre d'allées. Les positions se créent pendant l'inspection, devant le rayonnage. Tout reste modifiable.
          </Text>
          <Field label="Nombre de cellules" value={nbCells} onChangeText={setNbCells} keyboardType="number-pad" />
          <Field
            label="Nombre de niveaux (hors sol)"
            hint="Valeur proposée pour chaque cellule. Si une cellule ou une allée en a moins ou plus, changez-la ci-dessous ou plus tard dans l'onglet Site."
            value={nbLevels}
            onChangeText={setNbLevels}
            keyboardType="number-pad"
          />
          {Array.from({ length: cells }, (_x, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: space.sm }}>
              <View style={{ flex: 1 }}>
                <Field
                  label={`Cellule C${i + 1} : allées`}
                  value={aisles[i] ?? '1'}
                  keyboardType="number-pad"
                  onChangeText={(t) => setAisles((a) => { const n = a.slice(); n[i] = t; return n; })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Field
                  label="niveaux hors sol"
                  value={cellLevels[i] ?? ''}
                  placeholder={nbLevels}
                  keyboardType="number-pad"
                  onChangeText={(t) => setCellLevels((a) => { const n = a.slice(); n[i] = t; return n; })}
                />
              </View>
            </View>
          ))}
        </Card>
      ) : null}
      <View style={{ paddingBottom: space.xl }}>
        <Button label={submitLabel} kind="primary" big busy={busy} onPress={submit} />
      </View>
    </ScrollView>
  );
}
