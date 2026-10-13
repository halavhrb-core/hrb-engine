import { test } from "node:test";
import assert from "node:assert/strict";
import { assertContentArtifacts, assertFastContentPipeline, contentPipelineCriticalPathSeconds, FAST_CONTENT_PIPELINE, requiresContentArtifact } from "../shared/content-production.ts";
test("rejects a recommendation instead of an article", () => assert.throws(() => assertContentArtifacts("article-content", "PREPARE", "READY", [])));
test("rejects short article", () => assert.throws(() => assertContentArtifacts("article-content", "PREPARE", "READY", [{kind:"ARTICLE",title:"عنوان",body:"نص قصير",channel:"",reviewStatus:"DRAFT_REQUIRES_REVIEW"}])));
test("accepts complete draft", () => assert.doesNotThrow(() => assertContentArtifacts("article-content", "PREPARE", "READY", [{kind:"ARTICLE",title:"عنوان",body:"محتوى ".repeat(100),channel:"",reviewStatus:"DRAFT_REQUIRES_REVIEW"}])));
test("does not require fabricated content with missing input", () => assert.doesNotThrow(() => assertContentArtifacts("ad-creative", "PREPARE", "NEEDS_INPUT", [])));
test("rejects wrong deliverable kind", () => assert.throws(() => assertContentArtifacts("video-creative", "PREPARE", "READY", [{kind:"ARTICLE",title:"عنوان",body:"محتوى ".repeat(100),channel:"",reviewStatus:"DRAFT_REQUIRES_REVIEW"}])));
test("analysis does not require a publication draft", () => assert.equal(requiresContentArtifact("social-media-publishing", "OPINION"),false));
test("publishing execution requires a draft", () => assert.equal(requiresContentArtifact("social-media-publishing", "EXECUTE"),true));
test("fast content pipeline is ordered, unique and within its critical SLA", () => {
  assert.doesNotThrow(() => assertFastContentPipeline());
  assert.equal(contentPipelineCriticalPathSeconds(FAST_CONTENT_PIPELINE), 810);
  assert.equal(new Set(FAST_CONTENT_PIPELINE.map(stage => stage.id)).size, FAST_CONTENT_PIPELINE.length);
});
test("rejects a duplicated stage", () => assert.throws(
  () => assertFastContentPipeline([...FAST_CONTENT_PIPELINE, FAST_CONTENT_PIPELINE[0]]),
  /CONTENT_PIPELINE_DUPLICATE_STAGE/,
));
test("rejects an impossible fifteen-minute budget", () => assert.throws(
  () => assertFastContentPipeline(FAST_CONTENT_PIPELINE.map(stage => stage.id === "VIDEO_COMPOSE" ? {...stage, budgetSeconds: 600} : stage)),
  /CONTENT_PIPELINE_SLA_EXCEEDED/,
));
test("only the publish draft stage may have an external effect", () => assert.throws(
  () => assertFastContentPipeline(FAST_CONTENT_PIPELINE.map(stage => stage.id === "ARTICLE" ? {...stage, externalEffect: true} : stage)),
  /CONTENT_PIPELINE_EXTERNAL_EFFECT_INVALID/,
));
