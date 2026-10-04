export type HRBNativeCapture = {
  webPath: string;
  format?: string;
};

export type HRBNativeRuntime = {
  version: 1;
  platform: string;
  isNative: boolean;
  getAppInfo(): Promise<Record<string, unknown>>;
  getNetworkStatus(): Promise<{ connected: boolean; connectionType: string }>;
  capturePhoto(): Promise<HRBNativeCapture | null>;
  registerForPush(): Promise<{ granted: boolean }>;
};

declare global {
  interface Window {
    HRBNative?: HRBNativeRuntime;
    __HRB_NATIVE_SHELL__?: boolean;
    __HRB_NATIVE_FETCH_PATCHED__?: boolean;
  }
}

const ALLOWED_NATIVE_PATHS = new Set([
  "/",
  "/login",
  "/command",
  "/workspace",
  "/tasks",
  "/notifications",
  "/settings",
  "/smart-capture",
  "/privacy",
]);

const ALLOWED_NATIVE_PREFIXES = [
  "/tasks/",
  "/notifications/",
  "/smart-capture/",
  "/documents/",
  "/reports/",
];

const HRB_NATIVE_API_ORIGIN = "https://hrb.it.com";

export function isNativeShell(): boolean {
  return typeof window !== "undefined" && window.__HRB_NATIVE_SHELL__ === true;
}

function nativeApiRequest(
  input: RequestInfo | URL,
): { input: RequestInfo | URL; isApi: boolean } {
  if (!isNativeShell()) return { input, isApi: false };

  if (typeof input === "string") {
    if (input.startsWith("/api/")) {
      return { input: `${HRB_NATIVE_API_ORIGIN}${input}`, isApi: true };
    }
    return { input, isApi: false };
  }

  if (input instanceof URL) {
    if (input.origin === window.location.origin && input.pathname.startsWith("/api/")) {
      return {
        input: new URL(`${input.pathname}${input.search}${input.hash}`, HRB_NATIVE_API_ORIGIN),
        isApi: true,
      };
    }
    return { input, isApi: false };
  }

  if (typeof Request !== "undefined" && input instanceof Request) {
    const url = new URL(input.url);
    if (url.origin === window.location.origin && url.pathname.startsWith("/api/")) {
      return {
        input: new Request(
          new URL(`${url.pathname}${url.search}${url.hash}`, HRB_NATIVE_API_ORIGIN),
          input,
        ),
        isApi: true,
      };
    }
  }

  return { input, isApi: false };
}

export function installNativeApiTransport(): void {
  if (!isNativeShell() || window.__HRB_NATIVE_FETCH_PATCHED__) return;

  // Preserve CapacitorHttp's patched fetch and only rewrite HRB API-relative
  // traffic. Static files, camera blob URLs and local shell assets stay local.
  const nativeFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const resolved = nativeApiRequest(input);
    if (!resolved.isApi) return nativeFetch(resolved.input, init);
    return nativeFetch(resolved.input, {
      ...(init ?? {}),
      credentials: "include",
    });
  };

  window.__HRB_NATIVE_FETCH_PATCHED__ = true;
}

export function nativeRuntime(): HRBNativeRuntime | null {
  if (typeof window === "undefined") return null;
  return window.HRBNative?.isNative ? window.HRBNative : null;
}

export function hasNativeCamera(): boolean {
  return Boolean(nativeRuntime()?.capturePhoto);
}

export function safeNativeDeepLinkPath(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "hrb:" || url.hostname !== "app") return null;
    const path = url.pathname || "/";
    if (
      !ALLOWED_NATIVE_PATHS.has(path) &&
      !ALLOWED_NATIVE_PREFIXES.some((prefix) => path.startsWith(prefix))
    ) {
      return null;
    }
    const query = url.searchParams.toString();
    return query ? `${path}?${query}` : path;
  } catch {
    return null;
  }
}

function contentTypeFor(format?: string): string {
  const normalized = format?.toLowerCase();
  if (normalized === "png") return "image/png";
  if (normalized === "webp") return "image/webp";
  return "image/jpeg";
}

export async function captureNativePhotoFile(
  baseName = "hrb-capture",
): Promise<File | null> {
  const runtime = nativeRuntime();
  if (!runtime) return null;

  const capture = await runtime.capturePhoto();
  if (!capture?.webPath) return null;

  const response = await fetch(capture.webPath);
  if (!response.ok) throw new Error(`NATIVE_CAMERA_READ_${response.status}`);
  const blob = await response.blob();
  const type = blob.type || contentTypeFor(capture.format);
  if (!["image/jpeg", "image/png", "image/webp"].includes(type)) {
    throw new Error("NATIVE_CAMERA_UNSUPPORTED_TYPE");
  }
  if (blob.size > 8 * 1024 * 1024) {
    throw new Error("NATIVE_CAMERA_FILE_TOO_LARGE");
  }

  const extension =
    type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  return new File([blob], `${baseName}-${Date.now()}.${extension}`, {
    type,
    lastModified: Date.now(),
  });
}
