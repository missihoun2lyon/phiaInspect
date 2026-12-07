import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DATABASE_NAME, initDatabase } from '../data/db';
import { SyncBridge } from '../features/sync/SyncBridge';
import { OneTabGate } from '../ui/OneTabGate';
import { colors } from '../ui/theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <OneTabGate>
        <SQLiteProvider databaseName={DATABASE_NAME} onInit={initDatabase}>
          <StatusBar style="light" />
          <SyncBridge />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: colors.navy900 },
              headerTintColor: colors.white,
              headerTitleStyle: { fontWeight: '700' },
              contentStyle: { backgroundColor: colors.paper },
              headerBackButtonDisplayMode: 'minimal',
            }}
          >
            <Stack.Screen name="index" options={{ title: 'Phiainspect' }} />
            <Stack.Screen name="nouveau" options={{ title: 'Nouveau dossier', presentation: 'modal' }} />
            <Stack.Screen name="compte" options={{ title: 'Compte et synchronisation' }} />
            <Stack.Screen name="dossier/[id]" options={{ headerShown: false }} />
          </Stack>
        </SQLiteProvider>
      </OneTabGate>
    </SafeAreaProvider>
  );
}
