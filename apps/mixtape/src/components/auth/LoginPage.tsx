// apps/mixtape/src/components/auth/LoginPage.tsx

"use client";

import {
  Box,
  Button,
  Center,
  Container,
  Heading,
  Input,
  InputGroup,
  IconButton,
  Link,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useEffect, useState } from "react";
import { IconEye, IconEyeOff } from "@tabler/icons-react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { useColorModeValue } from "@components/ui/color-mode";
import { safeRedirect, useAuth } from "@/lib/auth/AuthContext";
import { toaster } from "@mixtape/core/lib/toaster";
import * as authApi from "@mixtape/api/clients/auth/api";
import { getAccessToken, getTokenExpiry } from "@mixtape/auth/tokenStorage";
import { fetchUserGroups } from "@mixtape/api/clients/group/groupApi";

import type { TwoFactorChallenge, UserIdentity } from "@mixtape/core/types/auth";

import { LoginFormProps } from "./interfaces";

const LoginPage: React.FC = () => {
  const { login, verifyLogin } = useAuth();
  const router = useRouter();
  const containerBg = useColorModeValue("white", "gray.700");
  const headingColor = useColorModeValue("gray.800", "white");
  const subtitleColor = useColorModeValue("gray.600", "gray.400");
  const inputBg = useColorModeValue("yellow.100", "gray.800");
  const searchParams = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  const [code, setCode] = useState('');
  const [method, setMethod] = useState<'totp' | 'recovery'>('totp');
  const [manualKey, setManualKey] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [completedUser, setCompletedUser] = useState<UserIdentity | null>(null);

  const [formData, setFormData] = useState<LoginFormProps>({
    identifier: searchParams.get("username") || "",
    password: "",
  });

  useEffect(() => {
    if (!challenge || recoveryCodes.length) return;
    const timer = setTimeout(() => {
      setChallenge(null); setManualKey(''); setCode(''); setMethod('totp');
      toaster.error({ title: 'Sign-in expired', description: 'Enter your password to restart.' });
    }, Math.max(0, challenge.expires_at * 1000 - Date.now()));
    return () => clearTimeout(timer);
  }, [challenge, recoveryCodes.length]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value,
    });
  };

  const finishLogin = async (userData: UserIdentity) => {
      toaster.success({
        title: "Login successful",
        description: "Welcome back!",
      });

      // Catalyst cross-origin return: relay back to the tenant workspace with hash token.
      // Crossroads sends ?catalyst_return=<url> when it redirects unauthenticated users here.
      // Only trusted Crossroads subdomains are honored.
      const catalystReturn = searchParams.get("catalyst_return");
      if (catalystReturn) {
        try {
          const returnUrl = new URL(catalystReturn);
          const hostname = returnUrl.hostname;
          const isTrusted =
            hostname.endsWith(".localhost") || hostname.endsWith(".crossroads.place");
          if (isTrusted) {
            const token = getAccessToken() || "";
            const expSec = getTokenExpiry() ? Math.floor(getTokenExpiry()! / 1000) : 0;
            window.location.href = `${catalystReturn}#at=${encodeURIComponent(token)}&exp=${expSec}`;
            return;
          }
        } catch {
          // Invalid URL — fall through to normal redirect
        }
      }

      // Post-invite flow: redirect to the member group page.
      const postInviteGroup = searchParams.get("post_invite_group");
      if (postInviteGroup) {
        router.push(`/groups/${encodeURIComponent(postInviteGroup)}`);
        return;
      }

      const requestedRedirect = searchParams.get("redirect");
      if (requestedRedirect) {
        const redirectTo = safeRedirect(requestedRedirect, "/dashboard");
        router.push(redirectTo);
        return;
      }

      // Superuser always goes to Atrium.
      if (userData.is_superuser) {
        router.push("/atrium");
        return;
      }

      // Non-superuser: route based on non-default group membership.
      try {
        const groups = await fetchUserGroups();
        const defaultSlug = process.env.NEXT_PUBLIC_DEFAULT_GROUP_SLUG ?? "crossroads";
        const nonDefaultGroups = groups.filter((g) => g.slug !== defaultSlug);
        if (nonDefaultGroups.length === 1) {
          router.push(`/groups/${nonDefaultGroups[0].slug}`);
          return;
        }
      } catch {
        // Fall through to dashboard on any fetch error
      }

      router.push("/dashboard");

      console.log("LoginPage login successful");
  };

  const setupFactor = async (input: { challenge: string } | LoginFormProps) => {
    const setup = await authApi.beginTwoFactorEnrollment(input);
    setChallenge({ success: false, otp_required: true, enrollment_required: true,
      challenge: setup.challenge, expires_at: setup.expires_at, methods: ['totp'] });
    setManualKey(setup.manual_key);
    setFormData((previous) => ({ ...previous, password: '' }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      let userData: UserIdentity;
      if (challenge) {
        const completed = await verifyLogin(challenge.challenge, code, method);
        setCode('');
        userData = completed.user;
        if (completed.recoveryCodes?.length) {
          setRecoveryCodes(completed.recoveryCodes);
          setCompletedUser(userData);
          setManualKey('');
          return;
        }
      } else {
        userData = await login({ identifier: formData.identifier, password: formData.password });
      }

      await finishLogin(userData);

    } catch (error) {
      if (error instanceof authApi.TwoFactorRequiredError) {
        setChallenge(error.challenge);
        setFormData((previous) => ({ ...previous, password: '' }));
        if (error.challenge.enrollment_required) {
          try { await setupFactor({ challenge: error.challenge.challenge }); }
          catch { toaster.error({ title: 'Setup failed', description: 'Restart sign-in to try again.' }); }
        }
        return;
      }
      const message = error instanceof Error ? error.message : "Invalid credentials";
      toaster.error({
        title: "Login failed",
        description: message,
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
    <Center className="lgp-root" minH="100vh">
      <Container
        className="lgp-container"
        maxW="md"
        p={8}
        borderRadius="md"
        boxShadow="lg"
        bg={containerBg}
      >
        <Stack className="lgp-content" gap={6}>
          <Box textAlign="center">
            <Heading size="lg" color={headingColor}>
              Sign in to Crossroads
            </Heading>
            <Text color={subtitleColor}>
              Welcome back
            </Text>
          </Box>

          {recoveryCodes.length ? (
            <Stack className="lgp-recovery" gap={4}>
              <Heading size="md">Save your recovery codes</Heading>
              <Text>Each code works once. Save them before continuing; they will not be shown again.</Text>
              <Text as="pre" whiteSpace="pre-wrap" userSelect="text" data-testid="recovery-codes">{recoveryCodes.join('\n')}</Text>
              <Button onClick={() => { if (completedUser) void finishLogin(completedUser); }}>I saved these codes</Button>
            </Stack>
          ) : <form onSubmit={handleSubmit}>
            <Stack className="lgp-form" gap={4}>
              {challenge ? <>
                {manualKey && <>
                  <Text>Add this key to your authenticator as a time-based account, then enter its six-digit code.</Text>
                  <Text as="code" userSelect="all" data-testid="manual-key">{manualKey}</Text>
                </>}
                <Input aria-label={method === 'recovery' ? 'Recovery code' : 'Authenticator code'}
                  autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)}
                  autoFocus required data-testid="otp-input" />
                {!challenge.enrollment_required && <Button type="button" variant="ghost" onClick={() => {
                  setCode(''); setMethod(method === 'totp' ? 'recovery' : 'totp');
                }}>{method === 'totp' ? 'Use a recovery code' : 'Use authenticator'}</Button>}
                <Button type="button" variant="ghost" disabled={isLoading} onClick={() => {
                  setChallenge(null); setCode(''); setManualKey(''); setMethod('totp');
                }}>Restart sign-in</Button>
              </> : <>
              <Input
                aria-label="Username or Email"
                type="text"
                name="identifier"
                value={formData.identifier}
                onChange={handleChange}
                placeholder="Username or Email"
                bg={inputBg}
                data-testid="identifier-input"
                required
              />
              <InputGroup
                endElement={
                  <IconButton
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    size="sm"
                    variant="ghost"
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                  </IconButton>
                }
              >
                <Input
                  aria-label="Password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Password"
                  bg={inputBg}
                  data-testid="password-input"
                  required
                  pr="3rem"
                />
              </InputGroup>
              </>}

              <Button
                type="submit"
                data-testid="login-button"
                loading={isLoading}
                size="lg"
                colorScheme="blue"
              >
                {challenge ? 'Verify and sign in' : 'Sign In'}
              </Button>
              {!challenge && <Button type="button" variant="ghost" loading={isLoading} onClick={async () => {
                setIsLoading(true);
                try { await setupFactor(formData); }
                catch { toaster.error({ title: 'Setup failed', description: 'Check your credentials. Existing factors must be managed after sign-in.' }); }
                finally { setIsLoading(false); }
              }}>Set up an authenticator</Button>}

              <Stack className="lgp-links" direction="row" justify="space-between" fontSize="sm">
                <Link
                  color="blue.500"
                  onClick={() => router.push("/forgot-password")}
                  _hover={{ textDecoration: "underline" }}
                >
                  Forgot password?
                </Link>
                <Link
                  color="blue.500"
                  onClick={() => router.push("/signup")}
                  _hover={{ textDecoration: "underline" }}
                >
                  Sign up
                </Link>
              </Stack>
            </Stack>
          </form>}
        </Stack>
      </Container>
    </Center>
    </motion.div>
  );
};

export default LoginPage;
