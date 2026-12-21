"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { trackEvent, trackLeadForm } from "@/lib/analytics";
import { POUR_OUT_MS } from "@/lib/pour";
import { LEAD_KINDS, normalizePhone, sendLead, type LeadKind } from "@/lib/lead";
import { OFFER_PAUSE, pauseOffer, useLeadStore } from "@/store/lead-store";

const TABS: LeadKind[] = ["measure", "consultation"];
const input = "h-11 w-full border border-[#e0e0e0] bg-white px-3 text-fs14 outline-none transition-colors focus:border-[#e53935]";

/** The request form (free measurement / call back / consultation), opened by any LeadButton or the pop-up offer. */
export default function LeadDialog() {
  const request = useLeadStore((state) => state.request);
  const closeLead = useLeadStore((state) => state.closeLead);
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The last pressed button: the form pours out of it and back. Its place is remembered, as a menu or a cart may close meanwhile. */
  const pressed = useRef<{ button: Element; place: DOMRect } | null>(null);
  const pathname = usePathname();
  const [kind, setKind] = useState<LeadKind>("measure");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  // The comment put there by the button, not by the person.
  const prefilled = useRef("");
  const [phoneError, setPhoneError] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const remember = (event: MouseEvent) => {
      const button = event.target instanceof Element ? event.target.closest("button, a") : null;
      if (button && !dialog.current?.contains(button)) pressed.current = { button, place: button.getBoundingClientRect() };
    };
    document.addEventListener("click", remember, true);
    return () => document.removeEventListener("click", remember, true);
  }, []);

  /** Sets a CSS variable to the clip-path of the full-screen layers that leaves only this rectangle visible. */
  const aim = useCallback((name: string, place: DOMRect | undefined, radius: number) => {
    const view = layer.current?.getBoundingClientRect();
    if (!view || !place) return;
    dialog.current?.style.setProperty(name, `inset(${place.top}px ${view.width - place.right}px ${view.height - place.bottom}px ${place.left}px round ${radius}px)`);
  }, []);
  const aimBox = useCallback(() => aim("--lead-box", box.current?.getBoundingClientRect(), 0), [aim]);
  // The form changes height with its tab and product, also while it is still opening.
  useLayoutEffect(() => { if (dialog.current?.open) aimBox(); });

  useEffect(() => {
    const element = dialog.current;
    if (!request || !element) return;
    setKind(request.kind); setSent(false); setError(""); setPhoneError("");
    // A button with its own comment fills it in; any other button only clears an untouched one.
    const previous = prefilled.current;
    prefilled.current = request.comment ?? "";
    setComment((current) => request.comment ?? (current === previous ? "" : current));
    if (!element.open) element.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    aimBox();
    const middle = box.current!.getBoundingClientRect();
    aim("--lead-button", pressed.current?.place ?? new DOMRect(middle.left + middle.width / 2 - 30, middle.top + middle.height / 2 - 30, 60, 60), 14);
    return () => { clearTimeout(timer.current); setLeaving(false); document.body.style.overflow = previousOverflow; if (element.open) element.close(); };
  }, [request, aim, aimBox]);

  const close = () => {
    const element = dialog.current;
    if (!element || leaving) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { element.close(); return; }
    // Back into the button if it is still on the screen, otherwise the form just fades.
    const button = pressed.current?.button;
    const place = button?.isConnected && button.getClientRects().length ? button.getBoundingClientRect() : null;
    const visible = place && place.bottom > 0 && place.top < window.innerHeight && place.right > 0 && place.left < window.innerWidth;
    element.dataset.fade = visible ? "" : "true";
    aimBox();
    if (visible) aim("--lead-button", place, 14);
    setLeaving(true);
    timer.current = setTimeout(() => element.close(), POUR_OUT_MS);
  };
  const copy = LEAD_KINDS[kind];

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending || !request) return;
    if (!normalizePhone(phone)) { setPhoneError("Введіть номер, напр. 067 123 45 67"); return; }
    setSending(true); setError("");
    const website = String(new FormData(event.currentTarget).get("website") ?? "");
    try {
      await sendLead({ kind, phone, name, comment, productName: request.productName, page: pathname, source: request.source, website });
      trackLeadForm(kind);
      trackEvent("generate_lead", { method: "form", lead_kind: kind, source: request.source, page: pathname });
      pauseOffer(OFFER_PAUSE.done);
      setSent(true); setComment("");
    } catch (failure) {
      setError((failure as Error).message);
    } finally { setSending(false); }
  };

  return (
    <dialog ref={dialog} aria-labelledby="lead-title" data-leaving={leaving || undefined} onClose={closeLead}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); close(); } }}
      onClick={(event) => {
        const form = box.current?.getBoundingClientRect();
        if (!form || box.current?.contains(event.target as Node)) return;
        if (event.clientX < form.left || event.clientX > form.right || event.clientY < form.top || event.clientY > form.bottom) close();
      }}
      className="lead-dialog fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto border-0 bg-transparent p-0 text-[#1a1a1a] backdrop:bg-[#1a1a1a]/45 backdrop:backdrop-blur-sm">
      {/* Full-screen layers cut to a moving rectangle: from the button to the form and back (globals.css .lead-layer). */}
      <div ref={layer} aria-hidden="true" className="lead-layer fixed inset-0 bg-[#e53935]" />
      <div aria-hidden="true" className="lead-layer lead-layer-white fixed inset-0 bg-white" />
      <div className="grid min-h-full place-items-center py-4">
      <div ref={box} className="lead-box relative w-[min(92vw,460px)] bg-white shadow-2xl">
      <div className="lead-flow px-5 pt-5 pb-6 sm:px-7 sm:pt-6 sm:pb-7">
        <button type="button" onClick={close} aria-label="Закрити" className="absolute top-3 right-3 flex size-10 items-center justify-center text-[#666] transition-colors hover:text-[#e53935] focus-visible:outline-2 focus-visible:outline-[#e53935]">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        </button>
        {sent ? (
          <div className="flex flex-col items-start gap-3 py-4 pr-8">
            <p className="flex items-center gap-2 text-fs10 font-bold uppercase tracking-[0.16em] text-[#e53935]"><span className="h-0.5 w-5 bg-[#e53935]" />Заявку прийнято</p>
            <h2 id="lead-title" className="font-['Outfit',sans-serif] text-2xl font-bold">Дякуємо!</h2>
            <p className="text-fs14 leading-relaxed text-[#555]">Менеджер передзвонить на {normalizePhone(phone)} найближчим часом у робочий час.</p>
            <button type="button" autoFocus onClick={close} className="mt-2 flex min-h-11 items-center justify-center bg-[#e53935] px-6 text-fs15 font-bold text-white transition-colors hover:bg-[#c62828]">Добре</button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <div className="pr-8">
              <p className="mb-2 flex items-center gap-2 text-fs10 font-bold uppercase tracking-[0.16em] text-[#e53935]"><span className="h-0.5 w-5 bg-[#e53935]" />Безкоштовно</p>
              <h2 id="lead-title" className="font-['Outfit',sans-serif] text-2xl font-bold leading-tight">{copy.title}</h2>
              <p className="mt-2 text-fs13 leading-relaxed text-[#555]">{copy.text}</p>
            </div>
            <div role="radiogroup" aria-label="Що вам потрібно" className="grid grid-cols-2 border border-[#e0e0e0]">
              {TABS.map((tab) => (
                <button key={tab} type="button" role="radio" aria-checked={kind === tab} onClick={() => setKind(tab)}
                  className={`min-h-10 px-1 text-fs12 font-semibold transition-colors ${kind === tab ? "bg-ink text-white" : "bg-white text-[#1a1a1a] hover:bg-[#f5f5f5]"}`}>
                  {LEAD_KINDS[tab].tab}
                </button>
              ))}
            </div>
            {request?.productName && <p className="border-l-2 border-[#e53935] bg-[#fafafa] px-3 py-2 text-fs12 text-[#555]">Товар: <b className="text-[#1a1a1a]">{request.productName}</b></p>}
            <label className="flex flex-col gap-1.5 text-sm">
              Телефон <span className="sr-only">(обов&apos;язково)</span>
              <input autoFocus type="tel" inputMode="tel" autoComplete="tel" name="phone" placeholder="067 123 45 67" value={phone}
                aria-invalid={Boolean(phoneError)} aria-describedby={phoneError ? "lead-phone-error" : undefined}
                onChange={(event) => { setPhone(event.target.value); setPhoneError(""); }}
                className={`${input} ${phoneError ? "!border-[#e53935]" : ""}`} />
              {phoneError && <span id="lead-phone-error" className="text-xs text-[#e53935]">{phoneError}</span>}
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              Ім&apos;я
              <input type="text" autoComplete="given-name" name="name" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} className={input} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              {copy.comment}
              <textarea name="comment" rows={2} maxLength={1000} value={comment} onChange={(event) => setComment(event.target.value)} className={`${input} h-auto py-2`} />
            </label>
            {/* Not for people: bots that fill every field are dropped by /api/lead. */}
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] size-px opacity-0" />
            {error && <p role="alert" className="text-fs12 text-[#e53935]">{error}</p>}
            <button type="submit" disabled={sending} className="flex min-h-12 items-center justify-center bg-[#e53935] px-4 text-fs15 font-bold text-white transition-colors hover:bg-[#c62828] disabled:opacity-60">
              {sending ? "Надсилаю…" : kind === "measure" ? "Записатися на замір" : "Чекаю на дзвінок"}
            </button>
            <p className="text-center text-fs10 leading-snug text-[#767676]">
              Телефон потрібен лише для зв&apos;язку з вами. Надсилаючи заявку, ви погоджуєтеся з{" "}
              <a href="/privacy" target="_blank" className="underline underline-offset-2 hover:text-[#e53935]">політикою конфіденційності</a>
            </p>
          </form>
        )}
      </div>
      </div>
      </div>
    </dialog>
  );
}
