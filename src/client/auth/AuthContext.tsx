import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, tryRefreshToken } from '../api.ts';
import type { UserProfile } from '../types.ts';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  setUser: (user: UserProfile | null) => void;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      const refreshed = await tryRefreshToken();
      if (active && refreshed) {
        setUser(refreshed.user);
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const logout = async () => {
    try {
      await api.logout();
    } finally {
      setUser(null);
    }
  };

  const refreshProfile = async () => {
    const res = await api.me();
    setUser(res.user);
  };

  return (
    <AuthContext.Provider value={{ user, loading, setUser, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/**
 * Mirrors server-side permissions matrix for UI visibility only.
 * Server endpoints enforce all rules independently.
 */
export function usePermissions() {
  const { user } = useAuth();
  if (!user) {
    return {
      isStudent: false,
      isInternal: false,
      isTeacher: false,
      isEntityAdmin: false,
      canCreateRequest: false,
      canUseMessaging: false,
      canViewTransfers: false,
      canViewVerifications: false,
      canManageSubcontractors: false,
      canManageTeachers: false,
      canEditRoutingConfig: false,
      canImportRegistry: false,
      canValidateRequests: false,
    };
  }

  return {
    isStudent: user.kind === 'STUDENT',
    isInternal: user.kind !== 'STUDENT',
    isTeacher: user.kind === 'TEACHER',
    isEntityAdmin: user.kind === 'ENTITY_ADMIN',
    canCreateRequest: user.kind === 'STUDENT',
    canUseMessaging: user.kind !== 'STUDENT',
    canViewTransfers: user.kind !== 'STUDENT',
    canViewVerifications:
      user.kind === 'TEACHER' ||
      (user.entityKind === 'DEPARTMENT' && user.kind !== 'STUDENT'),
    canManageSubcontractors: user.kind === 'ENTITY_ADMIN',
    canManageTeachers:
      user.kind === 'ENTITY_ADMIN' && user.entityKind === 'DEPARTMENT',
    canEditRoutingConfig:
      user.kind === 'ENTITY_ADMIN' && user.entityKind === 'ADMINISTRATION',
    canImportRegistry:
      user.kind === 'ENTITY_ADMIN' && user.entityKind === 'IT_UNIT',
    canValidateRequests:
      user.entityKind === 'ADMINISTRATION' &&
      (user.kind === 'ENTITY_ADMIN' || user.kind === 'SUBCONTRACTOR'),
  };
}
