import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from './api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('erp_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('erp_token'));
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('erp_token')));

  const refreshProfile = useCallback(async () => {
    const currentToken = localStorage.getItem('erp_token');
    if (!currentToken) {
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
      setSettings(data.settings);
      localStorage.setItem('erp_user', JSON.stringify(data.user));
    } catch {
      localStorage.removeItem('erp_token');
      localStorage.removeItem('erp_user');
      setToken(null);
      setUser(null);
      setSettings(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem('erp_token', data.token);
    localStorage.setItem('erp_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    setSettings(data.settings);
    return data.user;
  };

  const logout = async () => {
    try {
      if (token) await api.post('/auth/logout');
    } catch {
      // Ignore network errors on logout
    }
    localStorage.removeItem('erp_token');
    localStorage.removeItem('erp_user');
    setToken(null);
    setUser(null);
    setSettings(null);
  };

  const hasRole = (...roles) => Boolean(user && roles.includes(user.role));

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        settings,
        setSettings,
        loading,
        isAuthenticated: Boolean(user && token),
        login,
        logout,
        refreshProfile,
        hasRole,
        currency: settings?.currency_symbol || '₹',
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
