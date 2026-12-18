import "@/styles/globals.css";
import { Route, Routes, useNavigate, useLocation } from "react-router-dom";
import HomePage from "./components/HomePage";
import AppNavbar from "@/components/Navbar.tsx";
import { neobrutalism } from "@clerk/themes";
import { ClerkProvider, useUser } from "@clerk/react";
import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useState, Suspense } from "react";
import { lazyRoute } from "@/lib/lazyRoute";
import { useTheme } from "@/context/ThemeContext.tsx";
import { LoadingScreen } from "@/components/ui/LoadingScreen";
import { SkipToContent } from "./components/ui/SkipToContent";
import { Toaster } from "sonner";
import { MascletaCountdown } from "./components/ui/MascletaCountdown";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { SupabaseAuthBridge } from "./lib/SupabaseAuthBridge";
import { CommunityOfflineBanner } from "./components/ui/CommunityOfflineBanner";
import { startBackendMonitor } from "./lib/backendStatus";
import { SITE } from "./lib/siteConfig";

// T2.7: route-level code splitting. The landing page stays eager (no first-paint
// flash); every other route loads its chunk on demand. lazyRoute reloads once if the chunk
// itself fails, because a stale tab's chunk hash 404s and React caches that failure forever.
const MapPage = lazyRoute(() => import("./components/MapPage"), "MapPage");
const SchedulePage = lazyRoute(() => import("./components/SchedulePage.tsx"), "SchedulePage");
const ArchivePage = lazyRoute(() => import("./components/ArchivePage"), "ArchivePage");
const ContactPage = lazyRoute(() => import("@/components/ContactPage.tsx"), "ContactPage");
const UserProfile = lazyRoute(() => import("./components/profile/UserProfile"), "UserProfile");
const ModerationDashboard = lazyRoute(
  () => import("./components/admin/ModerationDashboard"),
  "ModerationDashboard"
);
const SignInPage = lazyRoute(() => import("@/components/SignInPage.tsx"), "SignInPage");
const SignUpPage = lazyRoute(() => import("@/components/SignUpPage.tsx"), "SignUpPage");
const SsoCallback = lazyRoute(() => import("@/components/SsoCallback.tsx"), "SsoCallback");

// Shown while a route chunk is still loading (cold cache / slow network).
const PageFallback = () => (
  <div
    className="w-full flex-grow flex flex-col items-center justify-center gap-4 p-12"
    role="status"
    aria-label="Loading page"
  >
    <div className="h-2 w-40 rounded-full bg-falla-ink/10 animate-pulse" />
    <div className="h-2 w-24 rounded-full bg-falla-ink/10 animate-pulse" />
    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-falla-ink/65">Loading page…</p>
  </div>
);

const AuthRouteFallback = () => (
  <div className="w-full flex-grow flex items-center justify-center px-4 pt-32 pb-16 md:pt-40" role="status" aria-label="Loading secure account page">
    <div className="grid w-full max-w-4xl gap-8 rounded-[2rem] border border-falla-ink/10 bg-falla-paper p-8 shadow-solid md:grid-cols-2 md:p-12">
      <div className="space-y-4">
        <div className="h-3 w-28 animate-pulse rounded bg-falla-ink/10" />
        <div className="h-12 w-4/5 animate-pulse rounded bg-falla-ink/10" />
        <div className="h-4 w-full animate-pulse rounded bg-falla-ink/10" />
      </div>
      <div className="space-y-4">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-falla-fire-ink">Loading secure account access…</p>
        <div className="h-12 animate-pulse rounded-xl bg-falla-sand/30" />
        <div className="h-12 animate-pulse rounded-xl bg-falla-sand/30" />
        <div className="h-12 animate-pulse rounded-xl bg-falla-fire/20" />
      </div>
    </div>
  </div>
);

const RouteSuspense = ({ children, fallback = <PageFallback /> }: { children: React.ReactNode; fallback?: React.ReactNode }) => (
  <Suspense fallback={fallback}>{children}</Suspense>
);

// T2.4: fail fast when the Clerk key is missing. The old `||` fallback
// silently booted a hardcoded dev instance, so a misconfigured deploy looked
// "working" against the wrong auth backend.
const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

if (!PUBLISHABLE_KEY) {
  throw new Error(
    "Missing VITE_CLERK_PUBLISHABLE_KEY — set it in .env (see .env.example). " +
      "Refusing to fall back to a hardcoded Clerk instance."
  );
}

/**
 * A route change should start at the top of the new page. Without this, tapping a link from
 * halfway down a long schedule drops you halfway down the next page — and on a link that
 * targets an element (`#main-content`), that target is respected instead.
 */
function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname, hash]);
  return null;
}

const PageWrapper = ({ children }: { children: React.ReactNode }) => (
  <motion.div
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -10 }}
    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
    className="w-full flex-grow flex flex-col"
  >
    {children}
  </motion.div>
);

// T2.3: reports Clerk client readiness up to the boot loading gate (App's
// splash lives above ClerkProvider, so it can't read Clerk hooks directly).
function ClerkReadyGate({ onReady }: { onReady: (v: boolean) => void }) {
  const { isLoaded } = useUser();
  useEffect(() => {
    if (isLoaded) onReady(true);
  }, [isLoaded, onReady]);
  return null;
}

export default function App() {
  const { isDarkMode } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const routeTransitionKey = /^\/(sign-in|sign-up)(?:\/|$)/.test(location.pathname)
    ? location.pathname.split("/").slice(0, 2).join("/")
    : location.pathname;
  // T2.3: the splash used to be a fixed 1.2s timer. It now gates on real
  // readiness — initial assets (fonts + window load) here, Clerk via
  // ClerkReadyGate — with a 300ms minimum so it can't flash open and a 3s
  // failsafe that force-reveals so a stalled asset can never trap anyone.
  const [assetsReady, setAssetsReady] = useState(false);
  const [clerkReady, setClerkReady] = useState(false);
  const loading = !(assetsReady && clerkReady);

  useEffect(() => {
    let cancelled = false;
    let minTimer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();
    const reveal = () => {
      if (!cancelled) {
        setAssetsReady(true);
        setClerkReady(true);
      }
    };
    const failsafe = setTimeout(reveal, 3000);

    const fontsReady: Promise<unknown> =
      "fonts" in document ? document.fonts.ready : Promise.resolve();
    const windowLoaded =
      document.readyState === "complete"
        ? Promise.resolve()
        : new Promise<void>((resolve) =>
            window.addEventListener("load", () => resolve(), { once: true })
          );

    Promise.all([fontsReady, windowLoaded]).then(() => {
      const minRemaining = Math.max(0, 300 - (Date.now() - startedAt));
      minTimer = setTimeout(() => {
        if (!cancelled) setAssetsReady(true);
      }, minRemaining);
    });

    return () => {
      cancelled = true;
      clearTimeout(failsafe);
      if (minTimer) clearTimeout(minTimer);
    };
  }, []);

  useEffect(() => {
    document.documentElement.className = isDarkMode ? "dark" : "light";
    document.body.className = isDarkMode ? "dark" : "light";
  }, [isDarkMode]);

  // T1.1: watch Supabase reachability for the community-offline banner
  useEffect(() => startBackendMonitor(), []);

  return (
    <div className="flex flex-col min-h-screen bg-falla-paper text-falla-ink font-sans transition-colors duration-300 selection:bg-falla-fire selection:text-falla-on-fire overflow-x-clip">
      <Toaster 
        position="top-center" 
        richColors 
        expand={true}
        gap={12}
        theme={isDarkMode ? 'dark' : 'light'}
        toastOptions={{
          className: "ink-border soft-shadow-lg font-sans font-bold !bg-falla-paper !text-falla-ink border-2",
          style: {
            borderRadius: '24px',
            padding: '16px 24px',
            border: '2.5px solid var(--falla-ink)',
          },
          actionButtonStyle: {
            backgroundColor: 'var(--falla-fire)',
            color: 'white',
            borderRadius: '12px',
            padding: '8px 16px',
            fontWeight: '900',
            textTransform: 'uppercase',
            letterSpacing: '0.1em',
            fontSize: '10px',
            border: '2px solid var(--falla-ink)',
            boxShadow: '2px 2px 0px 0px var(--falla-ink)',
          },
        }}
      />
      
      <AnimatePresence mode="wait">
        {loading && <LoadingScreen key="loading" />}
      </AnimatePresence>

      <ClerkProvider
        routerPush={(to: string) => navigate(to)}
        routerReplace={(to: string) => navigate(to, { replace: true })}
        publishableKey={PUBLISHABLE_KEY}
        appearance={{
          // The sign-in and sign-up pages render their own fields and buttons now, so this
          // only needs to theme the Clerk UI that is still embedded — the navbar's
          // <UserButton> and its popover. Text on the fire fill is dark, not white: white on
          // #FF7043 is only 2.74:1.
          baseTheme: neobrutalism,
          variables: {
            colorPrimary: "#FF7043",
            colorBackground: isDarkMode ? "#1A1A1A" : "#FAF7F2",
            colorText: isDarkMode ? "#FAF7F2" : "#1A1A1A",
            borderRadius: "16px",
          },
          elements: {
            card: `border-2 ${isDarkMode ? "border-[#FAF7F2]" : "border-[#1A1A1A]"} shadow-solid bg-falla-paper`,
            navbar: "hidden",
          },
        }}
      >
        <ScrollToTop />
        <SupabaseAuthBridge />
        <ClerkReadyGate onReady={setClerkReady} />
        {/* Before the navbar: the first Tab stop on every route. */}
        <SkipToContent />
        <AppNavbar />
        <CommunityOfflineBanner />

        {/* tabIndex={-1} lets the skip link move focus here; outline-none because a ring around
            the whole page is noise — the skip link that put focus here shows its own ring. */}
        <main id="main-content" tabIndex={-1} className="flex-grow flex flex-col relative focus:outline-none">
          <ErrorBoundary>
          <AnimatePresence mode="wait" initial={false}>
            <Routes location={location} key={routeTransitionKey}>
              <Route path="/" element={<PageWrapper><HomePage /></PageWrapper>} />
              <Route path="/map" element={<PageWrapper><RouteSuspense><MapPage /></RouteSuspense></PageWrapper>} />
              <Route path="/schedule" element={<PageWrapper><RouteSuspense><SchedulePage /></RouteSuspense></PageWrapper>} />
              <Route path="/archive" element={<PageWrapper><RouteSuspense><ArchivePage /></RouteSuspense></PageWrapper>} />
              <Route path="/contact" element={<PageWrapper><RouteSuspense><ContactPage /></RouteSuspense></PageWrapper>} />
              <Route path="/profile" element={<PageWrapper><RouteSuspense><UserProfile /></RouteSuspense></PageWrapper>} />
              <Route path="/sign-in/*" element={<PageWrapper><RouteSuspense fallback={<AuthRouteFallback />}><SignInPage /></RouteSuspense></PageWrapper>} />
              <Route path="/sign-up/*" element={<PageWrapper><RouteSuspense fallback={<AuthRouteFallback />}><SignUpPage /></RouteSuspense></PageWrapper>} />
              <Route path="/sso-callback" element={<PageWrapper><RouteSuspense fallback={<AuthRouteFallback />}><SsoCallback /></RouteSuspense></PageWrapper>} />
              <Route path="/dashboard" element={<PageWrapper><RouteSuspense><ModerationDashboard /></RouteSuspense></PageWrapper>} />
            </Routes>
          </AnimatePresence>
          </ErrorBoundary>
        </main>

        <MascletaCountdown />

        {location.pathname !== "/map" && (
          <footer className="w-full flex flex-col items-center justify-center py-12 px-6 border-t-2 border-falla-ink/5 mt-auto bg-falla-paper transition-colors duration-300">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-6 h-6 bg-falla-fire rounded-full ink-border" />
              <span className="font-display text-3xl tracking-widest text-falla-fire-ink">
                {SITE.brand.name}
              </span>
            </div>
            <p className="text-[10px] font-bold tracking-[0.3em] text-falla-ink/65 uppercase">
              {SITE.location.copyright}
            </p>
          </footer>
        )}
      </ClerkProvider>
    </div>
  );
}
