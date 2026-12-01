import { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { login, completeLoginChallenge, beginTwoFactorEnrollment, TwoFactorRequiredError } from '@mixtape/api/clients/auth/api';
import type { TwoFactorChallenge, UserIdentity } from '@mixtape/core/types/auth';
import { useAuthStore } from '../stores/authStore';

interface LoginScreenProps {
  onLoginSuccess: () => void;
}

const LAST_IDENTIFIER_KEY = 'mixtape.mobile.lastIdentifier';

export default function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  const setUser = useAuthStore((state) => state.setUser);
  const passwordInputRef = useRef<TextInput | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  const [code, setCode] = useState('');
  const [method, setMethod] = useState<'totp' | 'recovery'>('totp');
  const [manualKey, setManualKey] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [completedUser, setCompletedUser] = useState<UserIdentity | null>(null);

  const setupFactor = async (input: { identifier: string; password: string } | { challenge: string }) => {
    const setup = await beginTwoFactorEnrollment(input);
    setChallenge({ success: false, otp_required: true, enrollment_required: true,
      challenge: setup.challenge, expires_at: setup.expires_at, methods: ['totp'] });
    setManualKey(setup.manual_key);
    setPassword('');
  };

  useEffect(() => {
    let active = true;

    void AsyncStorage.getItem(LAST_IDENTIFIER_KEY).then((value) => {
      if (!active || !value) {
        return;
      }

      setEmail(value);
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!challenge || recoveryCodes.length) return;
    const timer = setTimeout(() => {
      setChallenge(null); setCode(''); setManualKey(''); setMethod('totp');
      setError('Sign-in expired. Enter your password to restart.');
    }, Math.max(0, challenge.expires_at * 1000 - Date.now()));
    return () => clearTimeout(timer);
  }, [challenge, recoveryCodes.length]);

  const handleLogin = async () => {
    setError('');
    setIsLoading(true);

    try {
      // Validate inputs
      if (!challenge && (!email || !password)) {
        setError('Please enter email/username and password');
        return;
      }

      let user: UserIdentity;
      if (challenge) {
        const completed = await completeLoginChallenge(challenge.challenge, code, method);
        user = completed.user;
        setCode('');
        if (completed.recoveryCodes?.length) {
          setManualKey('');
          setRecoveryCodes(completed.recoveryCodes);
          setCompletedUser(user);
          return;
        }
      } else {
        user = await login({ identifier: email, password });
      }

      void AsyncStorage.setItem(LAST_IDENTIFIER_KEY, email.trim());
      Keyboard.dismiss();

      setUser(user);
      onLoginSuccess();
    } catch (err: unknown) {
      if (err instanceof TwoFactorRequiredError) {
        setChallenge(err.challenge);
        setPassword('');
        if (err.challenge.enrollment_required) {
          try { await setupFactor({ challenge: err.challenge.challenge }); }
          catch { setError('Setup failed. Restart sign-in to retry.'); }
        }
      } else {
        setError(err instanceof Error ? err.message : 'Login failed. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <StatusBar style="auto" />

      <View style={styles.content}>
        <Text style={styles.title}>Mixtape</Text>
        <Text style={styles.subtitle}>Sign in to continue</Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {recoveryCodes.length ? <View>
          <Text style={styles.subtitle}>Save these single-use recovery codes before continuing.</Text>
          <Text selectable testID="recovery-codes" style={styles.input}>{recoveryCodes.join('\n')}</Text>
          <TouchableOpacity style={styles.button} onPress={() => {
            if (completedUser) { setUser(completedUser); onLoginSuccess(); }
          }} accessibilityRole="button"><Text style={styles.buttonText}>I saved these codes</Text></TouchableOpacity>
        </View> : <>
        {challenge ? <View>
          {manualKey ? <>
            <Text style={styles.subtitle}>Add this time-based key to your authenticator.</Text>
            <Text selectable testID="manual-key" style={styles.input}>{manualKey}</Text>
          </> : null}
          <TextInput style={styles.input} value={code} onChangeText={setCode} autoFocus
            placeholder={method === 'totp' ? 'Authenticator code' : 'Recovery code'}
            autoCapitalize="none" autoComplete="one-time-code" textContentType="oneTimeCode"
            accessibilityLabel={method === 'totp' ? 'Authenticator code' : 'Recovery code'}
            editable={!isLoading} returnKeyType="go" onSubmitEditing={() => void handleLogin()} />
          {!challenge.enrollment_required && <TouchableOpacity onPress={() => {
            setMethod(method === 'totp' ? 'recovery' : 'totp'); setCode('');
          }} accessibilityRole="button"><Text style={styles.passwordToggleText}>{method === 'totp' ? 'Use a recovery code' : 'Use authenticator'}</Text></TouchableOpacity>}
          <TouchableOpacity disabled={isLoading} onPress={() => {
            setChallenge(null); setCode(''); setManualKey(''); setMethod('totp'); setError('');
          }} accessibilityRole="button"><Text style={styles.passwordToggleText}>Restart sign-in</Text></TouchableOpacity>
        </View> : <>
        <TextInput
          style={styles.input}
          placeholder="Email or username"
          placeholderTextColor="#7A8694"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          keyboardType="default"
          returnKeyType="next"
          importantForAutofill="yes"
          textContentType="username"
          editable={!isLoading}
          selectionColor="#0E5AA7"
          onSubmitEditing={() => passwordInputRef.current?.focus()}
        />

        <View style={styles.passwordRow}>
          <TextInput
            ref={passwordInputRef}
            style={[styles.input, styles.passwordInput]}
            placeholder="Password"
            placeholderTextColor="#7A8694"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            importantForAutofill="yes"
            editable={!isLoading}
            selectionColor="#0E5AA7"
            blurOnSubmit={false}
            onSubmitEditing={() => {
              void handleLogin();
            }}
          />

          <TouchableOpacity
            style={styles.passwordToggle}
            onPress={() => setShowPassword((value) => !value)}
            activeOpacity={0.75}
            disabled={isLoading}
            accessibilityRole="button"
            accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
          >
            <Text style={styles.passwordToggleText}>
              {showPassword ? 'Hide' : 'Show'}
            </Text>
          </TouchableOpacity>
        </View>
        </>}

        <TouchableOpacity
          style={[styles.button, isLoading && styles.buttonDisabled]}
          onPress={handleLogin}
          disabled={isLoading}
          accessibilityRole="button"
          accessibilityLabel="Sign in"
        >
          {isLoading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>{challenge ? "Verify and sign in" : "Sign In"}</Text>
          )}
        </TouchableOpacity>
        {!challenge && <TouchableOpacity disabled={isLoading} accessibilityRole="button" onPress={async () => {
          setError(''); setIsLoading(true);
          try { await setupFactor({ identifier: email, password }); }
          catch (err) { setError(err instanceof Error ? err.message : 'Setup failed.'); }
          finally { setIsLoading(false); }
        }}><Text style={styles.passwordToggleText}>Set up an authenticator</Text></TouchableOpacity>}
        </>}

        <Text style={styles.footer}>
          Using shared packages from @mixtape/* 🚀
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 18,
    color: '#666',
    marginBottom: 40,
    textAlign: 'center',
  },
  input: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 8,
    marginBottom: 16,
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#ddd',
    color: '#13293D',
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    backgroundColor: '#fff',
    marginBottom: 16,
  },
  passwordInput: {
    flex: 1,
    marginBottom: 0,
    borderWidth: 0,
  },
  passwordToggle: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  passwordToggleText: {
    color: '#0E5AA7',
    fontSize: 14,
    fontWeight: '700',
  },
  button: {
    backgroundColor: '#007AFF',
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
  error: {
    color: '#ff3b30',
    marginBottom: 16,
    textAlign: 'center',
  },
  footer: {
    marginTop: 24,
    textAlign: 'center',
    color: '#999',
    fontSize: 12,
  },
});
