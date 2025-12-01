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

  const handleSidebarToggle = () => setSidebarOpen(!sidebarOpen);

  const handleSessionSelect = (sessionId: string) => {
    setActiveSessionId(sessionId || undefined);
    setSidebarOpen(false);
  };

  const handleSessionDeleted = () => setActiveSessionId(undefined);

  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-white dark:bg-slate-900">
        <div className="p-4 flex justify-end border-b border-slate-200 dark:border-slate-800">
          <button
            onClick={logout}
            className="bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            Logout
          </button>
        </div>

        <MedicalSidebar
          onSessionSelect={handleSessionSelect}
          activeSessionId={activeSessionId}
          onSessionDeleted={handleSessionDeleted}
          isOpen={sidebarOpen}
          onToggle={handleSidebarToggle}
        />

        <main className="h-[calc(100vh-65px)] flex flex-col main-content">
          <ChatInterface
            activeSessionId={activeSessionId}
            onSidebarToggle={handleSidebarToggle}
          />
        </main>
      </div>
    </ProtectedRoute>
  );
}
