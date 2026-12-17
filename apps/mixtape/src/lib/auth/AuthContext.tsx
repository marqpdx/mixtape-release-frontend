// src/lib/auth/AuthContext.tsx

'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback, useRef } from 'react';
import { UserIdentity, LoginCredentials, RegisterData, AuthCompletion } from '@mixtape/core/types/auth';
import * as authApi from '@mixtape/api/clients/auth/api';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { getAccessToken, onSessionExpired } from '@mixtape/auth/tokenStorage';

interface AuthContextType {
  user: UserIdentity | null;
  isLoading: boolean;
  authError?: string | null;
  isAuthenticated: boolean;
  login: (credentials: LoginCredentials) => Promise<UserIdentity>;
  verifyLogin: (challenge: string, code: string, method?: 'totp' | 'recovery') => Promise<AuthCompletion>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  refreshPermissions: () => Promise<void>;
  assumeUser: (username: string) => Promise<void>;
  exitAssumeUser: () => Promise<void>;
  can: (permission: string) => boolean;
  canInGroup: (permission: string, groupSlug: string) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);


export const safeRedirect = (value: string | null, fallback = "/dashboard") => {
  // allow only same-site paths
  if (!value) return fallback;
  try {
    // absolute URL? reject
    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin) return fallback;
    const nextPath = url.pathname + url.search + url.hash;
    return nextPath.startsWith("/app/") ? nextPath.slice("/app".length) : nextPath;
  } catch {
    // relative path is fine if it starts with /
    if (!value.startsWith("/")) return fallback;
    return value.startsWith("/app/") ? value.slice("/app".length) : value;
  }
};


export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserIdentity | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const pendingCheck = useRef<Promise<void> | null>(null);
  const identityVersion = useRef(0);
  const router = useRouter();
  const queryClient = useQueryClient();

  const checkAuthStatus = useCallback((): Promise<void> => {
    if (pendingCheck.current) return pendingCheck.current;
    const version = identityVersion.current;
    const check = (async () => {
      try {
        const userData = await authApi.checkAuth();
        if (version !== identityVersion.current) return;
        setUser(userData);
        setAuthError(null);
      } catch {
        if (version !== identityVersion.current) return;
        // Keep the identity and mounted editor on transient failures.
        setAuthError('Could not check your session. Check your connection and try again.');
      } finally {
        setIsLoading(false);
      }
    })();
    pendingCheck.current = check;
    void check.finally(() => { pendingCheck.current = null; });
    return check;
  }, []);

  useEffect(() => onSessionExpired(() => {
    identityVersion.current += 1;
    setUser(null);
    setAuthError(null);
    setIsLoading(false);
    queryClient.clear();
  }), [queryClient]);

  useEffect(() => {
    void authApi.initializeCsrf();
    if (new URLSearchParams(window.location.search).get('logout') === 'true') {
      setIsLoading(false);
      return;
    }
    void checkAuthStatus();
  }, [checkAuthStatus]);

  useEffect(() => {
    const recover = () => {
      if (document.visibilityState === 'visible' && !getAccessToken() && (user || authError)) {
        void checkAuthStatus();
      }
    };
    window.addEventListener('focus', recover);
    window.addEventListener('online', recover);
    document.addEventListener('visibilitychange', recover);
    return () => {
      window.removeEventListener('focus', recover);
      window.removeEventListener('online', recover);
      document.removeEventListener('visibilitychange', recover);
    };
  }, [checkAuthStatus, user, authError]);

  const login = useCallback(async (credentials: LoginCredentials) => {
    identityVersion.current += 1;
    try {
      console.log('[AuthContext] Login started');
      const userData = await authApi.login(credentials);
      console.log('[AuthContext] Login successful, setting user:', userData.email);
      setUser(userData);
      setAuthError(null);
      console.log('[AuthContext] User state updated');
      // Note: Redirect is handled by the calling component
      return userData;
    } catch (error) {
      if (!(error instanceof authApi.TwoFactorRequiredError)) console.error('[AuthContext] Login failed');
      throw error;
    }
  }, []);

  const verifyLogin = useCallback(async (challenge: string, code: string, method: 'totp' | 'recovery' = 'totp') => {
    identityVersion.current += 1;
    const result = await authApi.completeLoginChallenge(challenge, code, method);
    setUser(result.user);
    setAuthError(null);
    return result;
  }, []);

  const register = useCallback(async (data: RegisterData) => {
    try {
      await authApi.register(data);
      // After successful registration, redirect to login
      router.push('/login?registered=true');
    } catch (error) {
      throw error;
    }
  }, [router]);

  const logout = useCallback(async () => {
    identityVersion.current += 1;
    try {
      await authApi.logout();
      setUser(null);
      // Add logout flag to bypass middleware redirect
      // This solves the timing issue where cookies aren't deleted yet when middleware runs
      router.push('/login?logout=true');
    } catch (error) {
      console.error('Logout failed:', error);
      setUser(null);
      router.push('/login?logout=true');
    }
  }, [router]);

  const refreshUser = checkAuthStatus;

  const refreshPermissions = useCallback(async () => {
    try {
      const permissions = await authApi.refreshPermissions();
      // Update user with new permissions
      setUser(prevUser => {
        if (!prevUser) return null;
        return {
          ...prevUser,
          permissions
        };
      });
    } catch (error: unknown) {
      console.error('Failed to refresh permissions:', error);
    }
  }, []);

  const assumeUser = useCallback(async (username: string) => {
    identityVersion.current += 1;
    await queryClient.cancelQueries();
    queryClient.clear();
    const identity = await authApi.assumeUser(username);
    await queryClient.cancelQueries();
    queryClient.clear();
    setUser(identity);
  }, [queryClient]);

  const exitAssumeUser = useCallback(async () => {
    identityVersion.current += 1;
    await queryClient.cancelQueries();
    queryClient.clear();
    const identity = await authApi.exitAssumeUser();
    await queryClient.cancelQueries();
    queryClient.clear();
    setUser(identity);
  }, [queryClient]);

  /**
   * Check if user has a permission globally (across all groups)
   */
  const can = useCallback((permission: string): boolean => {
    if (!user?.permissions) return false;
    return user.permissions.effective.includes(permission);
  }, [user]);

  /**
   * Check if user has a permission within a specific group
   */
  const canInGroup = useCallback((permission: string, groupSlug: string): boolean => {
    if (!user?.permissions) return false;
    const groupPerms = user.permissions.groups[groupSlug];
    if (!groupPerms) return false;
    return groupPerms.permissions.includes(permission);
  }, [user]);

  const value: AuthContextType = {
    user,
    isLoading,
    authError,
    isAuthenticated: !!user,
    login,
    verifyLogin,
    register,
    logout,
    refreshUser,
    refreshPermissions,
    assumeUser,
    exitAssumeUser,
    can,
    canInGroup,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Hook to access auth context
 * Must be used within AuthProvider
 */
export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);

  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }

  return context;
}
