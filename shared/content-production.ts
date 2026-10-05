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
