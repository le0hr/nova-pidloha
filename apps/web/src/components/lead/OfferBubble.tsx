"use client";

import { useEffect, useState } from "react";
import LineIcon from "@/components/LineIcon";
import type { LeadAction, OfferText } from "@/lib/lead";
import { logoFont } from "@/lib/logo-font";

const GREETING_MS = 5000, REPLIES_MS = 7500;
/** The bubble has room for one sentence. */
const firstSentence = (text: string) => text.match(/^.{20,}?[.!?](?=\s|$)/)?.[0] ?? text;
/** «Безкоштовна укладка ламінату», «Підоснова в подарунок» → what costs 0 ₴; undefined for the other offers. */
const freeThing = (title: string) => {
  const thing = title.match(/^безкоштовн\S*\s+(.+)$/i)?.[1] ?? title.match(/^(.+?)\s+[ву]\s+подарунок$/i)?.[1];
  return thing && thing[0].toUpperCase() + thing.slice(1);
};

type Props = { offers: OfferText[]; replies: LeadAction[]; onOffer: (offer: OfferText) => void; onReply: (reply: LeadAction) => void; onClose: () => void };

/**
 * The message next to the contact button: the shop's offers (the next one each round) and ready answers of the customer
 * take turns, sliding sideways.
 * Any of them opens the request form with the comment filled in. Under the mouse or with keyboard focus it stands still.
 */
export default function OfferBubble({ offers, replies, onOffer, onReply, onClose }: Props) {
  const [answers, setAnswers] = useState(false);
  const [held, setHeld] = useState(false);
  const [round, setRound] = useState(0);
  const copy = offers[round % offers.length];
  const free = freeThing(copy.title);

  useEffect(() => {
    if (held) return;
    const timer = setTimeout(() => {
      // Back from the answers: the next offer, changed while it is still out of sight.
      if (answers) setRound((value) => value + 1);
      setAnswers((value) => !value);
    }, answers ? REPLIES_MS : GREETING_MS);
    return () => clearTimeout(timer);
  }, [answers, held]);

  const slide = "lead-bubble-slide col-start-1 row-start-1 flex min-w-0 flex-col justify-end gap-1.5 p-3";
  return (
    <div role="group" aria-label="Пропозиція магазину" className="lead-bubble fixed right-[70px] bottom-[max(2px,calc(env(safe-area-inset-bottom)-10px))] z-30 w-[min(290px,calc(100vw-74px))] sm:right-[78px] sm:bottom-[10px]"
      onPointerEnter={(event) => { if (event.pointerType === "mouse") setHeld(true); }} onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <div className="grid overflow-hidden">
        <div className={slide} data-side={answers ? "left" : "in"} inert={answers}>
          <div className="relative shadow-[0_6px_18px_#00000047]">
            <button type="button" onClick={() => onOffer(copy)} className={`${FOCUS} group block w-full text-left text-white`}>
              <span className="block bg-[#e11e28] px-4 pt-3.5 pb-3.5">
                <span className={`${logoFont.className} block pr-6 wrap-break-word uppercase`}>
                  {free && <span className="mb-1.5 block text-[52px] leading-[.9] tracking-[-0.03em]">0 ₴</span>}
                  <span className={`block leading-[1.1] ${free ? "text-fs14" : "text-[20px]"}`}>{free ?? copy.title}</span>
                </span>
                {copy.text && <span className="mt-2 line-clamp-3 text-fs12 leading-snug">{firstSentence(copy.text)}</span>}
              </span>
              <span className="flex items-center justify-between gap-3 bg-ink px-4 py-3 text-fs12 leading-snug font-bold">
                {copy.buttonLabel}
                <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden="true" className="shrink-0 transition-transform group-hover:translate-x-1"><path d="M4 12h15M13 6l6 6-6 6" /></svg>
              </span>
            </button>
            <button type="button" onClick={onClose} aria-label="Закрити пропозицію" className="absolute top-0 right-0 flex size-10 items-center justify-center text-white outline-none focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white">
              <LineIcon name="close" className="w-4" strokeWidth={2} />
            </button>
          </div>
        </div>
        <div className={`${slide} items-end`} data-side={answers ? "in" : "right"} inert={!answers}>
          <button type="button" onClick={onClose} aria-label="Закрити пропозицію"
            className="-mr-1.5 -mb-1.5 flex size-10 items-center justify-center outline-none [&>span]:focus-visible:outline-2 [&>span]:focus-visible:outline-[#e53935]">
            <span className="flex size-7 items-center justify-center bg-ink text-white transition-colors hover:bg-[#e11e28]"><LineIcon name="close" className="w-3.5" strokeWidth={2} /></span>
          </button>
          {replies.map((reply) => (
            <button key={reply.label} type="button" onClick={() => onReply(reply)}
              className={`${FOCUS} relative min-h-11 max-w-full bg-[#e11e28] px-4 py-2.5 text-right text-white drop-shadow-[0_3px_6px_#00000038] transition-colors hover:bg-[#c4161f]`}>
              <span className="text-fs12 leading-snug font-bold">{reply.label}</span>
              {/* The tail of a chat message, towards the contact button. */}
              <span aria-hidden="true" className="absolute bottom-0 left-[calc(100%-1px)] h-4 w-2.5 bg-inherit [clip-path:polygon(0_0,100%_100%,0_100%)]" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

const FOCUS = "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a1a1a]";
