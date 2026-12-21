"use client";

import LineIcon from "@/components/LineIcon";
import { trackEvent } from "@/lib/analytics";

export type WidgetContacts = { phone?: string; viber?: string; telegram?: string };
type Channel = { key: "viber" | "telegram" | "phone"; label: string; href: string; className: string; icon: React.ReactElement };

/** Viber, Telegram and the phone that are filled in (links from CMS Global, see lib/messengers). */
export function contactChannels(contacts: WidgetContacts): Channel[] {
  return [
    contacts.viber && { key: "viber" as const, label: "Viber", href: contacts.viber, className: "bg-[#7360f2] hover:bg-[#5d49e0]", icon: <ViberIcon /> },
    contacts.telegram && { key: "telegram" as const, label: "Telegram", href: contacts.telegram, className: "bg-[#229ed9] hover:bg-[#1b86ba]", icon: <TelegramIcon /> },
    contacts.phone && { key: "phone" as const, label: "Дзвінок", href: `tel:${contacts.phone.replace(/[^+\d]/g, "")}`, className: "bg-ink hover:bg-black", icon: <LineIcon name="phone" className="w-[18px]" strokeWidth={1.8} /> },
  ].filter((item): item is Channel => Boolean(item));
}
export const trackChannel = (key: Channel["key"], source: "widget" | "menu") =>
  trackEvent(key === "phone" ? "phone_click" : "messenger_click", { method: key, source });

/** The channels in one row at the bottom of the phone menu. Nothing to show → nothing rendered. */
export default function ContactChannels({ contacts, onClick, className = "" }: { contacts: WidgetContacts; onClick?: () => void; className?: string }) {
  const channels = contactChannels(contacts);
  if (!channels.length) return null;
  return (
    <div className={`grid auto-cols-fr grid-flow-col gap-2 ${className}`}>
      {channels.map((channel) => (
        <a key={channel.key} href={channel.href} target={channel.key === "telegram" ? "_blank" : undefined} rel={channel.key === "telegram" ? "noopener" : undefined}
          onClick={() => { trackChannel(channel.key, "menu"); onClick?.(); }}
          className={`flex min-h-10 items-center justify-center gap-1.5 px-1 text-fs12 font-bold text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a1a1a] ${channel.className}`}>
          {channel.icon}{channel.label}
        </a>
      ))}
    </div>
  );
}

/** Brand marks in the text colour. */
function ViberIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <path d="M12 2.75c5.1 0 8.75 3.05 8.75 7.9 0 4.86-3.65 7.85-8.75 7.85-.83 0-1.63-.08-2.38-.24L6.1 20.9v-3.55c-1.83-1.4-2.85-3.6-2.85-6.7 0-4.85 3.65-7.9 8.75-7.9Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M9.2 7.4c.3-.2.7-.15.9.13l.75 1.05c.2.28.17.66-.07.9l-.38.37a4.6 4.6 0 0 0 2.15 2.15l.37-.38c.24-.24.62-.27.9-.07l1.05.75c.28.2.33.6.13.9l-.35.5c-.3.43-.85.6-1.33.4A7.1 7.1 0 0 1 8.3 9.08c-.2-.48-.03-1.03.4-1.33l.5-.35Z" fill="currentColor" />
    </svg>
  );
}

function TelegramIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="shrink-0">
      <path d="M21.2 4.1 2.95 11.15c-1.05.42-1.04 1 .02 1.33l4.68 1.46 1.8 5.5c.22.6.38.83.83.83.35 0 .5-.16.7-.35l2.25-2.18 4.67 3.45c.86.47 1.48.23 1.7-.8l3.07-14.47c.31-1.26-.48-1.83-1.47-1.38ZM8.1 13.66l9.86-6.22c.47-.29.9-.13.55.18l-8.44 7.62-.33 3.5-1.64-5.08Z" />
    </svg>
  );
}
