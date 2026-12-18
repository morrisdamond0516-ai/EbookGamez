import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyOriginalArtPreview,
  formatDescriptionWithWritingBrief,
  getCreativeDirectionForDraft,
  isCompletedMultiAuthorOutline,
  isDuplicateTitle,
  isOriginalArtPreviewStyle,
  parseResearchedTitleIdeas,
} from "../server/contentStudio";

describe("researched title outlines and writing guidance", () => {
  it("parses and preserves outlines (including array outlines) for the writing pipeline", () => {
    const raw = JSON.stringify({
      ideas: [
        {
          title: "Saltwater Ledger",
          genre: "Mystery",
          topic: "An auditor uncovers forged shipping manifests in a fogbound port.",
          description: "A brisk maritime mystery set in a working harbor.",
          outline: [
            "Act 1: Harbor audit reveals a missing cargo manifest.",
            "Act 2: Witness disappears before the dockside hearing.",
            "Act 3: Ledger cipher exposes the smuggling ring.",
          ],
          source: "trending",
          rationale: "Distinctive setting with clear visual cover hooks.",
          writingBrief: {
            targetAudience: "Cozy and procedural mystery readers",
            marketRationale: "Grounded workplace mysteries with strong sense of place",
            toneAndVoice: "Crisp third-person limited",
            dialogueGuidance: "Dry, clipped dockworker banter",
            characterVoices: ["Maren: precise, observant"],
            narrativeBeats: ["Missing manifest", "Storm confrontation"],
            themes: ["Accountability", "Community loyalty"],
          },
        },
      ],
    });

    const ideas = parseResearchedTitleIdeas(raw);
    expect(ideas).toHaveLength(1);
    expect(ideas[0].outline).toContain("Act 1: Harbor audit reveals a missing cargo manifest.");
    expect(ideas[0].writingBrief?.outlineGuidance).toBe(ideas[0].outline);

    const storedDescription = formatDescriptionWithWritingBrief(
      ideas[0].writingBrief!,
      ideas[0].description,
    );
    const direction = getCreativeDirectionForDraft({
      title: ideas[0].title,
      topic: ideas[0].topic,
      description: storedDescription,
    });
    expect(direction).toContain("RESEARCHED BOOK OUTLINE");
    expect(direction).toContain("Ledger cipher exposes the smuggling ring.");
  });

  it("does not treat a researched outline mentioning techniques as a completed multi-author outline", () => {
    const researchedOutline =
      "Part 1: Breathing techniques for busy mornings.\nPart 2: Study techniques and spaced recall practice.\nPart 3: Weekly reflection exercises for lasting focus.";
    expect(isCompletedMultiAuthorOutline(researchedOutline, null)).toBe(false);

    const completedOutline = `${researchedOutline}\n\n<!-- Story Architect Multi-Author Pipeline -->`;
    expect(isCompletedMultiAuthorOutline(completedOutline, null)).toBe(true);
  });

  it("rejects exact, near, and signature-phrase collisions against the full catalog set", () => {
    const existing = new Set([
      "midnight orchard",
      "secrets of the brass clockwork automaton",
    ]);

    expect(isDuplicateTitle("Midnight Orchard", existing)).toBe(true);
    expect(isDuplicateTitle("The Brass Clockwork Automaton Chronicles", existing)).toBe(true);
    expect(isDuplicateTitle("Saffron and Saltwater", existing)).toBe(false);
  });
});

describe("opt-in original art and typography controls", () => {
  it("allows only supported text-free styles for original art previews", () => {
    expect(isOriginalArtPreviewStyle("cinematic-openai")).toBe(true);
    expect(isOriginalArtPreviewStyle("vivid-atmospheric")).toBe(true);
    expect(isOriginalArtPreviewStyle("dalle3-vivid")).toBe(true);
    expect(isOriginalArtPreviewStyle("test-style-b")).toBe(false);
    expect(isOriginalArtPreviewStyle("full-ai-auto")).toBe(false);
    expect(isOriginalArtPreviewStyle("")).toBe(false);
  });

  it("rejects applying an unknown or expired preview token", async () => {
    await expect(
      applyOriginalArtPreview(999999, "nonexistent-preview-token"),
    ).rejects.toThrow(/expired/i);
  });

  it("keeps both Cover Review AI options off by default and enforces server-side opt-in guards", () => {
    const uiSource = fs.readFileSync(
      path.join(process.cwd(), "client/src/pages/batch-cover-review.tsx"),
      "utf8",
    );
    const routesSource = fs.readFileSync(
      path.join(process.cwd(), "server/routes.ts"),
      "utf8",
    );

    expect(uiSource).toContain("const [originalArtEnabled, setOriginalArtEnabled] = useState(false);");
    expect(uiSource).toContain("const [originalTypographyEnabled, setOriginalTypographyEnabled] = useState(false);");
    expect(uiSource).toContain('data-testid="button-original-art-apply"');
    expect(uiSource).toContain('data-testid="button-original-art-discard"');

    expect(routesSource).toContain('if (req.body?.originalArtEnabled !== true)');
    expect(routesSource).toContain('if (req.body?.originalTypographyEnabled !== true)');
  });
});
