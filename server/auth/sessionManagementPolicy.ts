export type SafeSessionDevice = {
  device: "IPHONE_IPAD" | "ANDROID" | "WINDOWS" | "MAC" | "LINUX" | "UNKNOWN";
  browser: "EDGE" | "CHROME" | "FIREFOX" | "SAFARI" | "UNKNOWN";
};

export function safeSessionDevice(deviceInfo?: string | null): SafeSessionDevice {
  const value = deviceInfo || "";
  const device: SafeSessionDevice["device"] =
    /iPhone|iPad|iPod/i.test(value) ? "IPHONE_IPAD"
      : /Android/i.test(value) ? "ANDROID"
        : /Windows/i.test(value) ? "WINDOWS"
          : /Macintosh|Mac OS X/i.test(value) ? "MAC"
            : /Linux/i.test(value) ? "LINUX"
              : "UNKNOWN";
  const browser: SafeSessionDevice["browser"] =
    /Edg\//i.test(value) ? "EDGE"
      : /Chrome\//i.test(value) ? "CHROME"
        : /Firefox\//i.test(value) ? "FIREFOX"
          : /Safari\//i.test(value) ? "SAFARI"
            : "UNKNOWN";
  return { device, browser };
}

export function validSessionTarget(value: unknown): number | null {
  return Number.isSafeInteger(value) && (value as number) > 0 ? value as number : null;
}