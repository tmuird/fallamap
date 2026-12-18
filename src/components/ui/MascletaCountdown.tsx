import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Timer, Fire, SpeakerHigh } from "@phosphor-icons/react";
import { useLocation } from "react-router-dom";
import { cn } from "@/utils/cn";
import { SITE } from "@/lib/siteConfig";
import { isLiveWindow, nextProgrammeDailyStart, programmePhase } from "@/lib/eventTime";
import { schedule } from "@/lib/eventData";

const PROGRAMME_DATES = schedule.map((day) => day.date).sort();

export function MascletaCountdown() {
  const [timeLeft, setTimeData] = useState<{ days: number; hours: number; minutes: number; seconds: number } | null>(null);
  const [isLive, setIsLive] = useState(false);
  const location = useLocation();
  const isMap = location.pathname === "/map";
  const isHome = location.pathname === "/";

  useEffect(() => {
    // T2.9: the daily time is defined in SITE.countdown.timeZone (Europe/
    // Madrid) — everything below is computed in that zone, never the browser's.
    const tick = () => {
      const now = new Date();
      const { timeZone, hour, minute, liveWindowMinutes } = SITE.countdown;

      // Only during the programme: outside it a daily "next explosion" counter was counting
      // down to a mascletà that does not happen (it showed all year round).
      const inProgramme = programmePhase(now, PROGRAMME_DATES, timeZone).phase === "during";
      if (inProgramme && isLiveWindow(now, timeZone, hour, minute, liveWindowMinutes)) {
        setIsLive(true);
        setTimeData(null);
        return;
      }
      setIsLive(false);

      const next = nextProgrammeDailyStart(
        now, timeZone, hour, minute,
        PROGRAMME_DATES[0], PROGRAMME_DATES[PROGRAMME_DATES.length - 1]
      );
      if (!next) {
        setTimeData(null);
        return;
      }
      const diff = next.getTime() - now.getTime();
      const days = Math.floor(diff / 86400000);
      const hours = Math.floor((diff / 3600000) % 24);
      const minutes = Math.floor((diff / 1000 / 60) % 60);
      const seconds = Math.floor((diff / 1000) % 60);

      setTimeData({ days, hours, minutes, seconds });
    };
    tick();
    const timer = setInterval(tick, 1000);

    return () => clearInterval(timer);
  }, []);

  if (!timeLeft && !isLive) return null;
  if (isHome) return null;
  // Auth pages are a centred card — the floating countdown covers the submit button.
  // Clerk renders its own subroutes (/sign-in/reset-password, /sign-up/verify-email-address),
  // so match the whole prefix rather than the two exact paths.
  if (location.pathname.startsWith("/sign-in") || location.pathname.startsWith("/sign-up")) return null;

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "fixed z-[90] pointer-events-none md:pointer-events-auto",
        isMap 
          ? "bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] right-3 md:right-6" 
          // On a phone a floating card over a scrolling page always covers something (the
          // schedule's bookmark buttons, form fields). It only floats over the map there.
          : "hidden md:block md:bottom-10 md:right-6"
      )}
    >
      <div className="glass rounded-[1.75rem] md:rounded-[2.5rem] p-3 md:p-8 flex flex-col gap-2 md:gap-4 md:min-w-[200px]">
        <div className="flex items-center gap-3 md:gap-4">
          <div className={`hidden md:flex w-10 h-10 rounded-2xl flex items-center justify-center border-2 ${isLive ? 'bg-falla-fire text-falla-on-fire border-falla-ink animate-pulse' : 'bg-falla-fire/10 text-falla-fire-ink border-falla-fire/20'}`}>
            {isLive ? <SpeakerHigh size={20} weight="fill" /> : <Timer size={20} weight="bold" />}
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-falla-ink/65 leading-none mb-1">
              {isLive ? SITE.countdown.liveLabel : SITE.countdown.idleLabel}
            </p>
            {/* Not a heading: this is a floating widget, and its h4 was injecting a level jump into
           every page that showed a h2 (profile, dashboard, archive). */}
          <p className="text-base font-display lowercase leading-none text-falla-ink">
              {isLive ? SITE.countdown.liveTitle : SITE.countdown.idleTitle}
            </p>
          </div>
        </div>

        {isLive ? (
          <div className="flex items-center gap-2 px-3 py-2 bg-falla-fire/5 rounded-xl border border-falla-fire/10">
            <Fire size={14} weight="fill" className="text-falla-fire-ink" />
            <span className="text-xs font-black uppercase text-falla-fire-ink tracking-widest">{SITE.countdown.liveBanner}</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 justify-between">
            {timeLeft && (
              <div className="flex gap-1.5 items-baseline">
                {timeLeft.days > 0 && (
                  <>
                    <span className="text-lg md:text-2xl font-display text-falla-ink">{timeLeft.days}</span>
                    <span className="text-[10px] font-bold text-falla-ink/65 uppercase">d</span>
                  </>
                )}
                <span className="text-lg md:text-2xl font-display text-falla-ink">{timeLeft.hours.toString().padStart(2, '0')}</span>
                <span className="text-[10px] font-bold text-falla-ink/65 uppercase">h</span>
                <span className="text-lg md:text-2xl font-display text-falla-ink">{timeLeft.minutes.toString().padStart(2, '0')}</span>
                <span className="text-[10px] font-bold text-falla-ink/65 uppercase">m</span>
                <span className="text-lg md:text-2xl font-display text-falla-fire-ink">{timeLeft.seconds.toString().padStart(2, '0')}</span>
                <span className="text-[10px] font-bold text-falla-fire-ink uppercase">s</span>
              </div>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}
