/**
 * Carte « Accès au dossier » de la Synthèse, pour les responsables : qui a créé le dossier,
 * et à quels inspecteurs il est ouvert. Nécessite le réseau.
 */
import { useCallback, useEffect, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { plural } from '../../domain/utils';
import { useSyncStore } from '../../state/syncStore';
import { loadTeam, setAssignment, type DossierTeam } from '../../sync/team';
import { Button, Card, Note, SectionTitle } from '../../ui/components';
import { font, space } from '../../ui/theme';
import { toast } from '../../ui/toast';

export function TeamCard({ inspectionId }: { inspectionId: string }) {
  const [team, setTeam] = useState<DossierTeam | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const lastSyncAt = useSyncStore((s) => s.lastSyncAt);

  const load = useCallback(async () => {
    try {
      setTeam(await loadTeam(inspectionId));
      setError(null);
    } catch {
      setError('Pas de connexion : les accès se règlent quand le téléphone capte.');
    }
  }, [inspectionId]);

  // Relu après chaque synchronisation : un dossier qui vient d'être envoyé devient réglable
  useEffect(() => { void load(); }, [load, lastSyncAt]);

  const toggle = async (userId: string, name: string, on: boolean) => {
    setSaving(userId);
    try {
      await setAssignment(inspectionId, userId, on);
      setTeam((t) => (t ? { ...t, inspectors: t.inspectors.map((m) => (m.id === userId ? { ...m, assigned: on } : m)) } : t));
      toast(on ? `${name} a maintenant accès au dossier. Il le recevra à sa prochaine synchronisation.` : `${name} n'a plus accès au dossier.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Modification refusée.', true);
    } finally {
      setSaving(null);
    }
  };

  const count = team?.inspectors.filter((m) => m.assigned).length ?? 0;

  return (
    <Card>
      <SectionTitle hint="Les responsables voient tous les dossiers. Un inspecteur voit ceux qu'il a créés et ceux ouverts ici.">Accès au dossier</SectionTitle>
      {error ? <Note tone="warn">{error}</Note> : null}
      {!team && !error ? <Text style={font.small}>Chargement…</Text> : null}
      {team && !team.online ? (
        <>
          <Note>Ce dossier n'est pas encore en ligne. Il le sera à la prochaine synchronisation ; vous pourrez alors l'ouvrir à un inspecteur.</Note>
          <Button label="Synchroniser maintenant" icon="sync-outline" onPress={() => useSyncStore.getState().request(0)} />
        </>
      ) : null}
      {team?.online ? (
        <>
          {team.ownerName ? <Text style={font.small}>Créé par {team.ownerName}. {count ? `Ouvert à ${plural(count, 'inspecteur', 'inspecteurs')}.` : 'Ouvert à aucun inspecteur.'}</Text> : null}
          {team.inspectors.length ? team.inspectors.map((m) => (
            <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
              <View style={{ flex: 1 }}>
                <Text style={[font.body, { fontWeight: '600' }]}>{m.fullName || m.email}</Text>
                <Text style={font.small}>{m.email}</Text>
              </View>
              <Switch value={m.assigned} disabled={saving === m.id} onValueChange={(v) => toggle(m.id, m.fullName || m.email, v)}
                accessibilityLabel={`Accès de ${m.fullName || m.email} au dossier`} />
            </View>
          )) : <Text style={font.small}>Aucun inspecteur dans l'équipe pour l'instant.</Text>}
        </>
      ) : null}
    </Card>
  );
}
