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
