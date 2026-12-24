"use client";

import { useState } from "react";
import { Lock, Store } from "lucide-react";
import { Alert, Button, FormField, Input } from "@/components/ui";

/** Only same-site paths, so a crafted link cannot redirect elsewhere after login. */
function getNextPath() {
  const next = new URLSearchParams(window.location.search).get("next") || "/";
  try {
    const url = new URL(next, window.location.origin);
    if (url.origin === window.location.origin) return url.pathname + url.search;
  } catch {}
  return "/";
}

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (data.success) {
        window.location.assign(getNextPath());
        return;
      }
      setError(data.error || "Could not log in.");
    } catch {
      setError("Could not reach the server. Please try again.");
    }
    setLoading(false);
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand text-mango">
            <Store className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <p className="text-md font-semibold leading-5">Seller Hub</p>
            <p className="text-sm text-ink-2">All accounts</p>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 rounded-lg border border-line bg-surface p-6">
          <h1 className="text-lg font-semibold tracking-tight">Log in to continue</h1>
          <FormField label="Password">
            {(ids) => (
              <Input
                {...ids}
                type="password"
                autoComplete="current-password"
                autoFocus
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
          </FormField>
          {error && <Alert tone="negative">{error}</Alert>}
          <Button type="submit" variant="primary" icon={Lock} loading={loading} className="w-full">
            {loading ? "Logging in..." : "Log in"}
          </Button>
        </form>
      </div>
    </main>
  );
}
