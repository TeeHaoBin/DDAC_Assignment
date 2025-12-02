// pages/index.js
import { useEffect, useState } from "react";

export default function HomePage() {
  const [session, setSession] = useState({ authenticated: false });

  async function loadSession() {
    try {
      const res = await fetch("http://localhost:3000/session", {
        credentials: "include", // important to include cookies
      });
      const data = await res.json();
      setSession(data);
    } catch (err) {
      console.error(err);
    }
  }

  useEffect(() => {
    loadSession();
  }, []);

  return (
    <main style={{ padding: 20 }}>
      <h1>My App</h1>

      {session.authenticated ? (
        <div>
          <h2>Welcome {session.user.email || session.user.sub}</h2>
          <pre>{JSON.stringify(session.user, null, 2)}</pre>
          <button onClick={() => (window.location.href = "http://localhost:3000/logout")}>
            Logout
          </button>
        </div>
      ) : (
        <div>
          <p>You are not logged in</p>
          <button onClick={() => (window.location.href = "http://localhost:3000/login")}>
            Login
          </button>
        </div>
      )}
    </main>
  );
}
