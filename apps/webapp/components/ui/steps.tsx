import type { ReactNode } from "react";
import { cx } from "@/components/ui/kit";

/**
 * A numbered step in a form: a badge, a title, then the step's content. A step that needs the one
 * above greys out until that is picked.
 */
export function Step({ n, title, disabled, children }: { n: number; title: ReactNode; disabled?: boolean; children: ReactNode }) {
  return (
    <div className={cx("first:mt-0", disabled && "pointer-events-none opacity-50")} aria-disabled={disabled || undefined}>
      <h3 className="mb-2.5 flex items-center gap-2.5 text-[14px] font-semibold">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[12px] text-white">{n}</span>
        {title}
      </h3>
      {children}
    </div>
  );
}

/** A choice shown as a box. The picked one is filled green. `sub` is a short line under the name. */
export function ChoiceBox({ selected, onClick, sub, children }: { selected: boolean; onClick: () => void; sub?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cx(
        "flex min-h-[60px] min-w-0 flex-col justify-center rounded-2xl border px-3.5 py-3 text-left text-[14px] font-medium transition-colors",
        selected ? "border-brand bg-brand text-white" : "border-line bg-white text-ink hover:border-brand/50 hover:bg-cream",
      )}
    >
      <span className="truncate">{children}</span>
      {sub && <span className={cx("mt-0.5 text-[12px] font-normal", selected ? "text-white/85" : "text-muted")}>{sub}</span>}
    </button>
  );
}
