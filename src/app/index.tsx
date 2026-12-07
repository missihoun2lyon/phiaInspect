/** Accueil : liste des dossiers enregistrés sur l'appareil. */
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { buildDemo } from '../domain/demo';
import type { InspectionSummary } from '../domain/types';
import { fmtDate, fmtDateTime, plural } from '../domain/utils';
import { importJsonBackup } from '../data/files';
import { deleteInspectionPhotos } from '../data/photos';
import { deleteInspection, insertInspection, listInspections } from '../data/repository';
import { useAuthStore } from '../state/authStore';
import { useDossierStore } from '../state/dossierStore';
import { useSyncStore } from '../state/syncStore';
import { Button, Card, Empty, IconButton } from '../ui/components';
import { confirm, inform } from '../ui/dialogs';
import { colors, font, space } from '../ui/theme';

const logo = require('../../assets/images/logo-phiatec.jpg');

/** Bandeau de l'accueil : qui est connecté, où en est l'envoi */
function SyncStatus() {
  const status = useAuthStore((s) => s.status);
  const profile = useAuthStore((s) => s.profile);
  const email = useAuthStore((s) => s.email);
  const { running, lastSyncAt, pending, error } = useSyncStore();
  const must = useAuthStore((s) => s.mustChangePassword);
  if (status === 'loading') return null;
  if (status === 'signedIn' && must) {
    return (
      <Pressable onPress={() => router.push('/compte')} accessibilityRole="button" style={[styles.sync, { borderColor: colors.orange }]}>
        <Text style={[font.body, { flex: 1 }]}>
          <Text style={{ fontWeight: '700' }}>Choisissez votre mot de passe.</Text> Vous êtes connecté par le lien reçu par mail.
        </Text>
        <Text style={styles.syncLink}>Choisir</Text>
      </Pressable>
    );
  }
  if (status === 'signedOut') {
    return (
      <Pressable onPress={() => router.push('/compte')} accessibilityRole="button" style={styles.sync}>
        <Text style={[font.body, { flex: 1 }]}>
          <Text style={{ fontWeight: '700' }}>Non connecté.</Text> Les dossiers restent sur cet appareil seulement.
        </Text>
        <Text style={styles.syncLink}>Se connecter</Text>
      </Pressable>
    );
  }
  const line = running ? 'Synchronisation…'
    : error ? 'Hors ligne'
      : lastSyncAt ? `Synchronisé le ${fmtDateTime(lastSyncAt)}` : 'Connexion au serveur…';
  return (
    <Pressable onPress={() => router.push('/compte')} accessibilityRole="button" style={styles.sync}>
      <View style={{ flex: 1 }}>
        <Text style={font.body} numberOfLines={1}><Text style={{ fontWeight: '700' }}>{profile?.fullName || email}</Text></Text>
        <Text style={[font.small, error ? { color: colors.orange } : null]} numberOfLines={1}>
          {line}{pending ? ` · ${plural(pending, 'modification', 'modifications')} en attente` : ''}
        </Text>
      </View>
      <Text style={styles.syncLink}>Compte</Text>
    </Pressable>
  );
}

export default function HomeScreen() {
  const db = useSQLiteContext();
  const [items, setItems] = useState<InspectionSummary[] | null>(null);
  const [busy, setBusy] = useState<'' | 'demo' | 'import'>('');
  const closeOpen = useDossierStore((s) => s.close);
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  const revision = useSyncStore((s) => s.revision);

  const refresh = useCallback(async () => {
    setItems(await listInspections(db));
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void closeOpen().then(refresh);
      if (useAuthStore.getState().status === 'signedIn') useSyncStore.getState().request(300);
    }, [closeOpen, refresh]),
  );

  // Dossiers reçus ou supprimés par un autre appareil : la liste se met à jour
  useEffect(() => {
    if (revision) void refresh();
  }, [revision, refresh]);

  const createDemo = async () => {
    setBusy('demo');
    try {
      const demo = buildDemo();
      await insertInspection(db, demo);
      router.push(`/dossier/${demo.id}`);
    } finally {
      setBusy('');
    }
  };

  const importBackup = async () => {
    setBusy('import');
    try {
      const res = await importJsonBackup(db, (items ?? []).map((i) => i.id), (name) =>
        confirm({ title: 'Remplacer le dossier existant ?', message: `Le dossier « ${name} » existe déjà sur cet appareil. L'import remplace sa version actuelle par celle du fichier.`, okLabel: 'Remplacer', danger: true }),
      );
      if (res.ok) {
        await refresh();
        inform('Dossier importé', `${plural(res.inspection.findings.length, 'constat', 'constats')}, ${plural(res.photos, 'photographie restaurée', 'photographies restaurées')}.`);
      } else if (!('canceled' in res)) {
        inform('Import refusé', `Motif : ${res.reason}.`);
      }
    } catch (e) {
      inform('Import impossible', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy('');
    }
  };

  const remove = async (item: InspectionSummary) => {
    const ok = await confirm({
      title: 'Supprimer ce dossier ?',
      message: signedIn && !item.isDemo
        ? `${item.clientName || 'Sans nom'} : ${plural(item.findingsCount, 'constat', 'constats')} et leurs photographies seront effacés de cet appareil et, à la prochaine synchronisation, pour toute l'équipe.`
        : `${item.clientName || 'Sans nom'} : ${plural(item.findingsCount, 'constat', 'constats')} et leurs photographies seront effacés de cet appareil. Exportez-le d'abord si vous voulez le conserver.`,
      okLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    await deleteInspectionPhotos(db, item.id);
    await deleteInspection(db, item.id);
    await refresh();
    if (signedIn) useSyncStore.getState().request(500);
  };

  return (
    <FlatList
      data={items ?? []}
      keyExtractor={(i) => i.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <View style={{ gap: space.md, marginBottom: space.md }}>
          <View style={styles.brand}>
            <Image source={logo} style={styles.logo} resizeMode="contain" accessibilityLabel="PHIATEC" />
            <Text style={font.small}>Inspection de rayonnages métalliques</Text>
          </View>
          <Button label="Nouveau dossier" icon="add" kind="primary" big onPress={() => router.push('/nouveau')} />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button label="Importer une sauvegarde" icon="download-outline" style={{ flex: 1 }} busy={busy === 'import'} onPress={importBackup} />
            <Button label="Démonstration" icon="school-outline" style={{ flex: 1 }} busy={busy === 'demo'} onPress={createDemo} />
          </View>
          <SyncStatus />
          <Text style={[font.h2, { marginTop: space.sm }]}>Dossiers</Text>
        </View>
      }
      ListEmptyComponent={items ? <Empty title="Aucun dossier sur cet appareil" /> : undefined}
      renderItem={({ item }) => (
        <Card style={styles.item}>
          <Pressable style={{ flex: 1 }} onPress={() => router.push(`/dossier/${item.id}`)} accessibilityRole="button">
            <Text style={font.h2} numberOfLines={1}>
              {item.clientName || 'Sans nom'}
              {item.isDemo ? <Text style={styles.tag}>  Démonstration</Text> : null}
            </Text>
            <Text style={font.small} numberOfLines={2}>
              {item.siteName || 'Site à renseigner'}, {fmtDate(item.date)}
              {item.ref ? `, ${item.ref}` : ''} · {plural(item.findingsCount, 'constat', 'constats')}
            </Text>
          </Pressable>
          <IconButton icon="trash-outline" label="Supprimer le dossier" danger onPress={() => remove(item)} />
        </Card>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: space.lg, gap: space.sm },
  brand: { alignItems: 'center', gap: 4, paddingVertical: space.sm },
  logo: { width: 180, height: 90 },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md },
  tag: { fontSize: 12, color: colors.orange, fontWeight: '700' },
  sync: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 10,
    borderWidth: 1, borderColor: colors.sky300, backgroundColor: colors.sky50,
  },
  syncLink: { color: colors.navy800, fontWeight: '700' },
});
