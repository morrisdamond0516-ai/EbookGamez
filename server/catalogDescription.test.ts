import { describe, expect, it } from "vitest";
import { buildCatalogDescriptionPrompt, cleanCatalogDescription, readCatalogCopy, validateCatalogDescription, withCatalogCopy } from "../shared/catalogDescription";

describe("customer book descriptions", () => {
  it("keeps customer copy separate without destroying authoring notes", () => {
    const notes = "---WRITING_BRIEF_START---private notes---WRITING_BRIEF_END---\nOld short premise.";
    const copy = { title: "Correct title", contentHash: "123", description: "New customer copy." };
    const stored = withCatalogCopy(notes, copy);
    expect(stored).toContain(notes);
    expect(cleanCatalogDescription(stored)).toBe(copy.description);
    expect(readCatalogCopy(stored)).toEqual(copy);
    expect(withCatalogCopy(stored, copy)).toBe(stored);
  });
  it("removes writing briefs and operational blocks but preserves customer paragraphs", () => {
    const raw = '---WRITING_BRIEF_START---\n{"targetAudience":"internal"}\n---WRITING_BRIEF_END---\n\nA forbidden bond.\n\nA dangerous choice.\n\n---COVER_DEFERRED---\n{"coverUrl":"private"}\n---END_COVER_DEFERRED---';
    expect(cleanCatalogDescription(raw)).toBe("A forbidden bond.\n\nA dangerous choice.");
  });
  it("fails closed on unfinished internal blocks", () => {
    expect(cleanCatalogDescription("A real premise.\n\n---PROD_SYNC---\nunfinished metadata")).toBe("A real premise.");
    expect(cleanCatalogDescription("---WRITING_BRIEF_START---secret")).toBe("");
  });
  it("renders generated copy as readable plain text, not markdown", () => {
    expect(cleanCatalogDescription("Meet **Mira** at *Ashmoor*.")).toBe("Meet Mira at Ashmoor.");
  });
  it("strips all supported operational metadata", () => {
    for (const marker of ["CHARACTER_VISUAL_BIBLE", "PROD_SYNC", "TITLE_REPAIR", "QUALITY_DEFERRAL", "COVER_DEFERRED"]) {
      expect(cleanCatalogDescription(`---${marker}---internal---END_${marker}---\nCustomer copy.`)).toBe("Customer copy.");
    }
  });
  it("rejects generic sales filler and internal notes", () => {
    expect(validateCatalogDescription("Discover the captivating world of a masterpiece offers readers an unforgettable journey.")).not.toEqual([]);
  });
  it("grounds the generation request in this manuscript, including later excerpts", () => {
    const prompt = buildCatalogDescriptionPrompt({ title: "The Ember Bond", genre: "Fantasy", content: "# The Ember Bond\nMira enters Ashmoor.\n" + "manuscript ".repeat(6000) });
    expect(prompt).toContain("Mira enters Ashmoor");
    expect(prompt).toContain('Title: "The Ember Bond"');
    expect(prompt).toContain("Do not reveal endings");
    expect(prompt).not.toContain("WRITING_BRIEF_START");
  });
});
