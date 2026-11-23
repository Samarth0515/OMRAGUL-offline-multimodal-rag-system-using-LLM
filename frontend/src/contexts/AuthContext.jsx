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
 * Derives the active workspace role strictly from verified backend JWT claims or user entity.
 * Priority order: ADMIN > CONTROLLER > USER.
 */
function resolveRole(claims, userObject) {
  const rolesList = claims?.roles || userObject?.roles || [];
  const normalized = normalizeRoles(rolesList);

  if (normalized.includes('ADMIN')) return 'admin';
  if (normalized.includes('CONTROLLER')) return 'controller';
  if (normalized.includes('USER')) return 'user';

  return 'user';
}

function getInitialAuthState() {
  try {
    const storedToken = localStorage.getItem('omnirag_access_token');
    const storedUser = localStorage.getItem('omnirag_user');

    if (storedToken) {
      const claims = parseJwt(storedToken);
      const isExpired = claims?.exp && claims.exp * 1000 < Date.now();

      if (!isExpired) {
        const parsedUser = storedUser ? JSON.parse(storedUser) : null;
        const resolvedRole = resolveRole(claims, parsedUser);
        const permissions = Array.isArray(claims?.permissions) ? claims.permissions : [];

        return {
          user: parsedUser,
          token: storedToken,
          role: resolvedRole,
          permissions,
        };
      }
      // Expired token: clear storage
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

    window.addEventListener('omnirag:auth_logout', handleForceLogout);
    return () => window.removeEventListener('omnirag:auth_logout', handleForceLogout);
  }, []);

  const login = useCallback(async (credentials) => {
    setAuthError(null);
    setIsLoading(true);
    try {
      const data = await authApi.login({
        identifier: credentials.identifier || credentials.email || credentials.username,
        password: credentials.password,
      });

      const token = data.accessToken || data.access_token;
      const refreshToken = data.refreshToken || data.refresh_token;
      const userData = data.user;

      if (!token) {
        throw new Error('Authentication succeeded but no access token was returned.');
      }

      const claims = parseJwt(token);
      const determinedRole = resolveRole(claims, userData);
      const tokenPermissions = Array.isArray(claims?.permissions) ? claims.permissions : [];

      localStorage.setItem('omnirag_access_token', token);
      if (refreshToken) {
        localStorage.setItem('omnirag_refresh_token', refreshToken);
      }
      if (userData) {
        localStorage.setItem('omnirag_user', JSON.stringify(userData));
      }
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
    const refreshToken = localStorage.getItem('omnirag_refresh_token');
    if (refreshToken) {
      try {
        await authApi.logout(refreshToken);
      } catch (err) {
        console.warn('Backend logout encountered error (proceeding with local cleanup):', err);
      }
    }

    localStorage.removeItem('omnirag_access_token');
    localStorage.removeItem('omnirag_refresh_token');
    localStorage.removeItem('omnirag_user');
    localStorage.removeItem('omnirag_role');

    setAccessToken(null);
    setUser(null);
    setRole('user');
    setPermissions([]);
    setAuthError(null);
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
