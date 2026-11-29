import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authApi } from '../api/services/authApi';
import { extractErrorMessage } from '../api/client';

const AuthContext = createContext(null);

/**
 * Safely decodes a base64url-encoded JWT token without external libraries.
 */
function parseJwt(token) {
  try {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

/**
 * Normalizes backend role names (e.g. ROLE_ADMIN, ADMIN, admin) into standard UI role keys.
 * Backend-issued claims are the sole source of truth.
 */
export function normalizeRoles(rolesInput) {
  if (!rolesInput) return [];
  const list = Array.isArray(rolesInput) ? rolesInput : [rolesInput];
  return list
    .filter(Boolean)
    .map((r) => String(r).toUpperCase().replace(/^ROLE_/, ''));
}

/**
 * Derives the active workspace role strictly from verified backend JWT claims or verified user entity.
 * Priority given to requested role context IF AND ONLY IF verified assigned roles authorize it.
 * Lower-privileged accounts can NEVER inherit or assume higher privileges.
 */
export function resolveRole(claims, userObject, requestedRole) {
  // 1. Authoritative verified roles from signed JWT or verified user entity
  const rawRoles = claims?.roles || userObject?.roles || [];
  const verifiedRoles = normalizeRoles(rawRoles);

  const hasAdmin = verifiedRoles.includes('ADMIN');
  const hasController = verifiedRoles.includes('CONTROLLER');
  const hasUser = verifiedRoles.includes('USER');

  // 2. Validate candidate requested role against assigned authorities
  const candidate = (requestedRole || claims?.selected_role || claims?.selectedRole || '')
    .toString()
    .toUpperCase()
    .replace(/^ROLE_/, '')
    .trim();

  if (candidate === 'ADMIN' && hasAdmin) {
    return 'admin';
  }
  if (candidate === 'CONTROLLER' && (hasAdmin || hasController)) {
    return 'controller';
  }
  if (candidate === 'USER' && (hasAdmin || hasController || hasUser)) {
    return 'user';
  }

  // 3. Fallback: highest authorized role strictly according to assigned authorities
  if (hasAdmin) return 'admin';
  if (hasController) return 'controller';
  if (hasUser) return 'user';

  return 'user';
}

function getInitialAuthState() {
  try {
    const storedToken = localStorage.getItem('omragul_access_token') || localStorage.getItem('omnirag_access_token');
    const storedUser = localStorage.getItem('omragul_user') || localStorage.getItem('omnirag_user');
    const storedSelectedRole = localStorage.getItem('omragul_selected_role') || localStorage.getItem('omragul_role');

    if (storedToken) {
      const claims = parseJwt(storedToken);
      const isExpired = claims?.exp && claims.exp * 1000 < Date.now();

      if (!isExpired && claims) {
        const parsedUser = storedUser ? JSON.parse(storedUser) : null;
        const resolvedRole = resolveRole(claims, parsedUser, storedSelectedRole);
        const permissions = Array.isArray(claims?.permissions) ? claims.permissions : [];

        // Synchronize storage with verified role to prevent stale manipulation
        localStorage.setItem('omragul_role', resolvedRole);
        localStorage.setItem('omragul_selected_role', resolvedRole);
        localStorage.setItem('omnirag_role', resolvedRole);

        return {
          user: parsedUser,
          token: storedToken,
          role: resolvedRole,
          permissions,
        };
      }
      // Expired token: clear storage
      localStorage.removeItem('omragul_access_token');
      localStorage.removeItem('omragul_refresh_token');
      localStorage.removeItem('omragul_user');
      localStorage.removeItem('omragul_role');
      localStorage.removeItem('omragul_selected_role');
      localStorage.removeItem('omnirag_access_token');
      localStorage.removeItem('omnirag_refresh_token');
      localStorage.removeItem('omnirag_user');
      localStorage.removeItem('omnirag_role');
    }
  } catch (e) {
    console.warn('Failed to restore auth session:', e);
  }
  return { user: null, token: null, role: 'user', permissions: [] };
}

export function AuthProvider({ children }) {
  const [initial] = useState(getInitialAuthState);
  const [user, setUser] = useState(initial.user);
  const [accessToken, setAccessToken] = useState(initial.token);
  const [role, setRole] = useState(initial.role);
  const [permissions, setPermissions] = useState(initial.permissions);
  const [isLoading, setIsLoading] = useState(false);
  const [authError, setAuthError] = useState(null);

  // Listen to 401 refresh failure events
  useEffect(() => {
    const handleForceLogout = () => {
      setUser(null);
      setAccessToken(null);
      setRole('user');
      setPermissions([]);
      setAuthError('Your session has expired. Please sign in again.');
    };

    window.addEventListener('omragul:auth_logout', handleForceLogout);
    window.addEventListener('omnirag:auth_logout', handleForceLogout);
    return () => {
      window.removeEventListener('omragul:auth_logout', handleForceLogout);
      window.removeEventListener('omnirag:auth_logout', handleForceLogout);
    };
  }, []);

  const login = useCallback(async (credentials) => {
    setAuthError(null);
    setIsLoading(true);
    try {
      const data = await authApi.login({
        identifier: credentials.identifier || credentials.email || credentials.username,
        password: credentials.password,
        selectedRole: credentials.selectedRole,
      });

      const token = data.accessToken || data.access_token;
      const refreshToken = data.refreshToken || data.refresh_token;
      const userData = data.user;

      if (!token) {
        throw new Error('Authentication succeeded but no access token was returned.');
      }

      const claims = parseJwt(token);
      const determinedRole = resolveRole(claims, userData, credentials.selectedRole);
      const tokenPermissions = Array.isArray(claims?.permissions) ? claims.permissions : [];

      localStorage.setItem('omragul_access_token', token);
      localStorage.setItem('omnirag_access_token', token);
      if (refreshToken) {
        localStorage.setItem('omragul_refresh_token', refreshToken);
        localStorage.setItem('omnirag_refresh_token', refreshToken);
      }
      if (userData) {
        localStorage.setItem('omragul_user', JSON.stringify(userData));
        localStorage.setItem('omnirag_user', JSON.stringify(userData));
      }
      localStorage.setItem('omragul_role', determinedRole);
      localStorage.setItem('omragul_selected_role', determinedRole);
      localStorage.setItem('omnirag_role', determinedRole);

      setAccessToken(token);
      setUser(userData);
      setRole(determinedRole);
      setPermissions(tokenPermissions);

      return { success: true, role: determinedRole, user: userData };
    } catch (err) {
      const msg = extractErrorMessage(err);
      setAuthError(msg);
      throw new Error(msg, { cause: err });
    } finally {
      setIsLoading(false);
    }
  }, []);

  const signup = useCallback(async (formData) => {
    setAuthError(null);
    setIsLoading(true);
    try {
      const data = await authApi.signup(formData);
      return data;
    } catch (err) {
      const msg = extractErrorMessage(err);
      setAuthError(msg);
      throw new Error(msg, { cause: err });
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = localStorage.getItem('omragul_refresh_token') || localStorage.getItem('omnirag_refresh_token');
    if (refreshToken) {
      try {
        await authApi.logout(refreshToken);
      } catch (err) {
        console.warn('Backend logout encountered error (proceeding with local cleanup):', err);
      }
    }

    // Clear all auth and cached items from localStorage
    try {
      const localKeys = Object.keys(localStorage);
      for (const k of localKeys) {
        if (k && (k.startsWith('omragul_') || k.startsWith('omnirag_'))) {
          localStorage.removeItem(k);
        }
      }
    } catch {
      // Storage iteration safety
    }

    // Clear user cached items from sessionStorage
    try {
      const sessionKeys = Object.keys(sessionStorage);
      for (const k of sessionKeys) {
        if (k && (k.startsWith('omragul_') || k.startsWith('omnirag_'))) {
          sessionStorage.removeItem(k);
        }
      }
    } catch {
      // Storage iteration safety
    }

    setAccessToken(null);
    setUser(null);
    setRole('user');
    setPermissions([]);
    setAuthError(null);

    window.dispatchEvent(new CustomEvent('omragul:auth_logout'));
    window.dispatchEvent(new CustomEvent('omnirag:auth_logout'));
  }, []);

  const hasPermission = useCallback((permissionName) => {
    if (!permissionName) return true;
    if (role === 'admin') return true;
    return permissions.includes(permissionName);
  }, [role, permissions]);

  const value = {
    user,
    accessToken,
    role,
    permissions,
    hasPermission,
    isAuthenticated: Boolean(accessToken),
    isLoading,
    authError,
    setAuthError,
    login,
    signup,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
