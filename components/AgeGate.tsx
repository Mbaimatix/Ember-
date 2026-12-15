"use client";

import { useEffect, useState } from "react";

const KEY = "ember-age-v1";
const TTL_MS = 24 * 60 * 60 * 1000;

type Answer = "adult" | "minor";
type State = "ask" | Answer;

function readStored(): Answer | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { answer?: Answer; at?: number };
    if (!v.at || Date.now() - v.at > TTL_MS) {
      window.localStorage.removeItem(KEY);
      return null;
    }
    return v.answer === "adult" || v.answer === "minor" ? v.answer : null;
  } catch {
    return null;
  }
}

function store(answer: Answer) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ answer, at: Date.now() }));
  } catch {
    // private mode or storage disabled: the gate simply asks again next visit
  }
}

/** 18+ gate. The shop is not rendered at all until the visitor confirms they are 18 or older. */
export default function AgeGate({ children }: { children: React.ReactNode }) {
  // The gate is server-rendered so it paints immediately. A tiny inline script in <head>
  // (see layout.tsx) hides it before first paint for visitors who already answered.
  const [state, setState] = useState<State>("ask");

  useEffect(() => {
    setState(readStored() ?? "ask");
  }, []);

  if (state === "adult") return <>{children}</>;

  return (
    <main className="fixed inset-0 z-50 flex items-center justify-center px-5" style={{ top: "var(--banner-h)" }}>
      {state === "ask" && (
        <section
          data-age-ask=""
          role="dialog"
          aria-modal="true"
          aria-labelledby="age-title"
          aria-describedby="age-desc"
          className="glass glass-solid w-full max-w-md p-7 text-center"
        >
          <p className="wordmark text-4xl" aria-hidden="true">
            EMBER
          </p>
          <h1 id="age-title" className="heading mt-5 text-xl font-semibold">
            Age check
          </h1>
          <p id="age-desc" className="mt-3 text-base leading-relaxed text-ash-100">
            This preview contains tobacco products. You must be 18 or older.
          </p>
          <div className="mt-7 grid gap-3">
            <button
              type="button"
              className="btn-lava w-full text-base"
              autoFocus
              onClick={() => {
                store("adult");
                setState("adult");
              }}
            >
              I am 18 or older
            </button>
            <button
              type="button"
              className="btn-ghost w-full text-base"
              onClick={() => {
                store("minor");
                setState("minor");
              }}
            >
              I am under 18
            </button>
          </div>
        </section>
      )}

      {state === "minor" && (
        <section className="glass glass-solid w-full max-w-md p-7 text-center" aria-labelledby="exit-title">
          <h1 id="exit-title" className="heading text-xl font-semibold">
            Thanks for being honest
          </h1>
          <p className="mt-3 text-base leading-relaxed text-ash-100">
            This page is only for adults, so there is nothing here for you. Take care of yourself.
          </p>
        </section>
      )}
    </main>
  );
}
