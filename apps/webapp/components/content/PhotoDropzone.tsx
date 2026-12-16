"use client";

import { useRef, useState } from "react";

/** The "Choose photos" card for website photos: click or drop a picture to add it. */
export function PhotoDropzone({
  onPick,
  error,
  title = "Choose photos",
  hint = "JPG / PNG / WebP · max 2 MB each",
  accept = "image/jpeg,image/png,image/webp",
}: {
  onPick: (file: File) => void;
  error?: string;
  title?: string;
  hint?: string;
  accept?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const file = e.dataTransfer.files?.[0];
          if (file) onPick(file);
        }}
        className={`grid cursor-pointer place-items-center gap-1.5 rounded-[18px] border border-dashed px-4 py-7 text-center transition-colors ${over ? "border-brand bg-[#e4f0da]" : "border-[#bcd3aa] bg-[#f3f8ee] hover:border-brand"}`}
      >
        <svg viewBox="0 0 24 24" className="size-6 text-brand" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
          <circle cx="9" cy="10" r="1.6" />
          <path d="m4 17 5-4.5 4 3.5 2.5-2 4.5 4" />
        </svg>
        <p className="text-[14px] font-semibold text-ink">{title}</p>
        <p className="text-[12px] text-muted">{hint}</p>
        <input
          ref={input}
          type="file"
          accept={accept}
          aria-label={title}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onPick(file);
            e.target.value = "";
          }}
        />
      </div>
      {error && <p className="mt-1 text-[12px] text-danger-ink">{error}</p>}
    </div>
  );
}
