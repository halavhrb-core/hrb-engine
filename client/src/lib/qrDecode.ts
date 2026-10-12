export async function decodeQrPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number
): Promise<string | null> {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width * height > 2_560_000 ||
    data.length !== width * height * 4
  )
    return null;
  const { default: jsQR } = await import("jsqr");
  return (
    jsQR(data, width, height, { inversionAttempts: "attemptBoth" })?.data ??
    null
  );
}
export async function decodeQrSource(
  source: CanvasImageSource,
  width: number,
  height: number
): Promise<string | null> {
  if (!width || !height || width * height > 24_000_000)
    throw new Error("IMAGE_DIMENSIONS_LIMIT");
  const scale = Math.min(1, 1600 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("CANVAS_UNAVAILABLE");
  try {
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    return await decodeQrPixels(pixels.data, pixels.width, pixels.height);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
/** The file and its decoded value stay on the device. Never upload or log QR payloads. */
export async function decodeQrFile(file: File): Promise<string | null> {
  if (
    !/^image\/(png|jpeg|webp)$/.test(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw new Error("IMAGE_FILE_LIMIT");
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("IMAGE_INVALID"));
      image.src = url;
    });
    return await decodeQrSource(image, image.naturalWidth, image.naturalHeight);
  } finally {
    image.src = "";
    URL.revokeObjectURL(url);
  }
}
