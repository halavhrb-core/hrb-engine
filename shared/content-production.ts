export type ContentArtifact = { kind: "ARTICLE" | "AD_COPY" | "SOCIAL_POST" | "VIDEO_SCRIPT"; title: string; body: string; channel: string; reviewStatus: "DRAFT_REQUIRES_REVIEW" };
export const CONTENT_SERVICE_KINDS: Record<string, ContentArtifact["kind"]> = {
  "article-content": "ARTICLE", "ad-creative": "AD_COPY",
  "social-media-publishing": "SOCIAL_POST", "video-creative": "VIDEO_SCRIPT",
};
export function requiresContentArtifact(serviceId: string, mode: string): boolean {
  return Boolean(CONTENT_SERVICE_KINDS[serviceId]) && ["PREPARE", "EXECUTE"].includes(mode);
}
export function assertContentArtifacts(serviceId: string, mode: string, status: string, artifacts: ContentArtifact[]): void {
  if (status !== "READY" || !requiresContentArtifact(serviceId, mode)) return;
  const kind = CONTENT_SERVICE_KINDS[serviceId];
  if (!artifacts.some(item => item.kind === kind && item.body.trim().length >= (kind === "ARTICLE" ? 400 : 80))) {
    throw new Error("CONTENT_ARTIFACT_REQUIRED");
  }
  if (artifacts.some(item => item.reviewStatus !== "DRAFT_REQUIRES_REVIEW")) throw new Error("CONTENT_REVIEW_REQUIRED");
}

export const CONTENT_PIPELINE_TARGET_SECONDS = 15 * 60;

export type ContentPipelineStageId =
  | "BRIEF"
  | "ARTICLE"
  | "CAMPAIGN_COPY"
  | "SCRIPT_STORYBOARD"
  | "VISUAL_ASSETS"
  | "VOICE_CAPTIONS"
  | "VIDEO_COMPOSE"
  | "REVIEW"
  | "PUBLISH_DRAFT";

export type ContentPipelineProviderSlot =
  | "HRB_TEXT"
  | "HRB_IMAGE"
  | "EXTERNAL_VIDEO"
  | "HRB_CAPTION"
  | "HRB_FFMPEG"
  | "OFFICIAL_CHANNEL";

export type ContentPipelineStage = {
  id: ContentPipelineStageId;
  dependsOn: readonly ContentPipelineStageId[];
  budgetSeconds: number;
  provider: ContentPipelineProviderSlot;
  externalEffect: boolean;
};

// Critical path: 60 + 120 + 120 + 240 + 180 + 60 + 30 = 810 seconds.
// VISUAL_ASSETS and VOICE_CAPTIONS run in parallel after SCRIPT_STORYBOARD.
export const FAST_CONTENT_PIPELINE: readonly ContentPipelineStage[] = [
  { id: "BRIEF", dependsOn: [], budgetSeconds: 60, provider: "HRB_TEXT", externalEffect: false },
  { id: "ARTICLE", dependsOn: ["BRIEF"], budgetSeconds: 120, provider: "HRB_TEXT", externalEffect: false },
  { id: "CAMPAIGN_COPY", dependsOn: ["ARTICLE"], budgetSeconds: 60, provider: "HRB_TEXT", externalEffect: false },
  { id: "SCRIPT_STORYBOARD", dependsOn: ["ARTICLE"], budgetSeconds: 120, provider: "HRB_TEXT", externalEffect: false },
  { id: "VISUAL_ASSETS", dependsOn: ["SCRIPT_STORYBOARD"], budgetSeconds: 240, provider: "HRB_IMAGE", externalEffect: false },
  { id: "VOICE_CAPTIONS", dependsOn: ["SCRIPT_STORYBOARD"], budgetSeconds: 180, provider: "HRB_CAPTION", externalEffect: false },
  { id: "VIDEO_COMPOSE", dependsOn: ["VISUAL_ASSETS", "VOICE_CAPTIONS"], budgetSeconds: 180, provider: "HRB_FFMPEG", externalEffect: false },
  { id: "REVIEW", dependsOn: ["CAMPAIGN_COPY", "VIDEO_COMPOSE"], budgetSeconds: 60, provider: "HRB_TEXT", externalEffect: false },
  { id: "PUBLISH_DRAFT", dependsOn: ["REVIEW"], budgetSeconds: 30, provider: "OFFICIAL_CHANNEL", externalEffect: true },
] as const;

export function contentPipelineCriticalPathSeconds(stages: readonly ContentPipelineStage[]): number {
  const elapsed = new Map<ContentPipelineStageId, number>();
  for (const stage of stages) {
    const dependencyElapsed = stage.dependsOn.map(id => elapsed.get(id));
    if (dependencyElapsed.some(value => value === undefined)) throw new Error("CONTENT_PIPELINE_ORDER_INVALID");
    elapsed.set(stage.id, stage.budgetSeconds + Math.max(0, ...(dependencyElapsed as number[])));
  }
  return Math.max(0, ...elapsed.values());
}

export function assertFastContentPipeline(stages: readonly ContentPipelineStage[] = FAST_CONTENT_PIPELINE): void {
  const ids = stages.map(stage => stage.id);
  if (new Set(ids).size !== ids.length) throw new Error("CONTENT_PIPELINE_DUPLICATE_STAGE");
  if (stages.some(stage => !Number.isInteger(stage.budgetSeconds) || stage.budgetSeconds <= 0)) {
    throw new Error("CONTENT_PIPELINE_BUDGET_INVALID");
  }
  if (stages.some(stage => stage.externalEffect && stage.id !== "PUBLISH_DRAFT")) {
    throw new Error("CONTENT_PIPELINE_EXTERNAL_EFFECT_INVALID");
  }
  if (stages.some(stage => stage.provider.startsWith("EXTERNAL_") && !stage.externalEffect)) {
    throw new Error("CONTENT_PIPELINE_SILENT_EXTERNAL");
  }
  if (contentPipelineCriticalPathSeconds(stages) > CONTENT_PIPELINE_TARGET_SECONDS) {
    throw new Error("CONTENT_PIPELINE_SLA_EXCEEDED");
  }
}
