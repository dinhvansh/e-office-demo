'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

export type AuthUser = {
  id: number;
  email: string;
  role?: string | null;
  full_name?: string | null;
  phone?: string | null;
  avatar_url?: string | null;
  signature_image_url?: string | null;
  signature_type?: 'drawn' | 'uploaded' | 'typed' | null;
  signature_updated_at?: string | null;
};

type UserPermission = {
  id?: number;
  resource: string;
  action: string;
  description?: string | null;
};

type TenantProfile = {
  id: number;
  name: string | null;
  domain?: string | null;
  plan: string | null;
  status: string | null;
  created_at?: string | null;
};

type Tokens = {
  accessToken: string;
  refreshToken?: string;
};

type AuthContextValue = {
  user?: AuthUser;
  tenant?: TenantProfile;
  tokens?: Tokens;
  permissions: string[];
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  hasPermission: (permission: string | string[]) => boolean;
  fetchJson: <T>(path: string, init?: RequestInit) => Promise<T>;
  fetchMedia: (path: string, init?: RequestInit) => Promise<Blob>;
  syncUser: (profile: Partial<AuthUser>) => void;
};

import { getApiBaseUrl } from '@/lib/env';
import { readAccessToken, writeAccessToken } from '@/lib/auth-token';

const STORAGE_KEY = 'esign.auth';
const AuthContext = createContext<AuthContextValue | undefined>(undefined);

type StoredSession = {
  user?: AuthUser;
  tenant?: TenantProfile;
  tokens?: Tokens;
  permissions?: string[];
};

type ApiEnvelope<T> = {
  success?: boolean;
  data?: T;
  error?: string | { message?: string };
};

const getLocalizedLoginError = (code?: string): string => {
  if (code === 'ACCOUNT_NOT_ACTIVE') return 'Tài khoản của bạn đang chờ được kích hoạt. Vui lòng liên hệ quản trị viên hoặc thử lại sau khi tài khoản được phê duyệt.';
  if (code === 'TENANT_NOT_ACTIVE') return 'Workspace hiện chưa hoạt động. Vui lòng liên hệ quản trị viên của workspace.';
  if (code === 'INVALID_CREDENTIALS') return 'Email hoặc mật khẩu không đúng.';
  return 'Không thể đăng nhập lúc này. Vui lòng thử lại sau.';
};

const readStoredSession = (): StoredSession | undefined => {
  if (typeof window === 'undefined') {
    return undefined;
  }
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return undefined;
  }
  try {
    const stored = JSON.parse(raw) as StoredSession;
    const accessToken = stored.tokens?.accessToken || readAccessToken();
    return accessToken ? { ...stored, tokens: { accessToken } } : { ...stored, tokens: undefined };
  } catch {
    return undefined;
  }
};

const writeStoredSession = (session?: StoredSession) => {
  if (typeof window === 'undefined') {
    return;
  }
  if (!session) {
    window.localStorage.removeItem(STORAGE_KEY);
    writeAccessToken();
    return;
  }
  const safeSession: StoredSession = {
    user: session.user,
    tenant: session.tenant,
    tokens: undefined,
    permissions: session.permissions ?? [],
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(safeSession));
  writeAccessToken(session.tokens?.accessToken);
};

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  // A request may only retry within the session that started it.
  const session = useRef<{ accessToken: string; userId: number; tenantId: number; pending?: Promise<string | undefined> } | null>(null);
  const [tokens, setTokens] = useState<Tokens | undefined>();
  const [user, setUser] = useState<AuthUser | undefined>();
  const [tenant, setTenant] = useState<TenantProfile | undefined>();
  const [permissions, setPermissions] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const stored = readStoredSession();
    const restore = async () => {
      if (stored?.user && stored.tenant && stored.tokens?.accessToken) {
        session.current = { accessToken: stored.tokens.accessToken, userId: stored.user.id, tenantId: stored.tenant.id };
        setTokens(stored.tokens);
        setUser(stored.user);
        setTenant(stored.tenant);
        setPermissions(stored.permissions ?? []);
        setIsLoading(false);
        return;
      }
      // A new tab has no sessionStorage token. Rehydrate from the HttpOnly
      // refresh cookie instead of putting the bearer token back in localStorage.
      if (stored?.user && stored.tenant) {
        try {
          const response = await fetch(`${getApiBaseUrl()}/auth/refresh`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
          const payload = response.ok ? await response.json() : null;
          const accessToken = payload?.data?.tokens?.accessToken;
          if (payload?.success && typeof accessToken === 'string' && payload.data.user?.id === stored.user.id && payload.data.tenant?.id === stored.tenant.id) {
            session.current = { accessToken, userId: payload.data.user.id, tenantId: payload.data.tenant.id };
            setTokens(payload.data.tokens);
            setUser(payload.data.user);
            setTenant(payload.data.tenant);
            setPermissions(stored.permissions ?? []);
            writeStoredSession({ ...stored, tokens: payload.data.tokens, user: payload.data.user, tenant: payload.data.tenant });
          }
        } catch {
          // The protected route will redirect when no session was restored.
        }
      }
      setIsLoading(false);
    };
    void restore();
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || event.newValue !== null) return;
      session.current = null;
      writeAccessToken();
      setTokens(undefined);
      setUser(undefined);
      setTenant(undefined);
      setPermissions([]);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (isLoading) {
      return;
    }
    writeStoredSession({ tokens, user, tenant, permissions });
  }, [isLoading, tokens, user, tenant, permissions]);

  const fetchPermissions = useCallback(async (accessToken?: string) => {
    if (accessToken !== session.current?.accessToken) return;
    if (!accessToken) {
      setPermissions([]);
      return;
    }

    try {
      const apiBaseUrl = getApiBaseUrl();
      const res = await fetch(`${apiBaseUrl}/roles/my-permissions`, {
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
      });

      if (session.current?.accessToken !== accessToken) return;
      if (!res.ok) {
        setPermissions([]);
        return;
      }

      const payload = await res.json();
      if (session.current?.accessToken !== accessToken) return;
      const items = (payload?.data ?? []) as UserPermission[];
      setPermissions(items.map((item) => `${item.resource}:${item.action}`));
    } catch {
      if (session.current?.accessToken === accessToken) setPermissions([]);
    }
  }, []);

  useEffect(() => {
    if (!tokens?.accessToken) {
      return;
    }

    if (permissions.length > 0) {
      return;
    }

    void Promise.resolve().then(() => fetchPermissions(tokens.accessToken));
  }, [fetchPermissions, permissions.length, tokens?.accessToken]);

  const performLogin = useCallback(async (email: string, password: string) => {
    const apiBaseUrl = getApiBaseUrl();
    const res = await fetch(`${apiBaseUrl}/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    
    const payload = await res.json();
    
    if (!res.ok) {
      const errorCode = typeof payload.error === 'object' ? payload.error?.code : undefined;
      if (res.status === 401 || res.status === 403) {
        throw new Error(getLocalizedLoginError(errorCode));
      }
      // Handle different error cases
      if (res.status === 401) {
        const errorCode = payload.error?.code;
        if (errorCode === 'INVALID_CREDENTIALS') {
          throw new Error('Email hoặc mật khẩu không đúng');
        }
        throw new Error('Đăng nhập thất bại. Vui lòng kiểm tra lại thông tin');
      }
      if (res.status === 400) {
        throw new Error('Thông tin đăng nhập không hợp lệ');
      }
      throw new Error(payload.error?.message ?? 'Đăng nhập thất bại');
    }
    
    if (!payload.success) {
      throw new Error(payload.error?.message ?? 'Đăng nhập thất bại');
    }
    
    session.current = { accessToken: payload.data.tokens.accessToken, userId: payload.data.user.id, tenantId: payload.data.tenant.id };
    writeStoredSession({
      tokens: payload.data.tokens,
      user: payload.data.user,
      tenant: payload.data.tenant,
      permissions: [],
    });
    setTokens(payload.data.tokens);
    setUser(payload.data.user);
    setTenant(payload.data.tenant);
    await fetchPermissions(payload.data.tokens?.accessToken);
  }, [fetchPermissions]);

  const logout = useCallback(() => {
    const apiBaseUrl = getApiBaseUrl();
    fetch(`${apiBaseUrl}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => undefined);
    session.current = null;
    setTokens(undefined);
    setUser(undefined);
    setTenant(undefined);
    setPermissions([]);
    writeStoredSession(undefined);
  }, []);

  const refreshTokens = useCallback(async (active: NonNullable<typeof session.current>) => {
    if (active.pending) return active.pending;
    const refresh = async () => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
          method: 'POST', credentials: 'include',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}),
        });
        const payload = res.ok ? await res.json() : null;
        if (session.current !== active) return;
        const data = payload?.data;
        const fresh = data?.tokens?.accessToken;
        if (!payload?.success || typeof fresh !== 'string' || !fresh ||
            data.user?.id !== active.userId || data.tenant?.id !== active.tenantId) {
          logout();
          return;
        }
        active.accessToken = fresh;
        setTokens(data.tokens);
        setUser(data.user);
        setTenant(data.tenant);
        await fetchPermissions(fresh);
        return session.current === active ? fresh : undefined;
      } catch {
        if (session.current === active) logout();
        return;
      }
    };
    active.pending = refresh().finally(() => { active.pending = undefined; });
    return active.pending;
  }, [fetchPermissions, logout]);

  const hasPermission = useCallback(
    (permission: string | string[]) => {
      const required = Array.isArray(permission) ? permission : [permission];
      if (user?.role === 'super_admin') {
        return true;
      }
      return required.every((item) => permissions.includes(item));
    },
    [permissions, user?.role],
  );

  const fetchJson = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const active = session.current;
      const attempt = async (accessToken: string | undefined, retry = false): Promise<T> => {
        const apiBaseUrl = getApiBaseUrl();
        const res = await fetch(`${apiBaseUrl}${path}`, {
          ...init,
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(init?.headers ?? {}),
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
        });
        if (res.status === 401 && !retry) {
          if (active && session.current === active) {
            const fresh = active.accessToken === accessToken ? await refreshTokens(active) : active.accessToken;
            if (fresh && session.current === active) return attempt(fresh, true);
          }
          throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
        }
        // Handle non-JSON responses
        let json: ApiEnvelope<T> | T;
        try {
          json = await res.json();
        } catch {
          throw new Error(`Request failed with status ${res.status}`);
        }

        const envelope = json as ApiEnvelope<T>;

        if (!res.ok || envelope.success === false) {
          const errorMessage = typeof envelope.error === 'string'
            ? envelope.error
            : envelope.error?.message ?? `Request failed with status ${res.status}`;
          throw Object.assign(new Error(errorMessage), { status: res.status });
        }

        if (envelope.data !== undefined) {
          return envelope.data as T;
        }

        // Otherwise return the whole response
        return json as T;
      };
      return attempt(active?.accessToken);
    },
    [refreshTokens],
  );

  const fetchMedia = useCallback(async (path: string, init?: RequestInit): Promise<Blob> => {
    const apiBaseUrl = getApiBaseUrl();
    const url = /^https?:\/\//i.test(path) ? path : `${apiBaseUrl}${path}`;
    const apiOrigin = new URL(apiBaseUrl, window.location.origin).origin;
    const targetOrigin = new URL(url, window.location.origin).origin;
    const isTrustedApiOrigin = targetOrigin === apiOrigin;
    const res = await fetch(url, {
      ...init,
      credentials: isTrustedApiOrigin ? 'include' : 'omit',
      headers: { ...(init?.headers ?? {}), ...(isTrustedApiOrigin && tokens?.accessToken ? { Authorization: `Bearer ${tokens.accessToken}` } : {}) },
    });
    if (!res.ok) throw new Error(`Request failed with status ${res.status}`);
    return res.blob();
  }, [tokens]);

  const syncUser = useCallback((profile: Partial<AuthUser>) => {
    setUser((current) => current ? { ...current, ...profile } : current);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      tenant,
      tokens,
      permissions,
      isLoading,
      login: performLogin,
      logout,
      hasPermission,
      fetchJson,
      fetchMedia,
      syncUser,
    }),
    [fetchJson, fetchMedia, hasPermission, isLoading, logout, performLogin, permissions, syncUser, tenant, tokens, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
};
