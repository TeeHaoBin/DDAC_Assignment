'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { Sidebar, SidebarBody, SidebarLink, useSidebar } from './ui/sidebar';
import {
  IconSettings,
  IconUserBolt,
  IconPlus,
  IconTrash,
  IconMessageCircle,
  IconShield,
  IconHistory,
  IconX,
  IconLogout,
} from '@tabler/icons-react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import Image from 'next/image';
import { useAuth } from '@/contexts/AuthContext';
import { API_BASE } from '../config';

interface ChatSession {
  sessionId: string;
  lastMessage: string;
  timestamp: string;
  messageCount: number;
  hasSensitiveData: boolean;
}

interface MedicalSidebarProps {
  onSessionSelect: (sessionId: string) => void;
  activeSessionId?: string;
  onSessionDeleted?: () => void;
  isOpen?: boolean;
  onToggle?: () => void;
  lastUpdated?: number;
}

function SidebarContent({
  onSessionSelect,
  activeSessionId,
  onSessionDeleted,
  onClose,
  lastUpdated,
}: Omit<MedicalSidebarProps, 'isOpen' | 'onToggle'> & { onClose?: () => void }) {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [loading, setLoading] = useState(true);
  const { open, animate } = useSidebar();
  const { fetchWithAuth, isLoading: authLoading, accessToken } = useAuth();

  const fetchSessions = useCallback(async () => {
    try {
      setLoading(true);
      if (!fetchWithAuth || !accessToken) {
        console.warn('Authentication not available or user not logged in');
        setSessions([]);
        setLoading(false);
        return;
      }

      const response = await fetchWithAuth(`${process.env.NEXT_PUBLIC_API_BASE_URL}/api/chat/sessions`);
      const data = await response.json();

      if (response.ok) {
        setSessions(data);
      } else {
        console.error('Failed to fetch sessions:', data.error || data.message || 'Unknown error');
        setSessions([]);
      }
    } catch (error) {
      console.error('Error fetching sessions:', error);
      setSessions([]);
    } finally {
      setLoading(false);
    }
  }, [fetchWithAuth, accessToken]);

  useEffect(() => {
    // Only fetch sessions when auth context is loaded and user is authenticated
    if (!authLoading && accessToken && fetchWithAuth) {
      fetchSessions();
    } else if (!authLoading && !accessToken) {
      // Auth is loaded but no token - user is not logged in
      setLoading(false);
      setSessions([]);
    }
  }, [authLoading, accessToken, fetchWithAuth, fetchSessions, lastUpdated]);

  // Helper to generate a session ID safely in any environment
  const generateSafeId = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    // Fallback for non-secure contexts (HTTP) where randomUUID is not available
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  };

  const handleNewChat = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const newSessionId = `session_${generateSafeId()}`;
    onSessionSelect(newSessionId);
  };

  const deleteSession = async (sessionId: string, event: React.MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();

    if (
      !confirm(
        'Are you sure you want to delete this chat session? This action cannot be undone.'
      )
    ) {
      return;
    }

    try {
      if (!fetchWithAuth) {
        console.error('fetchWithAuth not available');
        return;
      }

      const response = await fetchWithAuth(
        `${API_BASE}/chat/sessions/${sessionId}`,
        {
          method: 'DELETE'
        }
      );

      const data = await response.json();
      if (response.ok) {
        await fetchSessions();
        if (activeSessionId === sessionId && onSessionDeleted) {
          onSessionDeleted();
        }
      } else {
        console.error('Failed to delete session:', data.error);
        alert('Failed to delete session. Please try again.');
      }
    } catch (error) {
      console.error('Error deleting session:', error);
      alert('Error deleting session. Please try again.');
    }
  };

  const formatTimestamp = (timestamp: string) => {
    if (!timestamp) return '';

    try {
      const date = new Date(timestamp);
      // Check for invalid date
      if (isNaN(date.getTime())) return '';

      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const dateDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());

      const diffTime = today.getTime() - dateDay.getTime();
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays === 0) {
        return date.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
      } else if (diffDays === 1) {
        return 'Yesterday';
      } else if (diffDays < 7 && diffDays > 0) {
        return `${diffDays} days ago`;
      } else {
        return date.toLocaleDateString();
      }
    } catch (e) {
      console.error('Error formatting timestamp:', e);
      return '';
    }
  };

  const links = [
    {
      label: 'New Chat',
      href: '#',
      icon: (
        <IconPlus className="h-6 w-6 shrink-0 text-neutral-700 dark:text-neutral-200" />
      ),
      onClick: handleNewChat,
    },
    {
      label: 'Profile',
      href: '/profile',
      icon: (
        <IconUserBolt className="h-6 w-6 shrink-0 text-neutral-700 dark:text-neutral-200" />
      ),
    },
    {
      label: 'Settings',
      href: '/settings',
      icon: (
        <IconSettings className="h-6 w-6 shrink-0 text-neutral-700 dark:text-neutral-200" />
      ),
    },
  ];

  return (
    <div
      className={cn(
        'flex flex-col flex-1 overflow-x-hidden',
        (animate ? open : true) ? 'overflow-y-auto pr-2' : 'overflow-y-hidden'
      )}
    >
      <div className="flex items-center justify-between">
        <Logo onLogoClick={handleNewChat} />
        {/* Close button for mobile/iPad */}
        {onClose && (
          <button
            onClick={onClose}
            className="lg:hidden p-2 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors"
            aria-label="Close sidebar"
          >
            <IconX className="w-5 h-5" />
          </button>
        )}
      </div>
      <div className="mt-8 flex flex-col gap-2">
        {links.map((link, idx) => (
          <div key={idx} onClick={link.onClick || (() => { })}>
            <SidebarLink link={link} />
          </div>
        ))}
      </div>

      {/* Chat Sessions */}
      <div className="mt-6">
        <div className="flex items-center justify-start gap-2 py-2">
          <IconHistory className="h-6 w-6 shrink-0 text-neutral-700 dark:text-neutral-200" />
          <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider whitespace-pre inline-block !p-0 !m-0">
            Chat History
          </span>
        </div>
        <div className="mt-2 space-y-1">
          {loading ? (
            <div className="text-xs text-neutral-500 px-2">Loading...</div>
          ) : sessions.length === 0 ? null : (
            sessions.map((session) => (
              <div
                key={session.sessionId}
                onClick={() => onSessionSelect(session.sessionId)}
                className={cn(
                  'group flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors hover:bg-neutral-200 dark:hover:bg-neutral-700',
                  activeSessionId === session.sessionId &&
                  'bg-neutral-200 dark:bg-neutral-700'
                )}
              >
                <div className="flex items-center space-x-2 min-w-0 flex-1">
                  <IconMessageCircle className="h-5 w-5 shrink-0 text-neutral-600 dark:text-neutral-300" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-neutral-700 dark:text-neutral-200 truncate">
                      Session {session.sessionId.slice(-6)}
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                      {session.lastMessage.substring(0, 30)}...
                    </div>
                    <div className="flex items-center space-x-1 mt-1">
                      <span className="text-xs text-neutral-400">
                        {formatTimestamp(session.timestamp)}
                      </span>
                      {session.hasSensitiveData && (
                        <IconShield className="h-4 w-4 text-amber-500" />
                      )}
                    </div>
                  </div>
                </div>
                <button
                  onClick={(e) => deleteSession(session.sessionId, e)}
                  className="opacity-0 group-hover:opacity-100 p-1 hover:bg-red-100 dark:hover:bg-red-900 rounded transition-all"
                >
                  <IconTrash className="h-4 w-4 text-red-500" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function MedicalSidebar({
  onSessionSelect,
  activeSessionId,
  onSessionDeleted,
  isOpen = false,
  onToggle,
  lastUpdated,
}: MedicalSidebarProps) {
  return (
    <>
      {/* Invisible overlay for click-outside detection on mobile/iPad */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          onClick={onToggle}
          aria-hidden="true"
        />
      )}

      <div className={cn(
        'flex flex-col h-full w-full medical-sidebar',
        'fixed inset-y-0 left-0 z-50 w-[300px] transform transition-transform duration-300 ease-in-out lg:translate-x-0 lg:static lg:inset-0 lg:z-auto',
        isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
      )}>
        <Sidebar open={true} animate={false}>
          <SidebarBody className="justify-between gap-10">
            <SidebarContent
              onSessionSelect={onSessionSelect}
              activeSessionId={activeSessionId}
              onSessionDeleted={onSessionDeleted}
              onClose={onToggle}
              lastUpdated={lastUpdated}
            />
            <div>
              <SidebarLink
                link={{
                  label: 'Logout',
                  href: '#',
                  icon: (
                    <IconLogout className="h-7 w-7 shrink-0 text-red-500" />
                  ),
                  onClick: (e?: React.MouseEvent) => {
                    if (e) e.preventDefault();
                    localStorage.removeItem("id_token");
                    localStorage.removeItem("access_token");
                    localStorage.removeItem("refresh_token");
                    window.location.href = "/auth/login";
                  }
                }}
              />
            </div>
          </SidebarBody>
        </Sidebar>
      </div>
    </>
  );
}

export const Logo = ({ onLogoClick }: { onLogoClick?: () => void }) => {
  return (
    <button
      onClick={onLogoClick}
      className="relative z-20 flex items-center space-x-2 py-1 text-sm font-normal text-black hover:opacity-80 transition-opacity cursor-pointer"
    >
      <Image
        src="/MedPal.png"
        className="h-8 w-8 shrink-0"
        width={32}
        height={32}
        alt="MedPal Logo"
      />
      <motion.span
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="font-medium whitespace-pre text-black dark:text-white"
      >
        MedPal
      </motion.span>
    </button>
  );
};

export const LogoIcon = () => {
  return (
    <a
      href="#"
      className="relative z-20 flex items-center space-x-2 py-1 text-sm font-normal text-black"
    >
      <div className="h-5 w-6 shrink-0 rounded-tl-lg rounded-tr-sm rounded-br-lg rounded-bl-sm bg-blue-600 dark:bg-blue-500" />
    </a>
  );
};
