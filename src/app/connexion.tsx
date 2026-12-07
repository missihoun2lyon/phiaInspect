/** Écran de connexion : seul écran accessible tant que personne n'est connecté sur l'appareil. */
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoginForm } from '../features/auth/LoginForm';
import { colors, font, space } from '../ui/theme';

const logo = require('../../assets/images/logo-phiatec.jpg');

export default function SignInScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <Image source={logo} style={styles.logo} resizeMode="contain" accessibilityLabel="PHIATEC" />
            <Text style={styles.title}>Phiainspect</Text>
            <Text style={font.small}>Inspection de rayonnages métalliques</Text>
          </View>
          <View style={styles.form}>
            <LoginForm />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  page: { flexGrow: 1, justifyContent: 'center', padding: space.lg, gap: space.lg },
  brand: { alignItems: 'center', gap: 4 },
  logo: { width: 200, height: 100 },
  title: { fontSize: 24, fontWeight: '800', color: colors.navy900 },
  form: { width: '100%', maxWidth: 460, alignSelf: 'center' },
});
