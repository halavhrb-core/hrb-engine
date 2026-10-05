import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import {
  Camera,
  CameraResultType,
  CameraSource,
} from "@capacitor/camera";
import { Network } from "@capacitor/network";
import { PushNotifications } from "@capacitor/push-notifications";

type JsonObject = Record<string, unknown>;

function emit(name: string, detail: unknown) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

const runtime = {
  version: 1 as const,
  platform: Capacitor.getPlatform(),
  isNative: Capacitor.isNativePlatform(),

  async getAppInfo(): Promise<JsonObject> {
    if (!Capacitor.isNativePlatform()) return {};
    return (await App.getInfo()) as unknown as JsonObject;
  },

  async getNetworkStatus() {
    const status = await Network.getStatus();
    return {
      connected: status.connected,
      connectionType: String(status.connectionType),
    };
  },

  async capturePhoto() {
    if (!Capacitor.isNativePlatform()) return null;
    try {
      const photo = await Camera.getPhoto({
        quality: 82,
        allowEditing: false,
        resultType: CameraResultType.Uri,
        source: CameraSource.Camera,
        saveToGallery: false,
        correctOrientation: true,
      });
      if (!photo.webPath) throw new Error("NATIVE_CAMERA_WEB_PATH_MISSING");
      return { webPath: photo.webPath, format: photo.format };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error ?? "");
      if (/cancel/i.test(message)) return null;
      throw error;
    }
  },

  async registerForPush() {
    if (!Capacitor.isNativePlatform()) return { granted: false };
    let permission = await PushNotifications.checkPermissions();
    if (permission.receive === "prompt") {
      permission = await PushNotifications.requestPermissions();
    }
    if (permission.receive !== "granted") return { granted: false };
    await PushNotifications.register();
    return { granted: true };
  },
};

Object.defineProperty(window, "HRBNative", {
  value: runtime,
  writable: false,
  enumerable: false,
  configurable: false,
});
window.__HRB_NATIVE_SHELL__ = true;

void Network.addListener("networkStatusChange", (status) => {
  emit("hrb:native:network", {
    connected: status.connected,
    connectionType: String(status.connectionType),
  });
});

void App.addListener("appUrlOpen", ({ url }) => {
  emit("hrb:native:deeplink", { url });
});

void App.addListener("appStateChange", ({ isActive }) => {
  emit("hrb:native:app-state", { isActive });
});

void PushNotifications.addListener("registration", (token) => {
  emit("hrb:native:push-token", { value: token.value });
});

void PushNotifications.addListener("registrationError", (error) => {
  emit("hrb:native:push-error", {
    message: error instanceof Error ? error.message : String(error),
  });
});

void PushNotifications.addListener("pushNotificationReceived", (notification) => {
  emit("hrb:native:push-received", notification);
});

void PushNotifications.addListener(
  "pushNotificationActionPerformed",
  (action) => {
    emit("hrb:native:push-action", action);
  },
);

emit("hrb:native:ready", {
  version: runtime.version,
  platform: runtime.platform,
  isNative: runtime.isNative,
});
