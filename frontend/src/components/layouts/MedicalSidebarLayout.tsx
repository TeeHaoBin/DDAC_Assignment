"use client";

import { useState } from "react";
import { MedicalSidebar } from "@/components/MedicalSidebar";

export default function MedicalSidebarLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string>("");

  return (
    <div className="flex h-screen w-full overflow-hidden bg-white dark:bg-black">
      {/* Sidebar */}
      <MedicalSidebar
        isOpen={isOpen}
        onToggle={() => setIsOpen(!isOpen)}
        onSessionSelect={(id) => setActiveSessionId(id)}
        activeSessionId={activeSessionId}
      />

      {/* Main content */}
      <main className="flex-1 overflow-y-auto p-6 lg:ml-[300px]">
        {children}
      </main>
    </div>
  );
}
