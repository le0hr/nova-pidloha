import { useLayoutEffect, type RefObject } from "react";

/** How long a drawer takes to flow back into its button (the closing animation of .pour in globals.css). */
export const POUR_OUT_MS = 280;

/** The button pressed for this opening only ("Додати в кошик"): the drawer pours out of it, but flows back into its data-pour button. */
let pressed: HTMLElement | null = null;
export const pourFrom = (button: HTMLElement) => { pressed = button; };

/** Tells a drawer (.pour) where its button is, so that it pours out of it and back. The button is found by data-pour;
 *  one scrolled away or missing is replaced by the nearest edge or the top corner of the drawer. */
export function usePour(panel: RefObject<HTMLElement | null>, name: string, side: "left" | "right", isOpen: boolean, mounted: boolean) {
  useLayoutEffect(() => {
    const element = panel.current;
    if (!element || !mounted) return;
    const box = element.getBoundingClientRect();
    if (!isOpen) pressed = null;
    const button = pressed?.getClientRects().length ? pressed.getBoundingClientRect() : [...document.querySelectorAll(`[data-pour="${name}"]`)].find((item) => item.getClientRects().length > 0)?.getBoundingClientRect();
    const width = button?.width ?? 44;
    const height = button?.height ?? 44;
    const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), Math.max(max, 0));
    const left = clamp(button ? button.left - box.left : side === "left" ? 16 : box.width - width - 16, box.width - width);
    const top = clamp(button ? button.top - box.top : 10, box.height - height);
    const values = { left, top, right: box.width - left - width, bottom: box.height - top - height, width, height };
    for (const [key, value] of Object.entries(values)) element.style.setProperty(`--pour-${key}`, `${value}px`);
  }, [panel, name, side, isOpen, mounted]);
}
