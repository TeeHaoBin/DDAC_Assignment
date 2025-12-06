'use client';

import { useState } from 'react';
import { MedicalSidebar } from '@/components/MedicalSidebar';
import ChatInterface from '@/components/ChatInterface';
import ProtectedRoute from '@/components/ProtectedRoute';
import { useAuth } from '@/contexts/AuthContext';

export default function Home() {
  const { logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string>();
  const [sidebarRefreshTrigger, setSidebarRefreshTrigger] = useState(0);

  const handleSidebarToggle = () => setSidebarOpen(!sidebarOpen);

  const handleSessionSelect = (sessionId: string) => {
    setActiveSessionId(sessionId || undefined);
    setSidebarOpen(false);
  };

  const handleSessionDeleted = () => setActiveSessionId(undefined);

  const handleNewSession = (sessionId: string) => {
    setActiveSessionId(sessionId);
    setSidebarRefreshTrigger(prev => prev + 1);
  };

  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-white dark:bg-slate-900">


        <MedicalSidebar
          onSessionSelect={handleSessionSelect}
          activeSessionId={activeSessionId}
          onSessionDeleted={handleSessionDeleted}
          isOpen={sidebarOpen}
          onToggle={handleSidebarToggle}
          lastUpdated={sidebarRefreshTrigger}
        />

        <main className="h-[calc(100vh-65px)] flex flex-col main-content">
          <ChatInterface
            activeSessionId={activeSessionId}
            onSidebarToggle={handleSidebarToggle}
            onNewSession={handleNewSession}
            onMessageSent={() => setSidebarRefreshTrigger(prev => prev + 1)}
          />
        </main>
      </div>
    </ProtectedRoute>
  );
}
