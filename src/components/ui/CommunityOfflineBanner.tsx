import { useEffect, useRef } from "react";
import { useBackendStatus } from "@/lib/backendStatus";
import { CloudSlash } from "@phosphor-icons/react";

/**
 * Slim global banner shown while the Supabase backend is unreachable: the
 * community features (comments, photos, likes) are unavailable, everything
 * local (map, schedule, archive) keeps working. See T1.1 in PLAN.md.
 *
 * It sits in normal flow directly under the navbar (`margin-top: var(--nav-h)`) and publishes
 * its own height as `--banner-h`, which `--content-top` adds to `--nav-h`. Everything
 * chrome-aware — the map's fixed layer, page frames, sticky bars — reads `--content-top`, so
 * the layout is correct whether this banner is up or not, and nothing can be painted over.
 */
export function CommunityOfflineBanner() {
  const status = useBackendStatus();
  const bannerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (status !== "offline") {
      root.style.removeProperty("--banner-h");
      return;
    }

    const publish = () => {
      const height = bannerRef.current?.getBoundingClientRect().height ?? 0;
      if (height > 0) root.style.setProperty("--banner-h", `${Math.round(height)}px`);
    };

    publish();
    window.addEventListener("resize", publish);
    const observer = new ResizeObserver(publish);
    if (bannerRef.current) observer.observe(bannerRef.current);

    return () => {
      window.removeEventListener("resize", publish);
      observer.disconnect();
      root.style.removeProperty("--banner-h");
    };
  }, [status]);

  if (status !== "offline") return null;

  return (
    <div ref={bannerRef} role="status" className="w-full mt-[var(--nav-h)] px-3 md:px-12 pt-2 pb-1">
      <div className="glass max-w-xl mx-auto rounded-full px-4 py-1.5 flex items-center justify-center gap-2 text-center text-falla-ink">
        <CloudSlash size={16} weight="bold" className="text-falla-fire-ink shrink-0" />
        <p className="text-[10px] font-bold uppercase tracking-[0.12em] leading-snug">
          Community offline<span className="hidden sm:inline"> — map &amp; schedule still work</span>
        </p>
      </div>
    </div>
  );
}
