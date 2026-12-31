// Read interface copy only. Never read field values, account details or records.
const skip = [
  "[data-reader-skip]", "[hidden]", "[inert]", ":not(svg)[aria-hidden=true]", ".sr-only",
  "form", "input", "select", "textarea", "output", "[contenteditable]",
  "[role=textbox]", "[role=combobox]", "[role=alert]", "[role=status]", "[aria-live]",
  "table", "[role=grid]", "[role=table]", "[role=row]", "code", "pre", "dialog",
].join(",");

const privateText = /@|https?:\/\/|www\.|(?:\p{Nd}[\s().+-]*){4}|[\w-]{20,}|(?:password|secret|token|otp|api[ _-]?key|رمز التحقق|كلمة المرور)\s*[:=]/iu;

export function speechLanguage(text: string): "ar-SA" | "en-US" {
  return /\p{Script=Arabic}/u.test(text) ? "ar-SA" : "en-US";
}

export function prepareSpeech(lines: string[]): string[] {
  const seen = new Set<string>();
  const speech: string[] = [];
  for (const line of lines) {
    const text = line.replace(/\s+/gu, " ").trim();
    const key = text.normalize("NFKD").replace(/[\p{M}\p{P}\p{Cf}ـ\s]/gu, "").toLowerCase();
    if (!key || seen.has(key) || privateText.test(text)) continue;
    seen.add(key);
    // Short utterances avoid browsers stopping in the middle of a long page.
    let chunk = "";
    for (const word of text.split(" ")) {
      if (chunk && chunk.length + word.length >= 160) {
        speech.push(chunk);
        chunk = "";
      }
      chunk = chunk ? chunk + " " + word : word;
    }
    if (chunk) speech.push(chunk);
  }
  return speech;
}

export function readInterfaceText(): string[] {
  const root = document.querySelector("[data-reader-root]") ?? document.querySelector("main");
  if (!root) return [];
  // Inside the workspace, descriptive copy needs explicit opt-in to avoid reading records.
  const targets = "h1,h2,h3,h4,[data-reader-text]" +
    (root.matches(".app-content") ? "" : ",p,summary,button,a");
  const items = Array.from(root.querySelectorAll<HTMLElement>(targets));
  if (root.getAttribute("aria-labelledby") === "workspace-title") {
    const title = document.getElementById("workspace-title");
    if (title) items.unshift(title);
  }
  const lines: string[] = [];
  for (const item of items) {
    if (item.closest(skip) || item.querySelector(skip) || !item.getClientRects().length) continue;
    if (item.parentElement?.closest(targets) || getComputedStyle(item).visibility !== "visible") continue;
    let hidden = false;
    for (let el: HTMLElement | null = item; el; el = el.parentElement) {
      if (getComputedStyle(el).opacity === "0") {
        hidden = true;
        break;
      }
    }
    if (!hidden) lines.push(item.innerText);
  }
  return prepareSpeech(lines);
}
