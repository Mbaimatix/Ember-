"use client";

import { useState } from "react";

export default function AdminLogin() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <main className="flex min-h-[calc(100dvh-var(--banner-h))] items-center justify-center px-5">
      <form
        className="glass glass-solid w-full max-w-sm p-7 text-center"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const res = await fetch("/api/admin/login", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ pin }),
            });
            if (res.ok) {
              window.location.reload();
              return;
            }
            const data = await res.json().catch(() => ({}));
            setError(data.error ?? "Wrong PIN");
            setPin("");
          } catch {
            setError("Could not reach the server");
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="wordmark text-3xl" aria-hidden="true">
          EMBER
        </p>
        <h1 className="heading mt-3 text-lg font-semibold">Seller admin</h1>
        <label htmlFor="pin" className="mt-6 block text-sm font-semibold text-ash-100">
          Enter your PIN
        </label>
        <input
          id="pin"
          className="field mt-2 text-center text-2xl tracking-[0.5em]"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          pattern="[0-9]*"
          maxLength={8}
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? "pin-err" : undefined}
        />
        {error && (
          <p id="pin-err" className="mt-2 text-sm text-lava-400" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn-lava mt-5 w-full" disabled={busy || pin.length < 4}>
          {busy ? "Checking…" : "Unlock"}
        </button>
      </form>
    </main>
  );
}
