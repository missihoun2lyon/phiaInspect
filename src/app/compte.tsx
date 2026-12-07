/**
 * Compte et synchronisation : connexion, état des envois, changement de mot de passe, déconnexion.
 * Les comptes sont créés par le responsable dans Supabase : il n'y a pas d'inscription dans l'application.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { fmtDateTime, plural } from '../domain/utils';
import { ROLE_LABEL, useAuthStore } from '../state/authStore';
import { useSyncStore } from '../state/syncStore';
import { Button, Card, Field, Note, SectionTitle } from '../ui/components';
import { confirm } from '../ui/dialogs';
import { colors, font, space } from '../ui/theme';
import { toast } from '../ui/toast';

const SUPPORT_EMAIL = 'moise.missihoun@phiatec.fr';

function LoginForm() {
  const signIn = useAuthStore((s) => s.signIn);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!email.trim() || !password) { setError("Saisissez l'adresse et le mot de passe."); return; }
    setBusy(true);
    setError(await signIn(email, password));
    setBusy(false);
  };

  return (
    <Card>
      <SectionTitle>Se connecter</SectionTitle>
      <Text style={font.small}>
        Avec le compte créé par le responsable PHIATEC. Une fois connecté, vos dossiers sont envoyés en ligne et vous retrouvez ceux de l'équipe.
      </Text>
      <Field label="Adresse mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
        textContentType="username" autoComplete="email" placeholder="prenom.nom@phiatec.fr" />
      <Field label="Mot de passe" value={password} onChangeText={setPassword} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false}
        textContentType="password" autoComplete="current-password" onSubmitEditing={submit} error={error} />
      <Button label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} kind="ghost" onPress={() => setShow(!show)} />
      <Button label="Se connecter" icon="log-in-outline" kind="primary" big busy={busy} onPress={submit} />
      <Text style={font.small}>Mot de passe oublié : demandez au responsable de vous en donner un nouveau.</Text>
    </Card>
  );
}

function PasswordChange() {
  const changePassword = useAuthStore((s) => s.changePassword);
  const [open, setOpen] = useState(false);
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (p1.length < 8) { setError('8 caractères au moins.'); return; }
    if (p1 !== p2) { setError('Les deux saisies ne sont pas identiques.'); return; }
    setBusy(true);
    const err = await changePassword(p1);
    setBusy(false);
    if (err) { setError(err); return; }
    setP1(''); setP2(''); setOpen(false); setError(null);
    toast('Mot de passe changé.');
  };

  if (!open) return <Button label="Changer mon mot de passe" icon="key-outline" onPress={() => setOpen(true)} />;
  return (
    <View style={{ gap: space.sm }}>
      <Field label="Nouveau mot de passe" value={p1} onChangeText={setP1} secureTextEntry autoCapitalize="none" textContentType="newPassword" autoComplete="new-password" />
      <Field label="Le même, une seconde fois" value={p2} onChangeText={setP2} secureTextEntry autoCapitalize="none" textContentType="newPassword" error={error}
        hint="Choisissez-le vous-même : personne d'autre n'a besoin de le connaître." />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button label="Annuler" style={{ flex: 1 }} onPress={() => { setOpen(false); setError(null); }} />
        <Button label="Enregistrer" kind="primary" style={{ flex: 2 }} busy={busy} onPress={submit} />
      </View>
    </View>
  );
}

export default function AccountScreen() {
  const status = useAuthStore((s) => s.status);
  const profile = useAuthStore((s) => s.profile);
  const email = useAuthStore((s) => s.email);
  const signOut = useAuthStore((s) => s.signOut);
  const { running, lastSyncAt, pending, error, warnings, syncNow } = useSyncStore();

  const onSignOut = async () => {
    const ok = await confirm({
      title: 'Se déconnecter ?',
      message: pending
        ? `${plural(pending, 'modification n’est', 'modifications ne sont')} pas encore ${pending > 1 ? 'envoyées' : 'envoyée'}. Elles restent sur cet appareil et partiront à la prochaine connexion.`
        : 'Les dossiers restent sur cet appareil. Ils ne seront plus synchronisés tant que personne ne se reconnecte.',
      okLabel: 'Se déconnecter',
    });
    if (!ok) return;
    await signOut();
    toast('Déconnecté.');
  };

  const askDeletion = () => {
    const subject = encodeURIComponent('Phiainspect : suppression de mon compte');
    const body = encodeURIComponent(`Bonjour,\n\nJe demande la suppression de mon compte Phiainspect (${email}).\n\nMerci.`);
    void Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`);
  };

  if (status === 'loading') return <View style={styles.page}><Text style={font.small}>Chargement…</Text></View>;

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {status === 'signedOut' ? (
        <>
          <LoginForm />
          <Note>Sans connexion, l'application fonctionne comme avant : les dossiers restent sur cet appareil.</Note>
        </>
      ) : (
        <>
          <Card>
            <SectionTitle>Connecté</SectionTitle>
            <Text style={styles.name}>{profile?.fullName || email}</Text>
            <Text style={font.small}>{email}{profile ? ` · ${ROLE_LABEL[profile.role]}` : ''}</Text>
            {profile?.role === 'aucun' ? (
              <Note tone="warn">Cette adresse n'est pas dans la liste de l'équipe : aucun dossier n'est partagé. Demandez au responsable de l'ajouter.</Note>
            ) : null}
          </Card>

          <Card>
            <SectionTitle>Synchronisation</SectionTitle>
            <Text style={font.body}>
              {running ? 'Synchronisation en cours…'
                : lastSyncAt ? `Dernière synchronisation : ${fmtDateTime(lastSyncAt)}` : 'Pas encore synchronisé sur cet appareil.'}
            </Text>
            <Text style={font.small}>
              {pending ? `${plural(pending, 'modification en attente', 'modifications en attente')} d'envoi.` : 'Tout est envoyé.'}
            </Text>
            {error ? <Note tone="warn">{error}</Note> : null}
            {warnings.length ? <Note tone="warn">{`${plural(warnings.length, 'élément n’est', 'éléments ne sont')} pas passé${warnings.length > 1 ? 's' : ''} : ${warnings.slice(0, 3).join(' ; ')}`}</Note> : null}
            <Button label="Synchroniser maintenant" icon="sync-outline" kind="primary" busy={running}
              onPress={async () => { const r = await syncNow(); if (r) toast(`Synchronisé : ${plural(r.pushed, 'élément envoyé', 'éléments envoyés')}, ${plural(r.pulled, 'reçu', 'reçus')}.`); }} />
            <Text style={font.small}>
              La synchronisation se fait aussi toute seule : à l'ouverture, au retour dans l'application et quelques secondes après chaque saisie, quand il y a du réseau.
            </Text>
          </Card>

          <Card>
            <SectionTitle>Mon compte</SectionTitle>
            <PasswordChange />
            <Button label="Se déconnecter" icon="log-out-outline" onPress={onSignOut} />
            <Button label="Demander la suppression de mon compte" icon="trash-outline" kind="ghost" onPress={askDeletion} />
          </Card>
        </>
      )}
      <Button label="Retour aux dossiers" kind="ghost" onPress={() => router.back()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md, paddingBottom: 60 },
  name: { fontSize: 18, fontWeight: '700', color: colors.navy900 },
});
