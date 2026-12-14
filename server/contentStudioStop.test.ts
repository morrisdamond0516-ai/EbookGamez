import { beforeEach, describe, expect, it, vi } from "vitest";

const { providerState, mockDb } = vi.hoisted(() => {
  const providerState: {
    imageGenerate: ReturnType<typeof vi.fn>;
    chatCreate: ReturnType<typeof vi.fn>;
    imageEdit: ReturnType<typeof vi.fn>;
    signal: AbortSignal | null;
    started: (() => void) | null;
  } = {
    imageGenerate: vi.fn(),
    chatCreate: vi.fn(),
    imageEdit: vi.fn(),
    signal: null,
    started: null,
  };

  const mockDb = {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(async () => []),
      })),
    })),
    update: vi.fn(() => ({
      set: vi.fn(() => ({
        where: vi.fn(async () => []),
      })),
    })),
  };

  return { providerState, mockDb };
});

vi.mock("openai", () => ({
  default: class MockOpenAI {
    chat = { completions: { create: providerState.chatCreate } };
    images = {
      generate: providerState.imageGenerate,
      edit: providerState.imageEdit,
    };
  },
  toFile: vi.fn(),
}));

vi.mock("./storage", () => ({
  db: mockDb,
  pool: {},
  storage: {},
  DatabaseStorage: class {},
}));

import {
  generateIllustrations,
  getIllustrationProgress,
  stopIllustrationGeneration,
} from "./contentStudio";

describe("Content Studio emergency stop", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    providerState.signal = null;
    providerState.started = null;
    providerState.imageGenerate.mockImplementation((_params: unknown, options: { signal?: AbortSignal }) => {
      providerState.signal = options.signal || null;
      providerState.started?.();
      return new Promise((_resolve, reject) => {
        options.signal?.addEventListener(
          "abort",
          () => reject(Object.assign(new Error("Provider request aborted"), { name: "AbortError" })),
          { once: true },
        );
      });
    });
  });

  it("aborts an active image request and does not write its result to the database", async () => {
    let markStarted!: () => void;
    const requestStarted = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    providerState.started = markStarted;

    const generation = generateIllustrations(
      "## Chapter 1: Visual Models\n\n[ILLUSTRATION: A labeled fraction diagram.]",
      "Textbooks",
      "Fractions for Grade 5",
      41,
    );

    await requestStarted;
    expect(providerState.signal).toBeInstanceOf(AbortSignal);
    expect(getIllustrationProgress()).toMatchObject({ running: true, activeGenerationScopes: 1 });

    stopIllustrationGeneration();

    await expect(generation).rejects.toMatchObject({ name: "AbortError" });
    expect(providerState.signal?.aborted).toBe(true);
    expect(mockDb.update).not.toHaveBeenCalled();
    expect(getIllustrationProgress()).toMatchObject({ running: false, stopping: false, stopped: true });
  });
});
