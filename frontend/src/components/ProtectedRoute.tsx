"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../contexts/AuthContext";
import { Loader2 } from "lucide-react";

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
    const { idToken } = useAuth();
    const router = useRouter();
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        // Check if token exists in context (which loads from localStorage)
        // We need a small delay or check to ensure context has initialized
        const checkAuth = () => {
            const token = localStorage.getItem("id_token");
            if (!token) {
                router.push("/auth/login");
            } else {
                setLoading(false);
            }
        };

        checkAuth();
    }, [router, idToken]);

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
                <Loader2 className="animate-spin text-blue-600" size={40} />
            </div>
        );
    }

    return <>{children}</>;
}
