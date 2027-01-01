/// <reference types="@types/google.maps" />

import { useEffect, useRef, useState } from "react";
import { MapPinned, RefreshCw, ShieldAlert } from "lucide-react";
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

/**
 * Failure taxonomy for the browser map. Each value corresponds to a distinct
 * operator action, which is why they are never collapsed into one generic
 * error:
 *
 *   MAPS_NOT_CONFIGURED      the build had no browser key, so no loader exists
 *   MAPS_INVALID_CONFIGURATION a key was compiled in but is not a Google key
 *   MAPS_LOAD_FAILED         the script request itself failed (network / CSP)
 *   MAPS_REJECTED            Google refused the key (referrer, billing, quota)
 *   MAPS_RUNTIME_UNAVAILABLE the script loaded but the Map constructor is absent
 */
export type MapFailure =
  | "MAPS_NOT_CONFIGURED"
  | "MAPS_INVALID_CONFIGURATION"
  | "MAPS_LOAD_FAILED"
  | "MAPS_REJECTED"
  | "MAPS_RUNTIME_UNAVAILABLE";

/** True when a browser key was compiled into this build. */
export const mapsBrowserKeyPresent = Boolean(BROWSER_KEY);

/**
 * A Google browser key has a fixed shape. Checking it before the request means a
 * mistyped or label-pasted value is reported precisely instead of being sent to
 * Google and returning as a generic rejection.
 */
const GOOGLE_BROWSER_KEY = /^AIza[0-9A-Za-z_-]{35}$/;

export function isValidGoogleMapsBrowserKey(value: string | null | undefined): boolean {
  return GOOGLE_BROWSER_KEY.test(value?.trim() ?? "");
}

let loaderPromise: Promise<void> | null = null;

/**
 * Google reports authentication problems (invalid key, unauthorized referrer,
 * billing disabled) by invoking a global callback rather than failing the
 * script request. Capturing it is the only way to distinguish "key rejected"
 * from "network failure", so the surfaced message matches the real cause.
 */
let authFailureObserved = false;
let authHookInstalled = false;
const rejectedListeners = new Set<() => void>();

function installAuthFailureHook() {
  if (authHookInstalled) return;
  const globalScope = window as unknown as { gm_authFailure?: () => void };
  const existing = globalScope.gm_authFailure;
  globalScope.gm_authFailure = () => {
    authFailureObserved = true;
    // Authorization can fail after the map constructor has already returned.
    rejectedListeners.forEach(listener => listener());
    existing?.();
  };
  authHookInstalled = true;
}

export function loadGoogleMaps(): Promise<void> {
  if (!BROWSER_KEY) return Promise.reject(new Error("MAPS_NOT_CONFIGURED"));
  if (!isValidGoogleMapsBrowserKey(BROWSER_KEY)) {
    return Promise.reject(new Error("MAPS_INVALID_CONFIGURATION"));
  }
  if (authFailureObserved) return Promise.reject(new Error("MAPS_REJECTED"));
  if (loaderPromise) return loaderPromise;

  installAuthFailureHook();
  if (window.google?.maps?.Map) return Promise.resolve();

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
      if (!window.google?.maps?.Map) return reject(new Error("MAPS_RUNTIME_UNAVAILABLE"));
      // The auth callback fires shortly after load, so give it one turn of the
      // event loop before declaring success.
      window.setTimeout(() => {
        if (authFailureObserved) reject(new Error("MAPS_REJECTED"));
        else resolve();
      }, 0);
    };
    script.onerror = () => reject(new Error("MAPS_LOAD_FAILED"));
    document.head.appendChild(script);
  }).catch(error => {
    // A failed script has already fired its error event. Do not let a retry
    // wait forever on an element that cannot fire another load event.
    document.getElementById(SCRIPT_ID)?.remove();
    loaderPromise = null;
    throw error;
  });

  return loaderPromise;
}

function classifyFailure(error: unknown): MapFailure {
  const message = error instanceof Error ? error.message : "";
  if (message === "MAPS_NOT_CONFIGURED") return "MAPS_NOT_CONFIGURED";
  if (message === "MAPS_INVALID_CONFIGURATION") return "MAPS_INVALID_CONFIGURATION";
  if (message === "MAPS_REJECTED") return "MAPS_REJECTED";
  if (message === "MAPS_RUNTIME_UNAVAILABLE") return "MAPS_RUNTIME_UNAVAILABLE";
  return "MAPS_LOAD_FAILED";
}

const FAILURE_COPY: Record<MapFailure, { title: string; detail: string; retryable: boolean }> = {
  MAPS_NOT_CONFIGURED: {
    title: "خدمة الخرائط غير مهيأة في هذه النسخة",
    detail:
      "لم يُضمّن مفتاح الخرائط الخاص بالمتصفح أثناء بناء هذه النسخة، ولذلك لا يمكن تحميل الخريطة. المعالجة تتم بإعادة البناء بعد توفير المفتاح، ولا علاقة للأمر ببيانات الشحنات.",
    retryable: false,
  },
  MAPS_INVALID_CONFIGURATION: {
    title: "إعداد خرائط Google موجود لكنه غير صالح",
    detail:
      "يجب أن يحتوي البناء على Google Maps Browser API Key صالح ومقيّد لنطاق HRB. لم تُرسل القيمة غير الصالحة إلى Google.",
    retryable: false,
  },
  MAPS_REJECTED: {
    title: "رفضت Google مفتاح الخرائط",
    detail:
      "راجع صلاحية المفتاح لهذا النطاق وحالة الفوترة والحصة المتاحة، ثم أعد تحميل الصفحة.",
    retryable: false,
  },
  MAPS_LOAD_FAILED: {
    title: "تعذر تحميل خدمة الخرائط",
    detail:
      "لم يكتمل طلب تحميل الخريطة. يشمل ذلك انقطاع الشبكة أو حجب الطلب من سياسة أمان المحتوى.",
    retryable: true,
  },
  MAPS_RUNTIME_UNAVAILABLE: {
    title: "خدمة الخرائط غير مكتملة",
    detail:
      "اكتمل تحميل السكربت دون توفّر مكوّن الخريطة، ما يشير إلى نسخة غير متوافقة أو تحميل جزئي.",
    retryable: true,
  },
};

interface MapViewProps {
  className?: string;
  initialCenter?: google.maps.LatLngLiteral;
  initialZoom?: number;
  onMapReady?: (map: google.maps.Map) => void;
  onMapUnavailable?: () => void;
}

type MapStatus = "loading" | "ready" | "not_configured" | "invalid_config" | "failed";

export function MapView({
  className,
  initialCenter = { lat: 24.7136, lng: 46.6753 },
  initialZoom = 11,
  onMapReady,
  onMapUnavailable,
}: MapViewProps) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const generation = useRef(0);
  const [status, setStatus] = useState<MapStatus>("loading");
  const [failure, setFailure] = useState<MapFailure | null>(null);

  const unavailable = usePersistFn(() => onMapUnavailable?.());
  const init = usePersistFn(async () => {
    const attempt = ++generation.current;
    setStatus("loading");
    setFailure(null);
    try {
      await loadGoogleMaps();
      if (attempt !== generation.current || !mapContainer.current) return;
      if (!window.google?.maps?.Map) throw new Error("MAPS_RUNTIME_UNAVAILABLE");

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
      if (attempt !== generation.current) return;
      setStatus("ready");
      onMapReady?.(map.current);
    } catch (error) {
      if (attempt !== generation.current) return;
      unavailable();
      const classified = classifyFailure(error);
      setFailure(classified);
      setStatus(
        classified === "MAPS_NOT_CONFIGURED"
          ? "not_configured"
          : classified === "MAPS_INVALID_CONFIGURATION"
            ? "invalid_config"
            : "failed",
      );
    }
  });

  useEffect(() => {
    const onRejected = () => {
      generation.current++;
      unavailable();
      setFailure("MAPS_REJECTED");
      setStatus("failed");
    };
    rejectedListeners.add(onRejected);
    void init();
    return () => {
      generation.current++;
      rejectedListeners.delete(onRejected);
    };
  }, [init]);

  const copy = failure ? FAILURE_COPY[failure] : null;

  return (
    <div className={cn("relative h-[500px] w-full overflow-hidden rounded-xl bg-muted", className)}>
      <div ref={mapContainer} className="h-full w-full" aria-label="خريطة Google لمنصة HRB" />
      {status !== "ready" && (
        <div
          className="absolute inset-0 flex items-center justify-center bg-background/95 p-6 text-center"
          dir="rtl"
          role="status"
        >
          <div className="max-w-md space-y-3">
            {status === "loading" ? (
              <MapPinned className="mx-auto h-9 w-9 animate-pulse text-primary" aria-hidden="true" />
            ) : (
              <ShieldAlert className="mx-auto h-9 w-9 text-amber-500" aria-hidden="true" />
            )}
            <p className="font-semibold">
              {status === "loading" ? "جاري تحميل الخريطة الآمنة" : copy?.title}
            </p>
            {status !== "loading" && copy && (
              <>
                <p className="text-sm leading-6 text-muted-foreground">{copy.detail}</p>
                <p className="font-mono text-[11px] text-muted-foreground/70" dir="ltr">
                  {failure}
                </p>
                {copy.retryable && (
                  <button
                    type="button"
                    onClick={() => void init()}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold"
                  >
                    <RefreshCw className="h-4 w-4" />
                    إعادة المحاولة
                  </button>
                )}
              </>
            )}
            <p className="text-sm leading-6 text-muted-foreground">
              لا يتم طلب موقع المستخدم تلقائيًا، ولا تُرسل إحداثيات دقيقة قبل تفعيل المؤسسة والحصول على موافقة المستخدم للغرض المحدد.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
