import { Ionicons } from '@expo/vector-icons';
import { Tabs, router } from 'expo-router';
import { Text, View } from 'react-native';
import { useDossierStore } from '../../../../state/dossierStore';
import { IconButton, type IconName } from '../../../../ui/components';
import { colors } from '../../../../ui/theme';
import { toast } from '../../../../ui/toast';

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Synthèse', icon: 'home-outline' },
  { name: 'site', title: 'Site', icon: 'business-outline' },
  { name: 'inspection', title: 'Inspection', icon: 'grid-outline' },
  { name: 'constats', title: 'Constats', icon: 'list-outline' },
  { name: 'bilan', title: 'Bilan', icon: 'checkbox-outline' },
  { name: 'rapport', title: 'Rapport', icon: 'document-text-outline' },
];

function HeaderTitle({ title }: { title: string }) {
  const client = useDossierStore((s) => s.inspection?.client.name);
  const saveError = useDossierStore((s) => s.saveError);
  return (
    <View>
      <Text style={{ color: colors.white, fontSize: 17, fontWeight: '700' }}>{title}</Text>
      <Text style={{ color: saveError ? '#FFB4A8' : colors.sky300, fontSize: 12 }} numberOfLines={1}>
        {saveError ? `Enregistrement échoué : ${saveError}` : client || 'Client à renseigner'}
      </Text>
    </View>
  );
}

/** Annuler / rétablir, toujours en haut à droite, quel que soit l'onglet */
function UndoButtons() {
  const undoLabel = useDossierStore((s) => s.undoStack[s.undoStack.length - 1]?.label ?? null);
  const redoLabel = useDossierStore((s) => s.redoStack[s.redoStack.length - 1]?.label ?? null);
  const undo = useDossierStore((s) => s.undo);
  const redo = useDossierStore((s) => s.redo);
  return (
    <View style={{ flexDirection: 'row', marginRight: 4 }}>
      <IconButton icon="arrow-undo" color={colors.white} disabled={!undoLabel}
        label={undoLabel ? `Annuler : ${undoLabel}` : 'Rien à annuler'}
        onPress={() => { const l = undo(); if (l) toast(`Annulé : ${l}.`); }} />
      {redoLabel ? (
        <IconButton icon="arrow-redo" color={colors.white} label={`Rétablir : ${redoLabel}`}
          onPress={() => { const l = redo(); if (l) toast(`Rétabli : ${l}.`); }} />
      ) : null}
    </View>
  );
}

export default function DossierTabs() {
  const findings = useDossierStore((s) => s.inspection?.findings.length ?? 0);
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.navy900 },
        headerTintColor: colors.white,
        headerLeft: () => <IconButton icon="chevron-back" label="Retour aux dossiers" color={colors.white} onPress={() => router.dismissTo('/')} />,
        headerRight: () => <UndoButtons />,
        tabBarActiveTintColor: colors.navy800,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 10, fontWeight: '600' },
        sceneStyle: { backgroundColor: colors.paper },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            headerTitle: () => <HeaderTitle title={t.title} />,
            tabBarIcon: ({ color, size }) => <Ionicons name={t.icon} size={size} color={color as string} />,
            ...(t.name === 'constats' && findings ? { tabBarBadge: findings > 999 ? '999+' : findings } : {}),
          }}
        />
      ))}
    </Tabs>
  );
}
