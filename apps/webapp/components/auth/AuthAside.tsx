import { TileField } from "./TileField";

export type AsideContent = {
  title: React.ReactNode;
  body: React.ReactNode;
};

/**
 * Right-hand panel of the auth screens: white-to-green gradient, headline and the isometric tile field
 * with the yellow logo tile. It shows no figures or activity: nothing about the institute is shown
 * before sign-in, so the panel only describes what the portal is for.
 */
export function AuthAside({ title, body }: AsideContent) {
  return (
    <aside
      aria-label="About the portal"
      className="relative hidden min-h-[640px] overflow-hidden rounded-[20px] bg-[linear-gradient(180deg,#ffffff_0%,#f8faf5_22%,#e3ecda_48%,#b9d4a3_70%,#86b665_86%,#5f9a37_100%)] lg:flex lg:flex-col"
    >
      <TileField />

      <div className="relative z-10 max-w-[27rem] px-8 pt-[27px]">
        <h2 className="text-[clamp(1.9rem,2.55vw,2.15rem)] font-normal leading-[1.13] tracking-[-0.015em] text-ink">{title}</h2>
        <p className="mt-3 text-[15px] leading-[1.55] text-ink-soft">{body}</p>
      </div>
    </aside>
  );
}
