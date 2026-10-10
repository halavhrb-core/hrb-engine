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
if (existsSync(plist)) {
  let plistXml = readFileSync(plist, "utf8");

  const ensurePlistEntry = (key, entryXml) => {
    if (plistXml.includes(`<key>${key}</key>`)) return;
    const rootDictEnd = plistXml.lastIndexOf("</dict>");
    if (rootDictEnd < 0) throw new Error("IOS_INFO_PLIST_ROOT_DICT_MISSING");
    plistXml =
      plistXml.slice(0, rootDictEnd) +
      `\t<key>${key}</key>\n${entryXml}\n` +
      plistXml.slice(rootDictEnd);
  };

  ensurePlistEntry(
    "NSCameraUsageDescription",
    "\t<string>يستخدم HRB الكاميرا لتصوير المواقع والمستندات والباركود بإجراء المستخدم.</string>"
  );
  ensurePlistEntry(
    "NSPhotoLibraryUsageDescription",
    "\t<string>يتيح HRB اختيار صور يحددها المستخدم لرفعها إلى مساحة العمل المصرح بها.</string>"
  );
  ensurePlistEntry(
    "NSPhotoLibraryAddUsageDescription",
    "\t<string>لا يحفظ HRB الصور في المكتبة إلا إذا اختار المستخدم ذلك صراحة.</string>"
  );
  ensurePlistEntry(
    "WKAppBoundDomains",
    "\t<array>\n\t\t<string>hrb.it.com</string>\n\t</array>"
  );
  ensurePlistEntry(
    "CFBundleURLTypes",
    [
      "\t<array>",
      "\t\t<dict>",
      "\t\t\t<key>CFBundleURLName</key>",
      "\t\t\t<string>com.halavhrb.hrb</string>",
      "\t\t\t<key>CFBundleURLSchemes</key>",
      "\t\t\t<array>",
      "\t\t\t\t<string>hrb</string>",
      "\t\t\t</array>",
      "\t\t</dict>",
      "\t</array>",
    ].join("\n")
  );

  writeFileSync(plist, plistXml, "utf8");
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
