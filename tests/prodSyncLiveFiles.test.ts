import { describe, expect, it } from "vitest";
import { liveAlreadyHasImage, livePublicImagePath } from "../server/prodSyncLiveFiles";

describe("liveAlreadyHasImage", () => {
  it("builds the public live path", () => {
    expect(livePublicImagePath("illustrations", "illust-1.png")).toBe("/objstore/illustrations/illust-1.png");
    expect(livePublicImagePath("covers", "ai-overlay-1.png")).toBe("/objstore/covers/ai-overlay-1.png");
  });

  it("skips when live already serves the image", async () => {
    const fetchImpl = (async () =>
      new Response(null, { status: 200, headers: { "content-type": "image/png" } })) as typeof fetch;
    await expect(liveAlreadyHasImage("https://ebookgamez.com", "/objstore/illustrations/a.png", 1200, fetchImpl)).resolves.toBe(true);
  });

  it("uploads when live does not have the image", async () => {
    const fetchImpl = (async () => new Response(null, { status: 404 })) as typeof fetch;
    await expect(liveAlreadyHasImage("https://ebookgamez.com", "/objstore/illustrations/missing.png", 1200, fetchImpl)).resolves.toBe(false);
  });

  it("uploads when a size header is present and does not match", async () => {
    const fetchImpl = (async () =>
      new Response(null, { status: 200, headers: { "content-type": "image/png", "content-length": "50" } })) as typeof fetch;
    await expect(liveAlreadyHasImage("https://ebookgamez.com", "/objstore/covers/a.png", 1200, fetchImpl)).resolves.toBe(false);
  });
});
