import { beforeEach, describe, expect, it, vi } from "vitest";

const { auditState, mockDb } = vi.hoisted(() => {
  const auditState: {
    draft: Record<string, any> | null;
    catalog: Record<string, any> | null;
  } = { draft: null, catalog: null };

  const mockDb = {
    select: vi.fn((selection?: unknown) => ({
      from: vi.fn().mockReturnThis(),
      where: vi.fn(async () => {
        if (selection) {
          return auditState.catalog ? [{ id: auditState.catalog.id }] : [];
        }
        return auditState.draft ? [auditState.draft] : [];
      }),
    })),
    update: vi.fn(() => ({
      set: vi.fn((patch: Record<string, unknown>) => ({
        where: vi.fn(async () => {
          const target = "visible" in patch ? auditState.catalog : auditState.draft;
          if (target) Object.assign(target, patch);
          return [];
        }),
      })),
    })),
  };

  return { auditState, mockDb };
});

vi.mock("./storage", () => ({
  db: mockDb,
  pool: {},
  storage: {},
  DatabaseStorage: class {},
}));

import {
  reauditPublishedDrafts,
  runPublishPipelineGate,
} from "./contentStudio";

function educationalManuscript(): string {
  return [
    "# Fractions for Grade 5",
    "",
    "## Chapter 1: Understanding Fractions",
    "Learning Objectives: identify a fraction and explain what its parts represent.",
    "A fraction describes equal parts of a whole. The numerator counts selected parts,",
    "and the denominator counts all equal parts. For example, three of four equal pieces",
    "are written as 3/4. Use the model to explain why the pieces must have equal size.",
    "",
    "## Practice",
    "",
    "### Practice A: Name the Fraction",
    "1. Draw a shape divided into four equal parts and shade three.",
  ].join("\n");
}

function seedPublishedBook() {
  auditState.draft = {
    id: 41,
    title: "Fractions for Grade 5",
    topic: null,
    genre: "Textbooks",
    description: null,
    outline: null,
    content: educationalManuscript(),
    coverUrl: null,
    backgroundUrl: null,
    pdfUrl: null,
    status: "published",
    publishedAt: new Date("2026-01-12T10:30:00.000Z"),
  };
  auditState.catalog = {
    id: 901,
    sourceDraftId: 41,
    visible: true,
  };
}

describe("Content Studio published quality audits", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seedPublishedBook();
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((callback: () => void) => {
      callback();
      return 0;
    }) as typeof setTimeout);
  });

  it("keeps educational manuscripts and publication/catalog state unchanged in dry runs", async () => {
    const before = structuredClone({
      draft: auditState.draft,
      catalog: auditState.catalog,
    });

    const result = await reauditPublishedDrafts({
      draftIds: [41],
      dryRun: true,
      verifyGenre: false,
      dialogueCheck: false,
    });

    expect(result).toMatchObject({
      scanned: 1,
      failed: 1,
      demoted: 0,
      results: [{ id: 41, demoted: false }],
    });
    expect(auditState).toEqual(before);
  });

  it("applies empty instructional shell repairs only when explicitly enabled", async () => {
    const originalContent = auditState.draft!.content;

    const defaultGate = await runPublishPipelineGate(auditState.draft!, {
      verifyGenre: false,
      dialogueCheck: false,
    });

    expect(defaultGate.pass).toBe(false);
    expect(auditState.draft!.content).toBe(originalContent);

    await runPublishPipelineGate(auditState.draft!, {
      verifyGenre: false,
      dialogueCheck: false,
      allowDeterministicRepairs: true,
    });

    expect(auditState.draft!.content).not.toBe(originalContent);
    expect(auditState.draft!.content).not.toContain("\n## Practice\n");
    expect(auditState.draft!.status).toBe("published");
    expect(auditState.draft!.publishedAt).toEqual(new Date("2026-01-12T10:30:00.000Z"));
    expect(auditState.catalog!.visible).toBe(true);
  });
});
