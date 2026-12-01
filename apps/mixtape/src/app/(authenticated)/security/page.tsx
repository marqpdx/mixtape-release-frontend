"use client";

import { useState } from "react";
import { Box, Button, Heading, Input, Link, Stack, Text } from "@chakra-ui/react";
import { beginTwoFactorReplacement, completeLoginChallenge, regenerateRecoveryCodes } from "@mixtape/api/clients/auth/api";
import type { EnrollmentSetup } from "@mixtape/core/types/auth";
import { useAuth } from "@/lib/auth/AuthContext";

export default function SecurityPage() {
  const { user, refreshUser } = useAuth();
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<EnrollmentSetup | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [signInRequired, setSignInRequired] = useState(false);
  if (!user?.is_staff && !user?.is_superuser) return <Box className="sec-root"><Text>Two-factor enrollment is currently available for staff accounts.</Text></Box>;
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await action(); }
    catch (err) { setError(err instanceof Error ? err.message : "Security update failed."); }
    finally { setBusy(false); }
  };
  return <Stack className="sec-root" gap={4} maxW="lg" p={6}>
    <Heading>Account security</Heading>
    <Text>Device replacement and recovery-code regeneration require a password and a second-factor sign-in within the last ten minutes.</Text>
    {error && <Text role="alert">{error}</Text>}
    {codes.length ? <Stack className="sec-recovery" gap={3}>
      <Heading size="md">Save your new recovery codes</Heading>
      <Text>Each code works once. Previous recovery codes no longer work.</Text>
      <Text as="pre" whiteSpace="pre-wrap" userSelect="text">{codes.join("\n")}</Text>
      {signInRequired && <Link href="/app/login">I saved the codes — sign in again</Link>}
    </Stack> : setup ? <Stack className="sec-setup" gap={3}>
      <Text>Add this time-based key to your new authenticator, then confirm its code.</Text>
      <Text as="code" userSelect="all">{setup.manual_key}</Text>
      <Input aria-label="New authenticator code" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} />
      <Button loading={busy} onClick={() => void run(async () => {
        const result = await completeLoginChallenge(setup.challenge, code);
        setCodes(result.recoveryCodes || []); setSetup(null); setCode(""); await refreshUser();
      })}>Confirm new device</Button>
      <Button variant="ghost" onClick={() => { setSetup(null); setCode(""); }}>Cancel replacement</Button>
    </Stack> : <Stack className="sec-actions" gap={3}>
      <Input aria-label="Current password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
      <Button loading={busy} onClick={() => void run(async () => {
        setSetup(await beginTwoFactorReplacement(password)); setPassword("");
      })}>Replace authenticator</Button>
      <Button loading={busy} onClick={() => void run(async () => {
        setCodes(await regenerateRecoveryCodes(password)); setPassword(""); setSignInRequired(true);
      })}>Generate new recovery codes and sign out</Button>
      <Link href="/app/login">Sign in again for a fresh verification</Link>
    </Stack>}
  </Stack>;
}
