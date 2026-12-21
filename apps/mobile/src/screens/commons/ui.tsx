import type { PropsWithChildren } from 'react';
import { ActivityIndicator, Button, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { makerTheme as t } from './theme';

export function Screen({ children }: PropsWithChildren) {
  return <SafeAreaView edges={['bottom']} style={styles.root}><KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>{children}</ScrollView></KeyboardAvoidingView></SafeAreaView>;
}
export function Card({ children }: PropsWithChildren) { return <View style={styles.card}>{children}</View>; }
export function Heading({ children }: PropsWithChildren) { return <Text accessibilityRole="header" style={styles.heading}>{children}</Text>; }
export function Copy({ children }: PropsWithChildren) { return <Text style={styles.body}>{children}</Text>; }
export function Notice({ children }: PropsWithChildren) { return <Text accessibilityLiveRegion="polite" style={styles.body}>{children}</Text>; }
export function Failure({ message, retry }: { message: string; retry?: () => void }) {
  return <View accessibilityLiveRegion="assertive"><Text style={styles.error}>{message}</Text>{retry && <Action title="Try again" onPress={retry} />}</View>;
}
export function Busy() { return <View style={styles.busy}><ActivityIndicator color={t.colors.action} /><Copy>Loading…</Copy></View>; }
export function Action({ title, onPress, disabled = false }: { title: string; onPress: () => void; disabled?: boolean }) {
  return <View style={styles.action}><Button title={title} onPress={onPress} disabled={disabled} color={t.colors.action} /></View>;
}
export const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: t.colors.background },
  page: { padding: t.space.medium, gap: t.space.medium },
  card: { borderWidth: 1, borderColor: t.colors.border, padding: t.space.medium, gap: t.space.small },
  heading: { color: t.colors.text, fontSize: t.type.heading, fontWeight: '600' },
  body: { color: t.colors.text, fontSize: t.type.body, lineHeight: t.type.body * 1.5 },
  error: { color: t.colors.error, fontSize: t.type.body },
  action: { marginVertical: t.space.small },
  busy: { gap: t.space.small },
  input: { borderWidth: 1, borderColor: t.colors.border, color: t.colors.text, fontSize: t.type.body, minHeight: 120, padding: t.space.small, textAlignVertical: 'top' },
  image: { width: '100%', height: 220, resizeMode: 'contain', backgroundColor: t.colors.background },
});
