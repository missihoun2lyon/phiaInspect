/** Formulaire de connexion : adresse et mot de passe du compte créé par le responsable */
import { useState } from 'react';
import { Text } from 'react-native';
import { useAuthStore } from '../../state/authStore';
import { Button, Card, Field, SectionTitle } from '../../ui/components';
import { font } from '../../ui/theme';

export function LoginForm() {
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
        Avec le compte créé par le responsable PHIATEC. La connexion est gardée sur cet appareil : vous ne la referez qu'après une déconnexion.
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

