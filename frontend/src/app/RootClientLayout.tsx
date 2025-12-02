"use client";

import { usePathname } from "next/navigation";
import NavBar from "@/components/NavBar";
import { ThemeProvider } from "@/contexts/ThemeContext";

export default function RootClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const hideNav = (pathname ?? "").startsWith("/auth");

  return (
    <ThemeProvider>
      {!hideNav && <NavBar />}
      {children}
    </ThemeProvider>
  );
}
