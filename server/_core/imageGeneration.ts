/**
 * HRB image-generation integration gate.
 *
 * External image generation and external image uploads are disabled until an
 * HRB-owned provider, approved processing purpose, retention policy, and
 * tenant-scoped storage path are configured and verified end to end.
 */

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

export async function generateImage(
  _options: GenerateImageOptions,
): Promise<GenerateImageResponse> {
  throw new Error("IMAGE_GENERATION_DISABLED_PENDING_PRIVACY_APPROVAL");
}

export type ImageModelInfo = {
  model?: string;
  id?: string;
};

export type ListImageModelsResponse = {
  models: ImageModelInfo[];
};

export async function listImageModels(): Promise<ListImageModelsResponse> {
  return { models: [] };
}
