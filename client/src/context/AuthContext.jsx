import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../api/http.js';
import { refreshSocketAuth } from '../api/socket.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest('/api/auth/me');
      setUser(data.user);
    } catch {
      setStoredToken('');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  const login = async (nickname, password) => {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { nickname, password },
    });
    setStoredToken(data.token);
    setUser(data.user);
    refreshSocketAuth();
    return data.user;
  };

  const register = async (nickname, password, avatarId = 'warrior-kael') => {
    const data = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: { nickname, password, avatarId },
    });
    setStoredToken(data.token);
    setUser(data.user);
    refreshSocketAuth();
    return data.user;
  };

  const loginWithToken = (token, nextUser) => {
    setStoredToken(token);
    setUser(nextUser);
    refreshSocketAuth();
  };

  const logout = () => {
    setStoredToken('');
    setUser(null);
    refreshSocketAuth();
  };

  const updateProfile = async (patch) => {
    const data = await apiRequest('/api/auth/profile', {
      method: 'PUT',
      body: patch,
    });
    setUser(data.user);
    refreshSocketAuth();
    return data.user;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        loginWithToken,
        logout,
        updateProfile,
        refreshUser: loadMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
