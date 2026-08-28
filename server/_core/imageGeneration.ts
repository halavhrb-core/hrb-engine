import { storagePut } from "server/storage";
import { getAiExecutionContext } from "./aiExecutionContext";
import { hrbGenerateImage, hrbListImageModels } from "./aiImageGateway";

const DEFAULT_IMAGE_MODEL = "MODEL_GPT_IMAGE_2";
const DEFAULT_IMAGE_QUALITY = "medium";

export type GenerateImageOptions = {
  prompt: string;
  originalImages?: Array<{
    url?: string;
    b64Json?: string;
    mimeType?: string;
  }>;
  model?: string;
  quality?: string;
};

export type GenerateImageResponse = {
  url?: string;
};

/**
 * Compatibility surface for existing callers. Provider URL/key ownership moved
 * to `aiImageGateway`; callers receive only the HRB-owned stored object URL.
 */
export async function generateImage(
  options: GenerateImageOptions,
): Promise<GenerateImageResponse> {
  const context = getAiExecutionContext();
  if (!context) {
    throw new Error(
      "AI_EXECUTION_CONTEXT_REQUIRED:generateImage may only run inside an admitted HRB procedure",
    );
  }
  const model = options.model ?? DEFAULT_IMAGE_MODEL;
  const quality =
    options.quality ??
    (model === DEFAULT_IMAGE_MODEL ? DEFAULT_IMAGE_QUALITY : undefined);
  const generated = await hrbGenerateImage({
    tenantId: context.tenantId,
    userId: context.userId,
    prompt: options.prompt,
    originalImages: options.originalImages,
    model,
    quality,
    externalProcessingApproved: context.externalProcessingApproved,
  });
  const buffer = Buffer.from(generated.b64Json, "base64");
  const { url } = await storagePut(
    `generated/${Date.now()}.png`,
    buffer,
    generated.mimeType,
  );
  return { url };
}

export type ImageModelInfo = {
  model?: string;
  id?: string;
};

export type ListImageModelsResponse = {
  models: ImageModelInfo[];
};

export async function listImageModels(): Promise<ListImageModelsResponse> {
  const context = getAiExecutionContext();
  if (!context) {
    throw new Error(
      "AI_EXECUTION_CONTEXT_REQUIRED:listImageModels may only run inside an admitted HRB procedure",
    );
  }
  return hrbListImageModels({
    tenantId: context.tenantId,
    userId: context.userId,
    externalProcessingApproved: context.externalProcessingApproved,
  });
}
