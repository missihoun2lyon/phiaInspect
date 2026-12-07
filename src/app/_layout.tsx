import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DATABASE_NAME, initDatabase } from '../data/db';
import { SyncBridge } from '../features/sync/SyncBridge';
import { useAuthStore } from '../state/authStore';
import { OneTabGate } from '../ui/OneTabGate';
import { colors } from '../ui/theme';

// L'écran de démarrage reste affiché le temps de retrouver la session : pas d'écran de connexion qui clignote
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/**
 * Comme sur la plupart des sites : on se connecte, puis on arrive sur l'application.
 * Sans session, seul l'écran de connexion est accessible ; une fois connecté, il disparaît de l'historique.
 */
function RootNavigator() {
  const status = useAuthStore((s) => s.status);
  const signedIn = status === 'signedIn';

  useEffect(() => {
    if (status !== 'loading') void SplashScreen.hideAsync().catch(() => undefined);
  }, [status]);

  return (
    <>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.navy900 },
          headerTintColor: colors.white,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: colors.paper },
          headerBackButtonDisplayMode: 'minimal',
        }}
      >
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="index" options={{ title: 'Phiainspect' }} />
          <Stack.Screen name="nouveau" options={{ title: 'Nouveau dossier', presentation: 'modal' }} />
          <Stack.Screen name="compte" options={{ title: 'Compte et synchronisation' }} />
          <Stack.Screen name="dossier/[id]" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="connexion" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
      {/* Sur le web, pas d'écran de démarrage natif : un fond uni le remplace pendant la lecture de la session */}
      {status === 'loading' ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.navy900 }} /> : null}
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <OneTabGate>
        <SQLiteProvider databaseName={DATABASE_NAME} onInit={initDatabase}>
          <StatusBar style="light" />
          <SyncBridge />
          <RootNavigator />
        </SQLiteProvider>
      </OneTabGate>
    </SafeAreaProvider>
  );
}
