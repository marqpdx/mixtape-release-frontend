// src/types/auth.ts

/**
 * User roles in the system
 */
export type Role = 'admin' | 'steward' | 'member';

/**
 * System permissions following Resource:Action pattern
 */
export type Permission =
  // User management
  | 'users:read'
  | 'users:write'
  | 'users:delete'
  // Content management
  | 'posts:read'
  | 'posts:write'
  | 'posts:delete'
  | 'posts:publish'
  // Member management
  | 'members:read'
  | 'members:write'
  | 'members:invite'
  // Admin operations
  | 'admin:access'
  | 'admin:settings';

/**
 * User profile information
 */
export interface UserProfile {
  id: string;
  slug: string;
  display_name: string;
  quick_intro: string;
  avatar_url: string;
  created_at: string;
  updated_at: string;
}

/**
 * Permissions data structure from backend
 */
export interface PermissionsData {
  granted: string[];  // All granted permissions (de-duplicated)
  effective: string[]; // All effective permissions (includes inheritance in Phase 2+)
  groups: {
    [groupSlug: string]: {
      roles: string[];
      permissions: string[];
    };
  };
}

/**
 * Complete user identity with auth information
 */
export interface UserIdentity {
  id: string;
  username: string;
  email: string;
  first_name?: string;
  last_name?: string;
  is_active: boolean;
  is_staff: boolean;
  is_superuser: boolean;
  can_use_beacon?: boolean;
  can_use_lighthouse?: boolean; // backward compat alias
  date_joined: string | null;
  roles: Role[];
  profile: UserProfile | null;
  groups?: Array<{
    id: string;
    name: string;
    slug: string;
  }>;
  permissions?: PermissionsData;
  impersonation?: {
    is_impersonating: boolean;
    started_at?: string | null;
    impersonated_by?: {
      username: string;
      first_name?: string;
    } | null;
  };
}

/**
 * Login credentials
 */
export interface LoginCredentials {
  identifier: string; // username or email
  password: string;
}

/**
 * Registration data
 */
export interface RegisterData {
  username: string;
  email: string;
  password: string;
  first_name?: string;
  last_name?: string;
}

/**
 * Auth API response for login/refresh
 */
export interface AuthResponse {
  success: boolean;
  access: string;
  access_expires: number;
  refresh?: string; // Should not be sent if using httpOnly cookies
  refresh_expires?: number;
  user?: {
    id: string;
    username: string;
    email: string;
  };
  detail?: string; // Error message
  code?: string; // Error code
}

/**
 * Auth error codes from backend
 */
export type AuthErrorCode =
  | 'invalid_credentials'
  | 'user_not_found'
  | 'user_inactive'
  | 'no_refresh_cookie'
  | 'invalid_refresh_token'
  | 'token_expired'
  | 'unknown_error';

/**
 * Auth error with structured information
 */
export interface AuthError extends Error {
  code?: AuthErrorCode;
  status?: number;
  detail?: string;
}


/** A password-verified challenge is not an authenticated identity. */
export interface TwoFactorChallenge {
  success: false;
  otp_required: true;
  enrollment_required: boolean;
  challenge: string;
  expires_at: number;
  methods: Array<'totp' | 'recovery'>;
}
export type LoginStartResult =
  | { status: 'authenticated'; user: UserIdentity }
  | { status: 'challenge'; challenge: TwoFactorChallenge };
export interface AuthCompletion {
  user: UserIdentity;
  recoveryCodes?: string[];
}
export interface EnrollmentSetup {
  challenge: string;
  expires_at: number;
  manual_key: string;
  provisioning_uri: string;
}
