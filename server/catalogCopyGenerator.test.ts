import { describe, expect, it, vi } from "vitest";
import { generateCatalogCopy, manuscriptHash } from "./catalogCopyGenerator";
import { withCatalogCopy } from "../shared/catalogDescription";

const description = "Mira arrives at Ashmoor with her family's future resting on a dragon bond. Rejected by the ceremony, she searches beyond the academy for another answer. A forbidden ember draws her toward a rival whose allegiance could put them both at risk.\n\nFor readers of dragon-rider fantasy romance, this story brings together the pressures of class, divided loyalty, and the difficult choice between safety and trust.";
const source = { title: "The Ember Bond", genre: "Fantasy", content: "Mira at Ashmoor. ".repeat(100), description: "Internal source notes" };
const mockClient = (text: string) => ({ chat: { completions: { create: vi.fn().mockResolvedValue({ choices: [{ message: { content: text }, finish_reason: "stop" }] }) } } });

describe("manuscript-grounded description generation", () => {
  it("reuses valid copy only for the same title and manuscript", async () => {
    const client = mockClient("unused");
    const stored = withCatalogCopy(source.description, { title: source.title, contentHash: manuscriptHash(source.content), description });
    const result = await generateCatalogCopy({ ...source, description: stored }, client as any);
    expect(result.description).toBe(description);
    expect(client.chat.completions.create).not.toHaveBeenCalled();
  });
  it("regenerates stale copy after the title or manuscript changes", async () => {
    const client = mockClient(description);
    const stored = withCatalogCopy(source.description, { title: "Another book", contentHash: manuscriptHash(source.content), description });
    const result = await generateCatalogCopy({ ...source, description: stored }, client as any);
    expect(client.chat.completions.create).toHaveBeenCalledOnce();
    expect(result.draftDescription).toContain("Internal source notes");
  });
  it("does not invent descriptions for missing manuscripts", async () => {
    const client = mockClient(description);
    await expect(generateCatalogCopy({ ...source, content: null }, client as any)).rejects.toThrow("insufficient manuscript");
    expect(client.chat.completions.create).not.toHaveBeenCalled();
  });
  it("rejects metadata and generic filler rather than silently publishing it", async () => {
    const client = mockClient("An AI-generated ebook about magic.");
    await expect(generateCatalogCopy(source, client as any)).rejects.toThrow("quality checks");
    expect(client.chat.completions.create).toHaveBeenCalledTimes(2);
  });
  it("cleans harmless markdown before saving customer copy", async () => {
    const client = mockClient(description.replace("Mira", "**Mira**"));
    const result = await generateCatalogCopy(source, client as any);
    expect(result.description).toBe(description);
  });
});
