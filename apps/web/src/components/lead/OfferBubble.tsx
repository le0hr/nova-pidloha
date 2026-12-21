"use client";

import { useEffect, useState } from "react";
import LineIcon from "@/components/LineIcon";
import type { LeadAction, OfferText } from "@/lib/lead";

const GREETING_MS = 5000, REPLIES_MS = 7500;
/** The bubble has room for one sentence. */
const firstSentence = (text: string) => text.match(/^.{20,}?[.!?](?=\s|$)/)?.[0] ?? text;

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
          <button type="button" onClick={() => onOffer(copy)} className={`${FOCUS} flex flex-1 flex-col justify-center rounded-2xl rounded-br-md bg-white px-4 pt-3.5 pb-4 text-left text-[#1a1a1a] shadow-[0_6px_24px_#00000033]`}>
            <span className="flex items-center gap-1.5 text-fs12 text-[#888]">
              <span className="size-2 rounded-full bg-[#2eb85c]" aria-hidden="true" />{round === 0 ? "Вітаємо! 👋" : "Нова Підлога та Двері"}
            </span>
            <span className="mt-1.5 block text-fs15 leading-tight font-bold">{copy.title}</span>
            <span className="mt-1 line-clamp-3 text-fs12 leading-snug text-[#555]">{firstSentence(copy.text)}</span>
            <span className="mt-3 block rounded-full bg-[#e53935] px-3 py-2.5 text-center text-fs12 font-bold text-white transition-colors hover:bg-[#c62828]">{copy.buttonLabel}</span>
          </button>
        </div>
        <div className={`${slide} items-end`} data-side={answers ? "in" : "right"} inert={!answers}>
          {replies.map((reply) => (
            <button key={reply.label} type="button" onClick={() => onReply(reply)}
              className={`${FOCUS} min-h-11 max-w-full rounded-[18px] rounded-br-md bg-[#e53935] px-4 py-2.5 text-right text-white shadow-[0_4px_14px_#e5393559] transition-colors hover:bg-[#c62828]`}>
              <span className="text-fs12 leading-snug font-bold">{reply.label}</span>
            </button>
          ))}
        </div>
      </div>
      <button type="button" onClick={onClose} aria-label="Закрити пропозицію"
        className="absolute -top-7 right-0 flex size-10 items-center justify-center outline-none [&>span]:focus-visible:outline-2 [&>span]:focus-visible:outline-[#e53935]">
        <span className="flex size-6 items-center justify-center rounded-full bg-white text-[#555] shadow-[0_2px_8px_#00000040] transition-colors hover:text-[#e53935]"><LineIcon name="close" className="w-3.5" strokeWidth={2} /></span>
      </button>
    </div>
  );
}

const FOCUS = "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a1a1a]";
