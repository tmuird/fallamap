import { FallamapHeader } from "@/components/FallamapHeader.tsx";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, MapTrifold, CalendarBlank, Archive, Sparkle } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { SparklesCore } from "@/components/ui/sparkles";
import { SITE } from "@/lib/siteConfig";
import { schedule } from "@/lib/eventData";
import { programmePhase } from "@/lib/eventTime";

/** The hero status pill: countdown before the programme, today's day during it, a wrap-up after. */
function festivalPulse(now: Date): { highlight: string; suffix: string } {
  const phase = programmePhase(now, schedule.map((day) => day.date).sort(), SITE.countdown.timeZone);
  if (phase.phase === "before") {
    const unit = phase.daysUntil === 1 ? SITE.hero.pulseDay : SITE.hero.pulseDays;
    return { highlight: `${phase.daysUntil} ${unit}`, suffix: SITE.hero.pulseBeforeSuffix };
  }
  if (phase.phase === "during") {
    const day = schedule[phase.dayIndex];
    return day
      ? { highlight: day.day, suffix: day.subtitle }
      : { highlight: SITE.hero.pulseDuringFallback, suffix: "" };
  }
  return { highlight: SITE.hero.pulseAfterHighlight, suffix: SITE.hero.pulseAfterSuffix };
}

export default function HomePage() {
  const pulse = festivalPulse(new Date());
  // The particle field is decorative motion: absent entirely, not just slower.
  const prefersReducedMotion = useReducedMotion();
  return (
    <div className="page-shell bg-falla-paper flex flex-col items-center relative overflow-x-clip selection:bg-falla-fire selection:text-falla-on-fire">
      {/* Subtle "Senyera" / Valencian Flag Gradient Hint at top edge */}
      <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-falla-fire via-yellow-400 to-falla-fire opacity-50" />
      
      {/* Background Texture Overlay */}
      <div className="paper-tooth absolute inset-0 opacity-[0.02] pointer-events-none" />
      
      {/* Background Sparkles (representing 'Pólvora' / Gunpowder). Not rendered at all under
          reduced motion: CSS can shorten a transition, but a moving particle field is the
          entire point of this element, so it is simply absent. */}
      {!prefersReducedMotion && (
      <div className="w-full absolute inset-0 h-1/2 pointer-events-none">
        <SparklesCore
          id="tsparticleshome"
          background="transparent"
          minSize={0.8}
          maxSize={2.0}
          particleDensity={30}
          className="w-full h-full opacity-60"
          particleColor="#FF7043"
        />
      </div>
      )}
      
      <div className="z-10 w-full flex-1 min-h-0 flex flex-col items-center px-4 relative">
        <FallamapHeader isVisible={true} />

        <div className="w-full max-w-6xl flex-1 min-h-0 flex flex-col items-center justify-center gap-[2.5vh] md:gap-[3vh] pb-4">
          {/* Main Content */}
          <div className="flex flex-col items-center text-center gap-[2vh] md:gap-[4vh] w-full">
            <motion.div 
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", damping: 25, stiffness: 120 }}
              className="flex flex-col items-center gap-2"
            >
              <h2 className="text-fluid-lg md:text-fluid-xl font-display text-falla-ink lowercase max-w-2xl leading-[0.9]">
                {SITE.hero.headlineBefore} <span className="text-falla-fire-ink relative inline-block">
                  {SITE.hero.headlineHighlight}
                  <motion.span 
                    animate={{ opacity: [0.5, 1, 0.5], scale: [1, 1.05, 1] }} 
                    transition={{ duration: 2, repeat: Infinity }}
                    className="absolute -top-[1vh] -right-[2vw] text-falla-fire-ink/70 text-[2rem] md:text-[4rem]"
                  >
                    *
                  </motion.span>
                </span> {SITE.hero.headlineAfter}
              </h2>
              
              {/* Cozy Festival Pulse */}
              <motion.div 
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.3 }}
                className="glass flex items-center gap-2 px-4 py-1.5 rounded-full mt-1 text-falla-ink"
              >
                <Sparkle size={14} weight="fill" className="text-falla-fire-ink animate-spin-slow" />
                <span className="text-[10px] md:text-xs font-black uppercase tracking-widest text-falla-ink/70">
                  <span className="text-falla-fire-ink">{pulse.highlight}</span> {pulse.suffix}
                </span>
              </motion.div>
            </motion.div>
            
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, type: "spring" }}
              className="flex flex-col sm:flex-row gap-3 w-full max-w-[280px] sm:max-w-none justify-center px-4"
            >
              <Link to="/map" className="flex-1 sm:flex-none">
                <Button 
                  size="lg"
                  className="bg-falla-fire text-falla-on-fire h-12 md:h-14 px-8 md:px-10 rounded-full text-sm md:text-base shadow-solid border border-falla-ink/10 flex items-center justify-center gap-2 w-full hover:translate-y-[-2px] hover:shadow-solid-lg hover:rotate-1 active:translate-y-0 transition-all group font-black uppercase tracking-widest"
                >
                  Explore Map 
                  <motion.div
                    animate={{ x: [0, 4, 0] }}
                    transition={{ duration: 1.5, repeat: Infinity }}
                  >
                    <ArrowRight size={20} weight="bold" />
                  </motion.div>
                </Button>
              </Link>
              
              <Link to="/schedule" className="flex-1 sm:flex-none">
                <Button 
                  variant="outline"
                  size="lg"
                  className="bg-falla-paper text-falla-ink h-12 md:h-14 px-8 rounded-full text-sm md:text-base shadow-solid border border-falla-ink/10 flex items-center justify-center gap-2 w-full hover:translate-y-[-2px] hover:shadow-solid-lg hover:-rotate-1 active:translate-y-0 transition-all font-black uppercase tracking-widest"
                >
                  {SITE.nav.program} <CalendarBlank size={20} weight="bold" />
                </Button>
              </Link>
            </motion.div>
          </div>

          {/* Optimized Hero Image - Proportional Height */}
          <motion.div 
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, type: "spring", damping: 20 }}
            className="w-full flex-1 min-h-[7rem] max-h-[42svh] rounded-[2.5rem] md:rounded-[3.5rem] overflow-hidden ink-border shadow-solid bg-[url('/plaza.jpg')] bg-cover bg-center relative group max-w-4xl mx-auto mt-2"
          >
            <div className="absolute inset-0 bg-gradient-to-t from-falla-ink/80 via-transparent to-transparent opacity-60 group-hover:opacity-40 transition-opacity duration-700" />
            <div className="absolute bottom-[2vh] left-[2vw] md:bottom-8 md:left-8 text-left">
              <p className="font-display text-fluid-lg md:text-fluid-xl lowercase text-white mb-1">{SITE.hero.imageCaption}</p>
              <div className="flex items-center gap-2 text-white/80">
                <MapTrifold size={16} weight="bold" />
                <p className="font-sans font-black uppercase tracking-[0.25em] text-[8px] md:text-xs">{SITE.hero.imageSub}</p>
              </div>
            </div>
          </motion.div>

          {/* Quick Links Row (Desktop) */}
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.6 }}
            className="hidden md:flex gap-12 items-center text-falla-ink/65 font-black uppercase text-[11px] tracking-[0.4em]"
          >
            <Link to="/map" className="hover:text-falla-fire-ink transition-all hover:scale-110 flex items-center gap-2"><MapTrifold size={20} weight="bold" /> {SITE.nav.map}</Link>
            <div className="w-1 h-1 rounded-full bg-falla-ink/20" />
            <Link to="/schedule" className="hover:text-falla-fire-ink transition-all hover:scale-110 flex items-center gap-2"><CalendarBlank size={20} weight="bold" /> {SITE.nav.program}</Link>
            <div className="w-1 h-1 rounded-full bg-falla-ink/20" />
            <Link to="/archive" className="hover:text-falla-fire-ink transition-all hover:scale-110 flex items-center gap-2"><Archive size={20} weight="bold" /> {SITE.nav.archive}</Link>
          </motion.div>
        </div>

        {/* Minimal Footer */}
        <div className="pb-6 text-center flex flex-col items-center gap-2 shrink-0">
          <p className="text-[10px] md:text-xs font-black uppercase tracking-[0.1em] text-falla-ink/65 italic">
            {SITE.tagline}
          </p>
        </div>
      </div>
    </div>
  );
}
