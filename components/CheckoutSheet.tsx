"use client";

import { useEffect, useId, useRef, useState } from "react";
import { formatKes, LOCATIONS, OTHER_PLACE, PLACE_MAX, type Location, type Product } from "@/lib/catalog";

export type CartLine = { product: Product; qty: number };

export type CheckoutDetails = { location: Location; place: string; name: string; phone: string; note: string; remember: boolean };

type Props = {
  lines: CartLine[];
  location: Location | null;
  onLocationChange: (l: Location) => void;
  place: string;
  onPlaceChange: (p: string) => void;
  onClose: () => void;
  onSubmit: (d: CheckoutDetails) => void;
  submitting: boolean;
  error: string | null;
  /** Details remembered from the last order on this phone. */
  initialName?: string;
  initialPhone?: string;
};

const PHONE_RE = /^(0[17]\d{8}|\+?254[17]\d{8})$/;

export default function CheckoutSheet({
  lines,
  location,
  onLocationChange,
  place,
  onPlaceChange,
  onClose,
  onSubmit,
  submitting,
  error,
  initialName = "",
  initialPhone = "",
}: Props) {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [remember, setRemember] = useState(true);
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const ids = useId();

  const total = lines.reduce((s, l) => s + l.qty * l.product.price, 0);
  const phoneClean = phone.replace(/[\s\-()]/g, "");
  const phoneError = phoneClean && !PHONE_RE.test(phoneClean) ? "Use 07xxxxxxxx, 01xxxxxxxx or +2547xxxxxxxx" : null;
  const locationError = touched && !location ? "Choose where to deliver" : null;
  const placeMissing = location === OTHER_PLACE && place.trim().length < 3;
  const placeError = touched && placeMissing ? "Tell us exactly where you are" : null;

  // Focus the sheet, lock page scroll, close on Escape, keep Tab inside the sheet.
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    sheetRef.current?.focus();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && sheetRef.current) {
        const f = sheetRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), textarea, [href], [tabindex]:not([tabindex="-1"])',
        );
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = oldOverflow;
      prev?.focus?.();
    };
  }, [onClose]);

  return (
    <>
      <div className="sheet-overlay" onClick={onClose} aria-hidden="true" />
      <div
        ref={sheetRef}
        className="sheet glass glass-solid px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 outline-none"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        tabIndex={-1}
      >
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[#4a423e]" aria-hidden="true" />
        <div className="flex items-center justify-between">
          <h2 id={`${ids}-title`} className="heading text-xl font-semibold">
            Your order
          </h2>
          <button type="button" className="btn-ghost !min-h-10 text-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <form
          className="mt-4 space-y-5"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setTouched(true);
            if (!location || placeMissing || phoneError || submitting) return;
            onSubmit({ location, place: place.trim(), name: name.trim(), phone: phoneClean, note: note.trim(), remember });
          }}
        >
          <section aria-label="Order summary">
            <ul className="divide-y divide-[#2a2624] rounded-2xl border border-[#2a2624] bg-black/30">
              {lines.map((l) => (
                <li key={l.product.id} className="flex items-center justify-between gap-3 px-4 py-3 text-ash-100">
                  <span>
                    <span className="tabular-nums">{l.qty}</span> × {l.product.name}
                    <span className="block text-xs text-ash-300">{formatKes(l.product.price)} each</span>
                  </span>
                  <span className="tabular-nums">{formatKes(l.qty * l.product.price)}</span>
                </li>
              ))}
              <li className="flex items-center justify-between px-4 py-3 font-semibold">
                <span className="text-ash-100">Total</span>
                <span className="text-lg tabular-nums text-ember-300">{formatKes(total)}</span>
              </li>
            </ul>
            <p className="mt-2 text-sm text-ash-300">Pay on delivery (cash or M-Pesa).</p>
          </section>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-ash-100">Deliver to</legend>
            <div className="grid grid-cols-2 gap-2.5">
              {LOCATIONS.map((loc) => (
                <label key={loc} className={loc === OTHER_PLACE ? "col-span-2 block" : "block"}>
                  <input
                    type="radio"
                    name="sheet-location"
                    value={loc}
                    className="peer sr-only"
                    checked={location === loc}
                    onChange={() => onLocationChange(loc)}
                  />
                  <span className="chip">{loc}</span>
                </label>
              ))}
            </div>
            {locationError && (
              <p className="mt-2 text-sm text-lava-400" role="alert">
                {locationError}
              </p>
            )}
            {location === OTHER_PLACE && (
              <div className="mt-3">
                <label htmlFor={`${ids}-place`} className="mb-1.5 block text-sm font-semibold text-ash-100">
                  Where exactly are you?
                </label>
                <input
                  id={`${ids}-place`}
                  className="field"
                  value={place}
                  maxLength={PLACE_MAX}
                  autoComplete="off"
                  placeholder="e.g. Hostel B, room 12"
                  aria-invalid={!!placeError}
                  aria-describedby={placeError ? `${ids}-place-err` : undefined}
                  onChange={(e) => onPlaceChange(e.target.value)}
                />
                {placeError && (
                  <p id={`${ids}-place-err`} className="mt-2 text-sm text-lava-400" role="alert">
                    {placeError}
                  </p>
                )}
              </div>
            )}
          </fieldset>

          <div>
            <label htmlFor={`${ids}-name`} className="mb-1.5 block text-sm font-semibold text-ash-100">
              Your name (optional) so I can call you
            </label>
            <input
              id={`${ids}-name`}
              className="field"
              autoComplete="given-name"
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor={`${ids}-phone`} className="mb-1.5 block text-sm font-semibold text-ash-100">
              Phone number (optional)
            </label>
            <input
              id={`${ids}-phone`}
              className="field"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="07xx xxx xxx"
              maxLength={16}
              value={phone}
              aria-invalid={!!phoneError || undefined}
              aria-describedby={phoneError ? `${ids}-phone-err` : undefined}
              onChange={(e) => setPhone(e.target.value)}
            />
            {phoneError && (
              <p id={`${ids}-phone-err`} className="mt-1.5 text-sm text-lava-400">
                {phoneError}
              </p>
            )}
          </div>

          <div>
            <label htmlFor={`${ids}-note`} className="mb-1.5 block text-sm font-semibold text-ash-100">
              Note (optional)
            </label>
            <textarea
              id={`${ids}-note`}
              className="field resize-none"
              rows={2}
              maxLength={120}
              placeholder="I'm wearing a red hoodie"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-describedby={`${ids}-note-count`}
            />
            <p id={`${ids}-note-count`} className="mt-1 text-right text-xs text-ash-300">
              {note.length}/120
            </p>
          </div>

          <label className="flex items-center gap-3 text-sm text-ash-100">
            <input
              type="checkbox"
              className="h-5 w-5 accent-[#ff7a2e]"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            Remember my name, phone and delivery point on this phone
          </label>

          {error && (
            <p className="rounded-xl border border-[#b3200e] bg-[#b3200e]/20 px-4 py-3 text-sm font-medium text-ash-100" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="btn-lava w-full text-base" disabled={submitting || lines.length === 0}>
            {submitting ? "Placing order…" : `Place order · ${formatKes(total)}`}
          </button>
        </form>
      </div>
    </>
  );
}
