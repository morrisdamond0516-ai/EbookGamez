import type { Express, Request, Response } from "express";
import { openai } from "./client";

export function registerImageRoutes(app: Express): void {
  app.post("/api/generate-image", async (req: Request, res: Response) => {
    try {
      const { prompt, size = "1024x1024" } = req.body;

      if (!prompt) {
        return res.status(400).json({ error: "Prompt is required" });
      }

      let response;
      try {
        response = await openai.images.generate({
          model: "gpt-image-2.6-sunburst",
          prompt,
          n: 1,
          size: size as "1024x1024" | "512x512" | "256x256",
        });
      } catch (err: any) {
        console.warn(`[Image Route] gpt-image-2.6-sunburst failed, falling back to gpt-image-2: ${err.message}`);
        response = await openai.images.generate({
          model: "gpt-image-2",
          prompt,
          n: 1,
          size: size as "1024x1024" | "512x512" | "256x256",
        });
      }

      const imageData = response.data?.[0];
      res.json({
        url: imageData?.url,
        b64_json: imageData?.b64_json,
      });
    } catch (error) {
      console.error("Error generating image:", error);
      res.status(500).json({ error: "Failed to generate image" });
    }
  });
}

