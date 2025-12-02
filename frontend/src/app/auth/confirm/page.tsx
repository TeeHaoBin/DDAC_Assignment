"use client";

import { useState } from "react";
import { API_BASE } from "@/config";

export default function ConfirmSignupPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();

    const res = await fetch(`${API_BASE}/auth/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code }),
    });

    const data = await res.json();

    if (!res.ok) {
      setMessage(data.error || "Confirmation failed");
      return;
    }

    setMessage("Account confirmed! You may now log in.");
  };

  return (
    <div className="p-10 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold mb-4">Confirm Your Account</h1>

      <form onSubmit={handleConfirm} className="flex flex-col gap-4">
        <input
          type="email"
          className="border p-3"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <input
          type="text"
          className="border p-3"
          placeholder="Verification Code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />

        <button className="bg-blue-600 text-white p-3 rounded">
          Confirm
        </button>
      </form>

      {message && <p className="mt-4 text-green-600">{message}</p>}
    </div>
  );
}
