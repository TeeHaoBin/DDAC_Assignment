"use client";

import { createContext, useContext, useEffect, useState } from "react";

interface AuthContextType {
  idToken: string | null;
  accessToken: string | null;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType>({
  idToken: null,
  accessToken: null,
  logout: () => {},
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [idToken, setIdToken] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  useEffect(() => {
    setIdToken(localStorage.getItem("id_token"));
    setAccessToken(localStorage.getItem("access_token"));
  }, []);

  const logout = () => {
    localStorage.clear();
    window.location.href = "/auth/login";
  };

  return (
    <AuthContext.Provider value={{ idToken, accessToken, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
