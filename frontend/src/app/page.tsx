'use client';

import { useEffect, useState } from 'react';
import Header from '@/components/Header';
import { MedicalSidebar } from '@/components/MedicalSidebar';
import ChatInterface from '@/components/ChatInterface';

export default function Home() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string>();
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    fetch('http://localhost:3001/session', { credentials: 'include' })
      .then(res => res.json())
      .then(data => {
        if (data.authenticated) setUser(data.user);
      })
      .catch(() => setUser(null));
  }, []);

  const handleSidebarToggle = () => setSidebarOpen(!sidebarOpen);

  const handleSessionSelect = (sessionId: string) => {
    setActiveSessionId(sessionId || undefined);
    setSidebarOpen(false);
  };

  const handleSessionDeleted = () => setActiveSessionId(undefined);

  const handleLogout = async () => {
    await fetch('http://localhost:3001/logout', { credentials: 'include' });
    setUser(null);
    window.location.href = 'http://localhost:3000';
  };

  const handleLogin = () => {
    window.location.href = 'http://localhost:3001/login';
  };

  return (
    <div className="min-h-screen bg-white">
      <div className="p-4 flex justify-end">
        {user ? (
          <>
            <span className="mr-2 text-gray-700">👋 {user.email}</span>
            <button
              onClick={handleLogout}
              className="bg-red-500 text-white px-4 py-1 rounded"
            >
              Logout
            </button>
          </>
        ) : (
          <button
            onClick={handleLogin}
            className="bg-blue-500 text-white px-4 py-1 rounded"
          >
            Login with Cognito
          </button>
        )}
      </div>

      <MedicalSidebar
        onSessionSelect={handleSessionSelect}
        activeSessionId={activeSessionId}
        onSessionDeleted={handleSessionDeleted}
        isOpen={sidebarOpen}
        onToggle={handleSidebarToggle}
      />

      <main className="h-screen flex flex-col main-content">
        <ChatInterface
          activeSessionId={activeSessionId}
          onSidebarToggle={handleSidebarToggle}
        />
      </main>
    </div>
  );
}
