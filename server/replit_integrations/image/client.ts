import fs from "node:fs";
import OpenAI, { toFile } from "openai";
import { Buffer } from "node:buffer";

export const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});

/**
 * Generate an image and return as Buffer.
 * Uses gpt-image-2.6-sunburst (gpt-image-1.5 was retired 2026-12-01), with gpt-image-2 fallback.
 */
export async function generateImageBuffer(
  prompt: string,
  size: "1024x1024" | "512x512" | "256x256" = "1024x1024"
): Promise<Buffer> {
  try {
    const response = await openai.images.generate({
      model: "gpt-image-2.6-sunburst",
      prompt,
      size,
    });
    const base64 = response.data?.[0]?.b64_json ?? "";
    return Buffer.from(base64, "base64");
  } catch (err: any) {
    console.warn(`[Image] gpt-image-2.6-sunburst failed, falling back to gpt-image-2: ${err.message}`);
    const response = await openai.images.generate({
      model: "gpt-image-2",
      prompt,
      size,
    });
    const base64 = response.data?.[0]?.b64_json ?? "";
    return Buffer.from(base64, "base64");
  }
}

/**
 * Edit/combine multiple images into a composite.
 * Uses gpt-image-2.6-sunburst (gpt-image-1.5 was retired 2026-12-01), with gpt-image-2 fallback.
 */
export async function editImages(
  imageFiles: string[],
  prompt: string,
  outputPath?: string
): Promise<Buffer> {
  const images = await Promise.all(
    imageFiles.map((file) =>
      toFile(fs.createReadStream(file), file, {
        type: "image/png",
      })
    )
  );

  let response;
  try {
    response = await openai.images.edit({
      model: "gpt-image-2.6-sunburst",
      image: images,
      prompt,
    });
  } catch (err: any) {
    console.warn(`[Image] gpt-image-2.6-sunburst edit failed, falling back to gpt-image-2: ${err.message}`);
    response = await openai.images.edit({
      model: "gpt-image-2",
      image: images,
      prompt,
    });
  }

  const imageBase64 = response.data?.[0]?.b64_json ?? "";
  const imageBytes = Buffer.from(imageBase64, "base64");

  if (outputPath) {
    fs.writeFileSync(outputPath, imageBytes);
  }

  return imageBytes;
}

