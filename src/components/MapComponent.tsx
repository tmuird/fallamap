import { useEffect, useRef, useState, useMemo, useCallback, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { useTheme } from "../context/ThemeContext";
import { useReducedMotion } from "framer-motion";
import { FallaDetails } from "./ui/FallaDetails";
import { supabase } from "@/lib/supabase";
import localFallas from "./fallas.json";
import { hubs as officialHubs } from "@/lib/eventData";
import { SITE } from "@/lib/siteConfig";
import { Drawer } from "vaul";
import { MagnifyingGlass, Target, CheckCircle, X, Star, Heart, CalendarBlank } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/utils/cn";
import { useUser } from "@clerk/react";
import { motion, AnimatePresence } from "framer-motion";
import { getHighlightSegments } from "@/lib/searchHighlight";

const MapboxAccessToken = import.meta.env.VITE_MAPBOX_ACCESS_TOKEN;

if (!MapboxAccessToken) {
  throw new Error("Missing Mapbox Access Token");
}

mapboxgl.accessToken = MapboxAccessToken;

interface POI {
  id?: string;
  number?: string;
  name: string;
  time?: string;
  is_burnt?: boolean;
  is_special?: boolean;
  is_hub?: boolean;
  description?: string;
  coordinates: {
    lng: number;
    lat: number;
  };
}

const MapComponent = () => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);

  // Camera moves follow the OS motion setting. A 2s `flyTo` is exactly the animation that
  // makes people motion-sick, so under `prefers-reduced-motion: reduce` the map jumps to the
  // same place instead. The flag is read through a ref so toggling the OS setting never
  // re-creates the callback and re-triggers an effect that moves the camera again.
  const prefersReducedMotion = useReducedMotion();
  const reducedMotionRef = useRef(prefersReducedMotion);
  useEffect(() => {
    reducedMotionRef.current = prefersReducedMotion;
  }, [prefersReducedMotion]);

  const moveCamera = useCallback(
    (options: {
      center?: [number, number];
      zoom?: number;
      pitch?: number;
      duration?: number;
      essential?: boolean;
    }) => {
      const map = mapRef.current;
      if (!map) return;
      if (reducedMotionRef.current) {
        // jumpTo takes no duration: drop it rather than pass a no-op.
        // `essential` is a flyTo-only flag; jumpTo does not animate, so there is nothing to
        // exempt from the reduced-motion rule.
        map.jumpTo({
          center: options.center,
          zoom: options.zoom,
          pitch: options.pitch,
        });
      } else {
        map.flyTo(options);
      }
    },
    []
  );
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<{ [key: string]: mapboxgl.Marker }>({});
  const markerElsRef = useRef<{ [key: string]: HTMLDivElement }>({});
  const userMarkerRef = useRef<mapboxgl.Marker | null>(null);
  
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useUser();

  const { isDarkMode } = useTheme();
  
  // Seeded from the bundled dataset so markers paint on the first frame. The DB read below only
  // overlays it: supabase-js retries failed reads with backoff (~8s against a dead host), and
  // waiting on it left the map showing hubs only until the retries gave up.
  const [fallasData, setFallasData] = useState<POI[]>(localFallas as POI[]);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<'all' | 'visited' | 'special' | 'liked' | 'events'>('all');
  const [visitedNumbers, setVisitedNumbers] = useState<string[]>([]);
  const [likedNumbers, setLikedNumbers] = useState<string[]>([]);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  // Same contract as the schedule drawer: capture what had focus, move focus into the
  // monument sheet, and hand focus back on close (Radix otherwise drops it on <body>).
  const drawerContentRef = useRef<HTMLDivElement | null>(null);
  const drawerTriggerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (isDrawerOpen) {
      const previous = document.activeElement;
      drawerTriggerRef.current =
        previous instanceof HTMLElement && previous !== document.body ? previous : null;
      // Focus the container itself, not its first control: the gallery's "Previous" arrow
      // happened to be first, which announced a scroll button before the monument's name.
      const frame = requestAnimationFrame(() => drawerContentRef.current?.focus());
      return () => cancelAnimationFrame(frame);
    }
    const trigger = drawerTriggerRef.current;
    if (trigger?.isConnected) trigger.focus();
    drawerTriggerRef.current = null;
  }, [isDrawerOpen]);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  // Which result the keyboard is on. Focus stays in the input (the ARIA combobox pattern), so
  // you can keep typing while arrowing through the list — previously ArrowDown moved DOM focus
  // into the result buttons and typing stopped dead.
  const [activeOptionIndex, setActiveOptionIndex] = useState(-1);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const autocompleteRef = useRef<HTMLDivElement | null>(null);
  const [mapUnavailable, setMapUnavailable] = useState(false);

  // 1. Initial Load
  useEffect(() => {
    const fetchData = async () => {
      try {
        const { data: fallas } = await supabase.from("fallas").select("*").order("number");
        // Prefer live DB rows, overlaid per `number` onto the local dataset so
        // fields a DB row lacks (or predates) fall back to local values instead of
        // being silently dropped (AUDIT §3).
        if (!fallas || fallas.length === 0) return;
        const localByNumber = new Map(localFallas.map(f => [f.number, f]));
        setFallasData(fallas.map(row => ({ ...(localByNumber.get(row.number) || {}), ...row })) as POI[]);
      } catch {
        // Keep the bundled dataset already on screen.
      }
    };
    fetchData();
  }, []);

  useEffect(() => {
    return () => {
      setIsDrawerOpen(false);
      // Force remove any body classes or attributes left by Vaul/Radix
      document.body.style.pointerEvents = "";
      document.body.style.overflow = "";
    };
  }, []);

  const allPOIs = useMemo(() => {
    const hubs: POI[] = officialHubs.map(h => ({ ...h, is_hub: true }));
    // `number` is a string (e.g. "1".."375"); a plain string sort put "10"
    // before "2". Sort monuments numerically so search results, Next/Prev
    // cycling and the filtered list follow the real falla numbering, with
    // hubs (no `number`) kept after.
    const sortedFallas = [...fallasData].sort((a, b) => {
      const an = parseInt(a.number ?? "", 10);
      const bn = parseInt(b.number ?? "", 10);
      if (Number.isNaN(an) || Number.isNaN(bn)) return 0;
      return an - bn;
    });
    return [...sortedFallas, ...hubs];
  }, [fallasData]);

  // 2. Interaction Sync
  const refreshInteractions = useCallback(async () => {
    const localV = JSON.parse(localStorage.getItem("visited_fallas") || "[]");
    const localL = JSON.parse(localStorage.getItem("liked_fallas") || "[]");
    setVisitedNumbers(localV);
    setLikedNumbers(localL);

    if (user) {
      try {
        const { data } = await supabase
          .from("user_interactions")
          .select("type, fallas(number), hubs(id)")
          .eq("user_id", user.id);
        
        if (data) {
          // Interaction targets are monuments (join → `number`) or hubs (join →
          // `id`); hub rows have no `fallas` join, so mapping only `fallas?.number`
          // dropped them and the localStorage rewrite below erased hub likes/visits
          // on every sync (T1.7).
          type InteractionRow = { type: string; fallas: { number: string } | null; hubs: { id: string } | null };
          const key = (i: InteractionRow) => i.fallas?.number ?? i.hubs?.id ?? null;
          const rows = data as unknown as InteractionRow[];
          const visited = rows.filter(i => i.type === 'visited').map(key).filter((v): v is string => Boolean(v));
          const liked = rows.filter(i => i.type === 'like').map(key).filter((v): v is string => Boolean(v));
          setVisitedNumbers(visited);
          setLikedNumbers(liked);
          localStorage.setItem("visited_fallas", JSON.stringify(visited));
          localStorage.setItem("liked_fallas", JSON.stringify(liked));
        }
      } catch {
        console.warn("DB interaction sync failed");
      }
    }
  }, [user]);

  useEffect(() => {
    refreshInteractions();
  }, [refreshInteractions]);

  // 3. Initialize Map
  useEffect(() => {
    if (mapUnavailable) return;
    if (!mapContainerRef.current) return;

    // WebGL gate: without it (headless browsers, VMs, locked-down devices)
    // map construction throws and used to white-screen the whole app (AUDIT §1).
    if (!mapboxgl.supported()) {
      setMapUnavailable(true);
      return;
    }

    let map: mapboxgl.Map;
    try {
      map = new mapboxgl.Map({
        container: mapContainerRef.current,
        style: isDarkMode ? "mapbox://styles/mapbox/dark-v11" : "mapbox://styles/mapbox/light-v11",
        center: [-0.37739, 39.46975],
        zoom: 13,
        pitch: 45,
      });
    } catch (err) {
      console.warn("Map initialisation failed:", err);
      setMapUnavailable(true);
      return;
    }

    mapRef.current = map;

    // Keep the canvas the same size as its container. The container's height changes when the
    // offline banner appears or disappears (it publishes --banner-h, which --content-top adds
    // to the navbar), and Mapbox only listens for *window* resizes by default — a stale canvas
    // is what leaves a strip of empty container at the bottom of the map.
    const resizeObserver = new ResizeObserver(() => map.resize());
    if (mapContainerRef.current) resizeObserver.observe(mapContainerRef.current);

    map.on('load', () => {
      // Add 3D buildings layer (only if composite source is available)
      try {
        const layers = map.getStyle().layers;
        const labelLayerId = layers?.find(
          (layer) => layer.type === 'symbol' && layer.layout?.['text-field']
        )?.id;

        if (map.getSource('composite')) {
          map.addLayer(
            {
              'id': 'add-3d-buildings',
              'source': 'composite',
              'source-layer': 'building',
              'filter': ['==', 'extrude', 'true'],
              'type': 'fill-extrusion',
              'minzoom': 15,
              'paint': {
                'fill-extrusion-color': '#aaa',
                'fill-extrusion-height': [
                  'interpolate',
                  ['linear'],
                  ['zoom'],
                  15,
                  0,
                  15.05,
                  ['get', 'height']
                ],
                'fill-extrusion-base': [
                  'interpolate',
                  ['linear'],
                  ['zoom'],
                  15,
                  0,
                  15.05,
                  ['get', 'min_height']
                ],
                'fill-extrusion-opacity': 0.6
              }
            },
            labelLayerId
          );
        }
      } catch {
        // 3D buildings unavailable on this map style
      }
    });

    const updateMarkerScale = () => {
      const zoom = map.getZoom();
      // Base zoom 14 = scale 1.0
      // Zoom 10 = scale 0.4
      // Zoom 18 = scale 1.2
      let scale = 1.0;
      if (zoom <= 14) {
        // More aggressive shrinking at lower zooms to prevent overlap
        scale = Math.max(0.35, 1 - (14 - zoom) * 0.15);
      } else {
        scale = Math.min(1.2, 1 + (zoom - 14) * 0.05);
      }
      mapContainerRef.current?.style.setProperty('--marker-scale', scale.toString());
      
      // Landmark (Hub) specific scale adjustment
      let hubScale = scale;
      if (zoom < 12) {
        hubScale = scale * 0.8; // Shrink hubs even more at very low zoom
      }
      mapContainerRef.current?.style.setProperty('--hub-scale', hubScale.toString());
    };

    map.on('zoom', updateMarkerScale);
    updateMarkerScale(); // Initial call

    // Single cleanup path regardless of whether geolocation is available —
    // previously this branched into two near-identical return functions
    // (one with clearWatch, one without), which risked drifting out of sync
    // whenever the shared marker-cleanup logic changed (T3.6).
    let watchId: number | null = null;

    if ("geolocation" in navigator) {
      const el = document.createElement('div');
      el.className = 'user-location-marker';
      el.innerHTML = `
        <div class="relative w-8 h-8">
          <div class="absolute inset-0 bg-[#007AFF]/20 rounded-full animate-ping"></div>
          <div class="relative w-full h-full bg-[#007AFF] rounded-full border-2 border-white shadow-solid-sm flex items-center justify-center">
            <svg viewBox="0 0 256 256" class="w-5 h-5 text-white" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
              <path d="M232,104c0,0-24-16-48-16s-48,16-48,16s-4-16-8-16s-8,16-8,16s-24-16-48-16s-48,16-48,16s0,48,48,64s48,0,48,0s4,12,8,12s8-12,8-12s0,12,48,0S232,104,232,104z"/>
            </svg>
          </div>
        </div>
      `;

      let initialZoomDone = false;

      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const { longitude, latitude } = pos.coords;
          // Only create the dot once we hold a real position — building it at
          // [0, 0] upfront parked it at Null Island whenever geolocation was
          // denied or slow (T3.7).
          if (!userMarkerRef.current) {
            userMarkerRef.current = new mapboxgl.Marker(el)
              .setLngLat([longitude, latitude])
              .addTo(map);
          } else {
            userMarkerRef.current.setLngLat([longitude, latitude]);
          }

          if (!initialZoomDone) {
            moveCamera({
              center: [longitude, latitude],
              zoom: 15,
              duration: 2000,
              essential: true
            });
            initialZoomDone = true;
          }
        },
        (err) => console.error("Geolocation error:", err),
        { enableHighAccuracy: true }
      );
    }

    return () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      resizeObserver.disconnect();
      Object.values(markersRef.current).forEach(m => m.remove());
      markersRef.current = {};
      markerElsRef.current = {};
      map.remove();
    };
    // moveCamera is a stable useCallback([]), so listing it cannot re-run this effect.
  }, [isDarkMode, mapUnavailable, moveCamera]);

  // 4. Reactive Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || allPOIs.length === 0) return;

    allPOIs.forEach((poi) => {
      const key = poi.number || poi.id || poi.name;
      let marker = markersRef.current[key];
      let el = markerElsRef.current[key];

      if (!marker) {
        el = document.createElement("div");
        el.className = poi.is_hub ? 'marker hub' : 'marker';
        
        if (poi.is_hub) {
          el.innerHTML = `<div class="hub-icon"><svg viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg"><path d="M128,16a88.1,88.1,0,0,0-88,88c0,75.3,80,132.17,83.41,134.55a8,8,0,0,0,9.18,0C136,236.17,216,179.3,216,104A88.1,88.1,0,0,0,128,16Zm0,56a32,32,0,1,1-32,32A32,32,0,0,1,128,72Z" fill="white"/></svg></div>`;
        }

        // A marker is a control, not decoration. It was a bare <div> with a click listener,
        // so a keyboard user could not reach a single monument on the map and a screen reader
        // did not know the markers existed. Now it is a named button in the tab order, and
        // Enter/Space do exactly what a tap does.
        const openDetails = () => {
          if (poi.number) {
            setSearchParams({ falla: poi.number }, { replace: true });
          } else {
            setSearchParams({ hub: poi.id as string }, { replace: true });
          }
        };

        el.setAttribute("role", "button");
        el.setAttribute("tabindex", "0");
        el.setAttribute(
          "aria-label",
          poi.is_hub
            ? `${poi.name} — official event location, open details`
            : `Monument ${poi.number ? `#${poi.number} ` : ""}${poi.name} — open details`
        );
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          openDetails();
        });
        el.addEventListener("keydown", (event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          // Space scrolls the page by default; a focused button must not do that.
          event.preventDefault();
          event.stopPropagation();
          openDetails();
        });

        marker = new mapboxgl.Marker(el)
          .setLngLat([poi.coordinates.lng, poi.coordinates.lat])
          .addTo(map);
        
        markersRef.current[key] = marker;
        markerElsRef.current[key] = el;
      }

      if (!poi.is_hub) {
        el.classList.toggle('visited', visitedNumbers.includes(poi.number || ""));
        el.classList.toggle('liked', likedNumbers.includes(poi.number || ""));
        el.classList.toggle('burnt', !!poi.is_burnt);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setSearchParams is only captured by marker click-listener closures; adding it would re-create every marker whenever the search params identity changes (drawer open/close), which is the known map/drawer war zone.
  }, [allPOIs, isDarkMode, visitedNumbers, likedNumbers]);

  const selectedPOI = useMemo(() => {
    const fallaNum = searchParams.get("falla");
    const hubId = searchParams.get("hub");
    if (fallaNum) return allPOIs.find(p => p.number === fallaNum) || null;
    if (hubId) return allPOIs.find(p => p.id === hubId) || null;
    return null;
  }, [searchParams, allPOIs]);

  useEffect(() => {
    if (selectedPOI) {
      setIsDrawerOpen(true);
      moveCamera({
        center: [selectedPOI.coordinates.lng, selectedPOI.coordinates.lat],
        zoom: 16,
        pitch: 60,
        duration: 2000,
        essential: true
      });
    } else {
      setIsDrawerOpen(false);
    }
  }, [selectedPOI, moveCamera]);

  const handleDrawerClose = () => {
    setSearchParams({}, { replace: true });
  };

  const filteredPOIs = useMemo(() => {
    return allPOIs.filter(p => {
      const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) || (p.number && p.number.includes(searchQuery));
      if (filterMode === 'visited') return matchesSearch && !p.is_hub && visitedNumbers.includes(p.number || "");
      if (filterMode === 'special') return matchesSearch && !p.is_hub && p.is_special;
      if (filterMode === 'liked') return matchesSearch && !p.is_hub && likedNumbers.includes(p.number || "");
      if (filterMode === 'events') return matchesSearch && p.is_hub;
      return matchesSearch;
    });
  }, [allPOIs, searchQuery, filterMode, visitedNumbers, likedNumbers]);

  const autocompleteResults = useMemo(() => {
    if (!searchQuery || searchQuery.length < 2) return [];
    return allPOIs
      .filter(p => p.name.toLowerCase().includes(searchQuery.toLowerCase()) || (p.number && p.number.includes(searchQuery)))
      .slice(0, 5);
  }, [searchQuery, allPOIs]);

  useEffect(() => {
    Object.entries(markersRef.current).forEach(([key, marker]) => {
      const isVisible = filteredPOIs.some(p => (p.number || p.id || p.name) === key);
      marker.getElement().style.display = isVisible ? 'block' : 'none';
    });
  }, [filteredPOIs]);

  const handleGeolocateUser = () => {
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition((pos) => {
        moveCamera({
          center: [pos.coords.longitude, pos.coords.latitude],
          zoom: 15,
          essential: true
        });
      });
    }
  };

  // A new query means a new list: nothing is active until the keyboard says so.
  useEffect(() => {
    setActiveOptionIndex(-1);
  }, [searchQuery]);

  // Keep the highlighted row in view as the keyboard moves through a long list.
  useEffect(() => {
    if (activeOptionIndex < 0) return;
    document
      .getElementById(`map-search-option-${activeOptionIndex}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeOptionIndex]);

  const handleAutocompleteClick = (poi: POI) => {
    setSearchQuery("");
    if (poi.number) {
      setSearchParams({ falla: poi.number }, { replace: true });
    } else {
      setSearchParams({ hub: poi.id as string }, { replace: true });
    }
    setIsSearchFocused(false);
  };

  return (
    <div 
      className="w-full h-full relative font-sans overflow-hidden transition-colors duration-500"
      data-drawer-open={isDrawerOpen}
    >
      {/* The map is a full-bleed canvas with no readable page title, so the route had no h1
          at all. Screen-reader users navigating by heading had nothing to land on. */}
      <h1 className="sr-only">{SITE.nav.map} — {SITE.brand.name}</h1>
      {mapUnavailable ? (
        <div className="w-full h-full z-0 flex items-center justify-center bg-falla-paper dark:bg-zinc-950 p-6">
          <div className="max-w-md w-full bg-falla-paper dark:bg-zinc-900 border-2 border-falla-ink dark:border-white/80 rounded-[2rem] shadow-solid p-8 flex flex-col items-center gap-4 text-center">
            <div className="w-12 h-12 bg-falla-fire rounded-full ink-border" />
            <h2 className="font-display text-xl uppercase tracking-widest text-falla-ink dark:text-white">
              Map unavailable
            </h2>
            <p className="text-sm font-bold text-falla-ink/65 dark:text-white/60 leading-relaxed">
              The interactive map needs WebGL, which this browser or device has
              disabled. You can still search monuments and events above.
            </p>
          </div>
        </div>
      ) : (
        <div ref={mapContainerRef} className="w-full h-full z-0" />
      )}
      
      <div 
        className="absolute left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-lg z-[100] pointer-events-none flex flex-col"
        style={{ top: 'calc(2.5rem + env(safe-area-inset-top, 0px))' }}
      >
        <motion.div 
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className={cn(
            "glass pointer-events-auto transition-all duration-300 overflow-hidden flex flex-col md:mt-12",
            "rounded-[2rem] md:rounded-[2.5rem]"
          )}
        >
          <div className="p-2 md:p-3 flex flex-col gap-2 md:gap-3 shrink-0 z-20 bg-transparent">
            <div className="flex items-center gap-2 md:gap-3 h-11 md:h-12">
              <div className="flex-1 flex items-center relative text-falla-ink glass-inset rounded-[1.25rem] border border-transparent focus-within:border-falla-fire/30 transition-all px-3 md:px-4 h-full overflow-hidden">
                <MagnifyingGlass size={18} weight="bold" className="opacity-30 shrink-0 md:size-[22px]" />
                <input
                  ref={searchInputRef}
                  placeholder="Find a monument or event..."
                  value={searchQuery}
                  onFocus={() => setIsSearchFocused(true)}
                  onBlur={(event) => {
                    const nextTarget = event.relatedTarget;
                    if (nextTarget instanceof Node && autocompleteRef.current?.contains(nextTarget)) return;
                    setIsSearchFocused(false);
                  }}
                  onKeyDown={(event) => {
                    const last = autocompleteResults.length - 1;
                    if (event.key === "ArrowDown" && last >= 0) {
                      event.preventDefault();
                      setActiveOptionIndex((index) => Math.min(index + 1, last));
                    } else if (event.key === "ArrowUp" && last >= 0) {
                      event.preventDefault();
                      setActiveOptionIndex((index) => Math.max(index - 1, -1));
                    } else if (event.key === "Enter" && activeOptionIndex >= 0) {
                      const chosen = autocompleteResults[activeOptionIndex];
                      if (chosen) {
                        event.preventDefault();
                        handleAutocompleteClick(chosen);
                      }
                    } else if (event.key === "Escape") {
                      event.preventDefault();
                      setIsSearchFocused(false);
                      setActiveOptionIndex(-1);
                    }
                  }}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search monuments and events"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-controls="map-search-listbox"
                  aria-activedescendant={
                    activeOptionIndex >= 0 ? `map-search-option-${activeOptionIndex}` : undefined
                  }
                  autoComplete="off"
                  aria-expanded={isSearchFocused && autocompleteResults.length > 0}
                  className="flex-1 bg-transparent px-2 md:px-3 font-bold text-xs md:text-sm outline-none placeholder:text-falla-ink/65 text-falla-ink h-full min-w-0"
                />
                {/* Announced while typing: screen-reader users get the result count without
                    having to leave the field. */}
                <span role="status" aria-live="polite" className="sr-only">
                  {searchQuery.length >= 2
                    ? `${autocompleteResults.length} result${autocompleteResults.length === 1 ? "" : "s"} for ${searchQuery}`
                    : ""}
                </span>
                <AnimatePresence>
                  {searchQuery && (
                    <motion.button
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      onClick={() => setSearchQuery("")}
                      className="w-6 h-6 md:w-7 md:h-7 flex items-center justify-center bg-falla-ink/10 hover:bg-falla-ink/20 rounded-full transition-colors shrink-0 mr-[-2px]"
                    >
                      <X size={14} weight="bold" />
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
              <Button 
                isIconOnly 
                variant="ghost" 
                aria-label="Find my location"
                title="Find my location"
                onClick={handleGeolocateUser} 
                className="h-11 w-11 md:h-12 md:w-12 rounded-[1.25rem] text-falla-ink glass transition-all shrink-0 active:scale-95"
              >
                <Target size={22} weight="bold" />
              </Button>
            </div>

            <div className="flex items-center justify-between px-1 pb-1 pt-2 md:pt-3 relative">
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[80%] h-[1px] bg-falla-ink/10 dark:bg-white/10" />
              <div className="flex gap-1.5 md:gap-2 justify-start sm:justify-center w-full overflow-x-auto scrollbar-hide">
                {([
                  { id: 'all', label: 'All' },
                  { id: 'events', label: 'Events', icon: <CalendarBlank size={12} weight="fill" /> },
                  { id: 'special', label: 'Special', icon: <Star size={12} weight="fill" /> },
                  { id: 'liked', label: 'Liked', icon: <Heart size={12} weight="fill" /> },
                  { id: 'visited', label: 'Visited', icon: <CheckCircle size={12} weight="fill" /> }
                ] as { id: typeof filterMode; label: string; icon?: ReactNode }[])
                  // Data-driven: the "Special" filter only exists when the dataset
                  // (local JSON or DB) actually flags monuments — with none it would
                  // just show "0 of 85" forever (AUDIT §3).
                  .filter((mode) => mode.id !== 'special' || allPOIs.some(p => p.is_special))
                  .map((mode) => (
                  <Button 
                    key={mode.id}
                    size="sm" 
                    variant={filterMode === mode.id ? 'default' : 'ghost'} 
                    onClick={() => setFilterMode(mode.id)}
                    startContent={mode.icon}
                    className={cn(
                      "h-11 sm:h-9 rounded-full px-3 md:px-4 text-[9px] md:text-[11px] font-black uppercase transition-all shrink-0 active:scale-95", 
                      filterMode === mode.id ? "bg-falla-fire text-falla-on-fire shadow-none border-falla-fire" : "text-falla-ink/65 hover:bg-falla-ink/5"
                    )}
                  >
                    {mode.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          {isSearchFocused && autocompleteResults.length > 0 && (
              <motion.div
                ref={autocompleteRef}
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                className="relative z-10 bg-transparent"
              >
                <div
                  id="map-search-listbox"
                  role="listbox"
                  aria-label="Search results"
                  className="flex flex-col max-h-[40vh] overflow-y-auto scrollbar-hide py-2"
                >
                  {autocompleteResults.map((result, index) => {
                    const segments = getHighlightSegments(result.name, searchQuery);
                    const key = result.number || result.id || result.name;
                    const isActive = index === activeOptionIndex;

                    return (
                      <div
                        key={key}
                        id={`map-search-option-${index}`}
                        role="option"
                        aria-selected={isActive}
                        // The input keeps DOM focus, so these rows are deliberately not
                        // focusable; the pointer only ever moves the highlight.
                        onPointerDown={(event) => event.preventDefault()}
                        onMouseEnter={() => setActiveOptionIndex(index)}
                        onClick={() => handleAutocompleteClick(result)}
                        className={cn(
                          "w-full px-6 py-3 md:py-4 flex items-center justify-between transition-all group relative cursor-pointer active:scale-[0.98] gap-4",
                          isActive ? "bg-falla-ink/5 dark:bg-white/5" : "hover:bg-falla-ink/5 dark:hover:bg-white/5"
                        )}
                      >
                        <div className="flex items-center gap-4 min-w-0 flex-1">
                          <div className="w-10 h-10 rounded-xl bg-falla-ink/5 dark:bg-white/5 flex items-center justify-center font-display text-lg text-falla-fire-ink group-hover:scale-110 transition-all shrink-0">
                            {result.is_hub ? <CalendarBlank size={20} weight="bold" /> : `#${result.number}`}
                          </div>
                          <div className="text-left overflow-hidden flex-1">
                            <p className="font-bold text-sm text-falla-ink leading-none mb-1 truncate transition-colors">
                              {segments.map(({ text, highlighted }, i) =>
                                highlighted
                                  ? <span key={i} className="text-falla-fire-ink">{text}</span>
                                  : <span key={i} className="opacity-80 group-hover:opacity-100">{text}</span>
                              )}
                            </p>
                            <p className="text-[10px] font-black uppercase text-falla-ink/65 tracking-widest truncate">
                              {result.is_hub ? 'Official Event Location' : result.is_special ? 'Special Section' : 'Monument'}
                            </p>
                          </div>
                        </div>
                        <div className="w-8 flex justify-end shrink-0">
                          {result.number && visitedNumbers.includes(result.number) && (
                            <CheckCircle size={20} weight="fill" className="text-falla-sage drop-shadow-sm" />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
              )}
        </motion.div>
      </div>

      <Drawer.Root open={isDrawerOpen} onOpenChange={(open) => !open && handleDrawerClose()} autoFocus={false}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 bg-black/40 backdrop-blur-[4px] drawer-overlay" />
          <Drawer.Content
            ref={drawerContentRef}
            tabIndex={-1}
            className="bg-transparent flex flex-col fixed bottom-0 left-0 right-0 outline-none items-center justify-center pointer-events-none md:p-8 h-[100dvh] drawer-content"
          >
            <Drawer.Title className="sr-only">POI Details</Drawer.Title>
            <Drawer.Description className="sr-only">Details, photos and community notes for the selected place.</Drawer.Description>
            <div className="mx-auto w-12 h-1.5 flex-shrink-0 rounded-full bg-falla-ink/10 my-4 md:hidden pointer-events-auto" />
            
            <motion.div 
              layoutId="poi-card"
              className="w-full h-full md:max-w-5xl bg-falla-paper rounded-t-[3rem] md:rounded-[3rem] border-x-2 border-t-2 md:border-2 border-falla-ink shadow-solid flex flex-col overflow-hidden pointer-events-auto relative"
            >
              {selectedPOI && (
                <div className="flex-1 overflow-hidden">
                  <FallaDetails
                    key={(selectedPOI.number || selectedPOI.id || selectedPOI.name) as string}
                    falla={selectedPOI}
                    onNext={() => {
                      const idx = allPOIs.findIndex(p => (p.number || p.id) === (selectedPOI.number || selectedPOI.id));
                      const next = allPOIs[(idx + 1) % allPOIs.length];
                      if (next.number) setSearchParams({ falla: next.number }, { replace: true });
                      else setSearchParams({ hub: next.id as string }, { replace: true });
                    }}
                    onPrev={() => {
                      const idx = allPOIs.findIndex(p => (p.number || p.id) === (selectedPOI.number || selectedPOI.id));
                      const prev = allPOIs[(idx - 1 + allPOIs.length) % allPOIs.length];
                      if (prev.number) setSearchParams({ falla: prev.number }, { replace: true });
                      else setSearchParams({ hub: prev.id as string }, { replace: true });
                    }}
                    onClose={handleDrawerClose}
                    onInteraction={refreshInteractions}
                  />
                </div>
              )}
            </motion.div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </div>
  );
};

export default MapComponent;
