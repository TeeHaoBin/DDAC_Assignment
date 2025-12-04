/**
 * Auth interceptor utility for making authenticated requests
 * This file provides a centralized way to handle authenticated requests
 * with automatic token management and session expiration handling
 */

import { AuthContextType } from '@/contexts/AuthContext';

/**
 * Creates a fetch wrapper that handles authentication and session expiration
 * @param authContext The auth context containing tokens and logout function
 * @returns A fetch wrapper function with authentication handling
 */
export const createAuthInterceptor = (authContext: AuthContextType) => {
  return async (url: string, options: RequestInit = {}): Promise<Response> => {
    if (!authContext.fetchWithAuth) {
      throw new Error('fetchWithAuth not available in auth context');
    }
    
    return authContext.fetchWithAuth(url, options);
  };
};

/**
 * Standalone auth interceptor that reads tokens from localStorage
 * and handles session expiration by redirecting to login
 * Use this when you don't have access to the auth context
 */
export const fetchWithAuth = async (url: string, options: RequestInit = {}): Promise<Response> => {
  const token = localStorage.getItem('access_token');
  
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};
  
  // Check if Content-Type is already set or if it's FormData (don't override)
  const hasContentType = options.headers && 
    Object.keys(options.headers).some(key => key.toLowerCase() === 'content-type');
  const isFormData = options.body instanceof FormData;
  
  const contentTypeHeader = (!hasContentType && !isFormData) ? { 'Content-Type': 'application/json' } : {};
  
  const mergedOptions: RequestInit = {
    ...options,
    headers: {
      ...(options.headers as Record<string, string> || {}),
      ...authHeaders,
      ...contentTypeHeader,
    } as HeadersInit,
  };

  const response = await fetch(url, mergedOptions);
  
  // Handle session expiration
  if (response.status === 401 || response.status === 403) {
    localStorage.clear();
    window.location.href = '/auth/login';
  }
  
  return response;
};