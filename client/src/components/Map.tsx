/// <reference types="@types/google.maps" />

import { useEffect, useRef, useState } from "react";
import { MapPinned, ShieldAlert } from "lucide-react";
import { usePersistFn } from "@/hooks/usePersistFn";
import { cn } from "@/lib/utils";

declare global {
  interface Window {
    google?: typeof google;
  }
}

const SCRIPT_ID = "hrb-google-maps-script";
const BROWSER_KEY = import.meta.env.VITE_GOOGLE_MAPS_BROWSER_KEY?.trim();
const MAP_ID = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim();
const GOOGLE_BROWSER_KEY = /^AIza[0-9A-Za-z_-]{35}$/;
let loaderPromise: Promise<void> | null = null;

export function isValidGoogleMapsBrowserKey(value: string | null | undefined): boolean {
  return GOOGLE_BROWSER_KEY.test(value?.trim() ?? "");
}

function loadGoogleMaps(): Promise<void> {
  if (window.google?.maps?.Map) return Promise.resolve();
  if (!BROWSER_KEY) return Promise.reject(new Error("MAPS_NOT_CONFIGURED"));
  if (!isValidGoogleMapsBrowserKey(BROWSER_KEY)) {
    return Promise.reject(new Error("MAPS_INVALID_CONFIGURATION"));
  }
  if (loaderPromise) return loaderPromise;

  loaderPromise = new Promise<void>((resolve, reject) => {
    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("MAPS_LOAD_FAILED")), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.async = true;
    script.defer = true;
    script.referrerPolicy = "strict-origin-when-cross-origin";
    script.src =
      `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(BROWSER_KEY)}` +
      "&v=weekly&libraries=marker,places,geometry&language=ar&region=SA&auth_referrer_policy=origin";
    script.onload = () => {
      if (window.google?.maps?.Map) resolve();
      else reject(new Error("MAPS_RUNTIME_UNAVAILABLE"));
    };
    script.onerror = () => reject(new Error("MAPS_LOAD_FAILED"));
    document.head.appendChild(script);
  }).catch(error => {
    loaderPromise = null;
    throw error;
  });

  return loaderPromise;
}

interface MapViewProps {
  className?: string;
  initialCenter?: google.maps.LatLngLiteral;
  initialZoom?: number;
  onMapReady?: (map: google.maps.Map) => void;
}

type MapStatus = "loading" | "ready" | "not_configured" | "invalid_config" | "failed";

export function MapView({
  className,
  initialCenter = { lat: 24.7136, lng: 46.6753 },
  initialZoom = 11,
  onMapReady,
}: MapViewProps) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const [status, setStatus] = useState<MapStatus>("loading");

  const init = usePersistFn(async () => {
    try {
      await loadGoogleMaps();
      if (!mapContainer.current || !window.google?.maps) return;

      const options: google.maps.MapOptions = {
        zoom: initialZoom,
        center: initialCenter,
        mapTypeControl: true,
        fullscreenControl: true,
        zoomControl: true,
        streetViewControl: false,
        clickableIcons: false,
        gestureHandling: "cooperative",
        ...(MAP_ID ? { mapId: MAP_ID } : {}),
      };
      map.current = new window.google.maps.Map(mapContainer.current, options);
      setStatus("ready");
      onMapReady?.(map.current);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "";
      setStatus(
        reason === "MAPS_NOT_CONFIGURED"
          ? "not_configured"
          : reason === "MAPS_INVALID_CONFIGURATION"
            ? "invalid_config"
            : "failed",
      );
    }
  });

  useEffect(() => {
    void init();
  }, [init]);

  const title =
    status === "loading"
      ? "جاري تحميل الخريطة الآمنة"
      : status === "not_configured"
        ? "خدمة الخرائط غير مهيأة بعد"
        : status === "invalid_config"
          ? "إعداد خرائط Google موجود لكنه غير صالح"
          : "تعذر تحميل الخريطة";

  const detail =
    status === "invalid_config"
      ? "يجب أن يحتوي Build على Google Maps Browser API Key صالح ومقيّد لنطاق HRB. لم يتم إرسال القيمة غير الصالحة إلى Google."
      : "لا يتم طلب موقع المستخدم تلقائيًا، ولا تُرسل إحداثيات دقيقة قبل تفعيل المؤسسة والحصول على موافقة المستخدم للغرض المحدد.";

  return (
    <div className={cn("relative h-[500px] w-full overflow-hidden rounded-xl bg-muted", className)}>
      <div ref={mapContainer} className="h-full w-full" aria-label="خريطة Google لمنصة HRB" />
      {status !== "ready" && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/95 p-6 text-center" dir="rtl" role="status">
          <div className="max-w-md space-y-3">
            {status === "loading" ? (
              <MapPinned className="mx-auto h-9 w-9 animate-pulse text-primary" aria-hidden="true" />
            ) : (
              <ShieldAlert className="mx-auto h-9 w-9 text-amber-500" aria-hidden="true" />
            )}
            <p className="font-semibold">{title}</p>
            <p className="text-sm leading-6 text-muted-foreground">{detail}</p>
          </div>
        </div>
      )}
    </div>
  );
}
