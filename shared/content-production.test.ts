import { describe, expect, it } from "vitest";
import {
  assertFastContentPipeline,
  contentPipelineCriticalPathSeconds,
  FAST_CONTENT_PIPELINE,
} from "./content-production";

describe("fast content pipeline", () => {
  it("keeps captioning on an internal slot and rejects a silent external provider", () => {
    const captions = FAST_CONTENT_PIPELINE.find(stage => stage.id === "VOICE_CAPTIONS");
    expect(captions?.provider).toBe("HRB_CAPTION");
    expect(captions?.externalEffect).toBe(false);
    expect(FAST_CONTENT_PIPELINE.some(stage => stage.provider.startsWith("EXTERNAL_") && !stage.externalEffect)).toBe(false);
    expect(contentPipelineCriticalPathSeconds(FAST_CONTENT_PIPELINE)).toBe(810);
    expect(() => assertFastContentPipeline()).not.toThrow();
    expect(() => assertFastContentPipeline(FAST_CONTENT_PIPELINE.map(stage =>
      stage.id === "VOICE_CAPTIONS" ? { ...stage, provider: "EXTERNAL_VOICE" as never } : stage,
    ))).toThrow(/CONTENT_PIPELINE_SILENT_EXTERNAL/);
  });
});
