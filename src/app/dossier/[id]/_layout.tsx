/** Charge le dossier demandé, puis affiche ses onglets et ses fenêtres (constat, informations). */
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { useDossierStore } from '../../../state/dossierStore';
import { Empty, Button } from '../../../ui/components';
import { colors } from '../../../ui/theme';
import { ToastHost } from '../../../ui/toast';

export default function DossierLayout() {
  // Un layout correspond à un seul dossier : l'identifiant est figé à l'ouverture.
  // (Sur le web, les paramètres peuvent changer un instant pendant l'ouverture d'une fenêtre modale.)
  const params = useLocalSearchParams<{ id: string }>();
  const [id] = useState(params.id);
  const db = useSQLiteContext();
  const status = useDossierStore((s) => s.status);
  const loadedId = useDossierStore((s) => s.inspection?.id);
  const open = useDossierStore((s) => s.open);
  const flush = useDossierStore((s) => s.flush);

  useEffect(() => {
    if (id) void open(db, id);
  }, [db, id, open]);

  // Enregistre immédiatement quand l'application passe en arrière-plan (appel, verrouillage…)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') void flush();
    });
    return () => sub.remove();
  }, [flush]);

  if (status === 'missing') {
    return (
      <Empty title="Dossier introuvable sur cet appareil">
        <Button label="Retour aux dossiers" onPress={() => router.replace('/')} />
      </Empty>
    );
  }
  if (status !== 'ready' || loadedId !== id) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paper }}>
        <ActivityIndicator size="large" color={colors.navy800} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.navy900 },
        headerTintColor: colors.white,
        contentStyle: { backgroundColor: colors.paper },
      }}
    >
      <Stack.Screen name="(onglets)" options={{ headerShown: false }} />
      <Stack.Screen name="constat" options={{ presentation: 'modal', title: 'Constat' }} />
      <Stack.Screen name="informations" options={{ presentation: 'modal', title: 'Informations du dossier' }} />
    </Stack>
    <ToastHost bottom={150} />
    </View>
  );
}
