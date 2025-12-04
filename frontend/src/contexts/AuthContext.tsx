
"use client";

import { createContext, useContext, useEffect, useState } from "react";

export interface AuthContextType {
  idToken: string | null;
  accessToken: string | null;
  logout: () => void;
  fetchWithAuth?: (url: string, options?: RequestInit) => Promise<Response>;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType>({
  idToken: null,
  accessToken: null,
  logout: () => { },
  isLoading: true,
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [idToken, setIdToken] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setIdToken(localStorage.getItem("id_token"));
    setAccessToken(localStorage.getItem("access_token"));
    setIsLoading(false);
  }, []);

  const logout = () => {
    localStorage.clear();
    window.location.href = "/auth/login";
  };

  // Global fetch wrapper that adds Authorization header and handles expired sessions
  const fetchWithAuth = async (url: string, options: RequestInit = {}): Promise<Response> => {
    const token = localStorage.getItem("access_token");
    const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};
    
    // Check if Content-Type is already set or if it's FormData (don't override)
    const hasContentType = options.headers && 
      Object.keys(options.headers).some(key => key.toLowerCase() === 'content-type');
    const isFormData = options.body instanceof FormData;
    
    const contentTypeHeader = (!hasContentType && !isFormData) ? { "Content-Type": "application/json" } : {};
    
    const mergedOptions: RequestInit = {
      ...options,
      headers: {
        ...(options.headers as Record<string, string> || {}),
        ...authHeaders,
        ...contentTypeHeader,
      } as HeadersInit,
    };
    const response = await fetch(url, mergedOptions);
    if (response.status === 401 || response.status === 403) {
      // Session expired or unauthorized – log out and redirect
      logout();
    }
    return response;
  };

  return (
    <AuthContext.Provider value={{ idToken, accessToken, logout, fetchWithAuth, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
