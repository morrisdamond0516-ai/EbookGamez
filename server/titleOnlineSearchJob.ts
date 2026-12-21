/**
 * Background full-library online title search.
 * One explicit admin start checks every eligible non-classic title.
 * Does not rename books.
 */
import { runLibraryTitleAudit, type TitleOnlineProgress } from "./titleAudit";

export type TitleOnlineSearchStatus = TitleOnlineProgress & {
  running: boolean;
  startedAt?: string;
  finishedAt?: string;
  scanScope?: string;
  error?: string;
};

const emptyProgress: TitleOnlineProgress = {
  requestedTitles: 0,
  checkedTitles: 0,
  checkedBothCatalogs: 0,
  failedTitles: 0,
  partialTitles: 0,
  sourcesChecked: [],
};

let current: TitleOnlineSearchStatus = {
  running: false,
  ...emptyProgress,
};
let inFlight: Promise<void> | null = null;

export function getTitleOnlineSearchStatus(): TitleOnlineSearchStatus {
  return current;
}

export function startTitleOnlineSearch(): TitleOnlineSearchStatus {
  if (inFlight) return current;

  current = {
    running: true,
    startedAt: new Date().toISOString(),
    ...emptyProgress,
  };

  inFlight = (async () => {
    try {
      const store = await runLibraryTitleAudit({
        includeExternalCatalog: true,
        onOnlineProgress: (progress) => {
          current = {
            ...current,
            ...progress,
            running: true,
          };
        },
      });
      current = {
        running: false,
        startedAt: current.startedAt,
        finishedAt: new Date().toISOString(),
        scanScope: store.scanScope,
        requestedTitles: store.onlineResearch?.requestedTitles || 0,
        checkedTitles: store.onlineResearch?.checkedTitles || 0,
        checkedBothCatalogs: store.onlineResearch?.checkedBothCatalogs || 0,
        failedTitles: store.onlineResearch?.failedTitles || 0,
        partialTitles: store.onlineResearch?.partialTitles || 0,
        sourcesChecked: store.onlineResearch?.sourcesChecked || [],
      };
    } catch (error: any) {
      current = {
        ...current,
        running: false,
        finishedAt: new Date().toISOString(),
        error: error?.message || "Online title search failed",
      };
    } finally {
      inFlight = null;
    }
  })();

  return current;
}
