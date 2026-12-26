/** Gemini vision: only Google's official endpoint, with tenant-scoped credentials. */
export type GeminiImage = { label: string; mimeType: "image/jpeg" | "image/png" | "image/webp"; base64: string };

export function geminiVisionRequest(model: string, key: string, prompt: string, images: GeminiImage[]) {
  if (!/^gemini-[a-z0-9][a-z0-9.-]{1,96}$/i.test(model)) throw new Error("VISION_INVALID_GEMINI_MODEL");
  if (!key.trim()) throw new Error("VISION_MISSING_GEMINI_KEY");
  if (!images.length || images.length > 18) throw new Error("VISION_INVALID_IMAGE_COUNT");
  const parts: Record<string, unknown>[] = [{ text: prompt }];
  for (const image of images) {
    parts.push({ text: `الصورة التالية ضمن جلسة HRB Smart Capture: ${image.label}` });
    parts.push({ inline_data: { mime_type: image.mimeType, data: image.base64 } });
  }
  return {
    endpoint: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { maxOutputTokens: 3000 } }),
  };
}

export function readGeminiVisionResponse(data: Record<string, any>) {
  const candidate = Array.isArray(data.candidates) ? data.candidates[0] : null;
  if (!candidate || (candidate.finishReason && candidate.finishReason !== "STOP" && candidate.finishReason !== "MAX_TOKENS")) throw new Error("VISION_RESPONSE_EMPTY");
  const parts = Array.isArray(candidate.content?.parts) ? candidate.content.parts : [];
  const text = parts.filter((p: any) => !p.thought && typeof p.text === "string").map((p: any) => p.text).join("\n").trim();
  if (!text) throw new Error("VISION_RESPONSE_EMPTY");
  const usage = data.usageMetadata || {};
  const tokens = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : 0;
  const inputTokens = tokens(usage.promptTokenCount);
  const outputTokens = tokens(usage.candidatesTokenCount) + tokens(usage.thoughtsTokenCount);
  const totalTokens = tokens(usage.totalTokenCount) || inputTokens + outputTokens;
  return { text, inputTokens, outputTokens, totalTokens };
}
