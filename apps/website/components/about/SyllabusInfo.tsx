"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * A small "i" that shows a note on hover, or on click/tap. The note is drawn in a portal on the page
 * body, so the card's `overflow-hidden` can't clip it.
 */
export function SyllabusInfo({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);

  const show = () => {
    const r = btn.current?.getBoundingClientRect();
    if (r) {
      const w = Math.min(256, window.innerWidth - 24);
      setPos({ top: r.bottom + 8, left: Math.max(12, Math.min(r.left, window.innerWidth - w - 12)) });
    }
    setOpen(true);
  };
  const hide = () => {
    setOpen(false);
    setPinned(false);
  };

  // While open: Escape, an outside tap or any scroll/resize closes it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    const onDown = (e: MouseEvent) => {
      if (!btn.current?.contains(e.target as Node)) hide();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label="About this syllabus"
        aria-expanded={open}
        onMouseEnter={() => !pinned && show()}
        onMouseLeave={() => !pinned && hide()}
        onClick={() => {
          if (open && pinned) {
            hide();
          } else {
            setPinned(true);
            show();
          }
        }}
        className="relative z-20 ml-1.5 inline-grid size-6 translate-y-[-0.15em] place-items-center rounded-full border border-line bg-white align-middle text-[12px] font-semibold text-ink transition-colors hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white"
      >
        i
      </button>
      {open &&
        pos &&
        createPortal(
          <span role="tooltip" style={{ top: pos.top, left: pos.left }} className="fixed z-[60] w-[min(16rem,calc(100vw-1.5rem))] rounded-xl bg-ink p-3 text-left text-[12px] leading-snug font-normal text-white shadow-lg">
            {text}
          </span>,
          document.body,
        )}
    </>
  );
}
