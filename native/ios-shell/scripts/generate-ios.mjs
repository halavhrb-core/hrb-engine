import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const scriptDir = fileURLToPath(new URL(".", import.meta.url));
const shellRoot = resolve(scriptDir, "..");
process.chdir(shellRoot);

function run(command, args) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    shell: false,
    env: process.env,
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed`);
  }
}

run("node", ["scripts/prepare-web.mjs"]);

if (!existsSync(resolve(shellRoot, "ios"))) {
  run("npx", ["cap", "add", "ios", "--packagemanager", "SPM"]);
}
run("npx", ["cap", "sync", "ios"]);

const plist = resolve(shellRoot, "ios/App/App/Info.plist");
if (process.platform === "darwin" && existsSync(plist)) {
  const buddy = "/usr/libexec/PlistBuddy";
  const ensure = (key, value) => {
    spawnSync(buddy, ["-c", `Delete :${key}`, plist], { stdio: "ignore" });
    run(buddy, ["-c", `Add :${key} string ${value}`, plist]);
  };
  ensure(
    "NSCameraUsageDescription",
    "يستخدم HRB الكاميرا لتصوير المواقع والمستندات والباركود بإجراء المستخدم.",
  );
  ensure(
    "NSPhotoLibraryUsageDescription",
    "يتيح HRB اختيار صور يحددها المستخدم لرفعها إلى مساحة العمل المصرح بها.",
  );
  ensure(
    "NSPhotoLibraryAddUsageDescription",
    "لا يحفظ HRB الصور في المكتبة إلا إذا اختار المستخدم ذلك صراحة.",
  );

  spawnSync(buddy, ["-c", "Delete :WKAppBoundDomains", plist], { stdio: "ignore" });
  run(buddy, ["-c", "Add :WKAppBoundDomains array", plist]);
  run(buddy, ["-c", "Add :WKAppBoundDomains:0 string hrb.it.com", plist]);

  spawnSync(buddy, ["-c", "Delete :CFBundleURLTypes", plist], { stdio: "ignore" });
  run(buddy, ["-c", "Add :CFBundleURLTypes array", plist]);
  run(buddy, ["-c", "Add :CFBundleURLTypes:0 dict", plist]);
  run(buddy, ["-c", "Add :CFBundleURLTypes:0:CFBundleURLName string com.halavhrb.hrb", plist]);
  run(buddy, ["-c", "Add :CFBundleURLTypes:0:CFBundleURLSchemes array", plist]);
  run(buddy, ["-c", "Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string hrb", plist]);
}

const delegate = resolve(shellRoot, "ios/App/App/AppDelegate.swift");
if (existsSync(delegate)) {
  let swift = readFileSync(delegate, "utf8");
  if (!swift.includes("capacitorDidRegisterForRemoteNotifications")) {
    const insert = `
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }
`;
    const lastBrace = swift.lastIndexOf("}");
    if (lastBrace < 0) throw new Error("HRB_APP_DELEGATE_CLASS_END_MISSING");
    swift = `${swift.slice(0, lastBrace)}${insert}\n${swift.slice(lastBrace)}`;
    writeFileSync(delegate, swift);
  }
}

console.log("HRB_IOS_PROJECT_GENERATED=PASS");
