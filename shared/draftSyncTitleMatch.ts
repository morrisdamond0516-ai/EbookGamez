/**
 * Title matching for pull-from-live and receive-draft-sync.
 * Exact current title must win before any previous/old title, because a retired
 * title can now belong to a different book.
 */

export type LocalTitleRecord = {
  id: number;
  title: string;
  previousTitles?: string[];
};

export function normalizeSyncTitle(title: string | null | undefined): string {
  return String(title || "").trim().toLowerCase();
}

export function titlesEqualForSync(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const left = normalizeSyncTitle(a);
  return left.length >= 2 && left === normalizeSyncTitle(b);
}

export function findExactTitleRecord<T extends { title: string }>(
  records: T[],
  title: string,
): T | undefined {
  return records.find((row) => titlesEqualForSync(row.title, title));
}

/**
 * Previous-title fallback is only for a leftover pre-rename copy of the same book.
 * Refuse it when the old title currently belongs to a different book.
 */
export function canMatchPreviousSyncTitle(params: {
  incomingTitle: string;
  previousTitle: string;
  localRecords: LocalTitleRecord[];
  reservedCurrentTitles?: string[];
}): boolean {
  const incoming = normalizeSyncTitle(params.incomingTitle);
  const previous = normalizeSyncTitle(params.previousTitle);
  if (incoming.length < 2 || previous.length < 2 || incoming === previous) return false;

  const reserved = new Set(
    (params.reservedCurrentTitles || []).map(normalizeSyncTitle).filter((t) => t.length >= 2),
  );
  if (reserved.has(previous) && reserved.has(incoming)) {
    return false;
  }

  const vacatedByOtherBook = params.localRecords.some((row) => {
    if (titlesEqualForSync(row.title, previous)) return false;
    return (row.previousTitles || []).some((t) => titlesEqualForSync(t, previous));
  });
  if (vacatedByOtherBook) return false;

  return true;
}

export function choosePreviousTitleFallback<T extends LocalTitleRecord>(params: {
  incomingTitle: string;
  previousTitles: string[];
  localRecords: T[];
  reservedCurrentTitles?: string[];
}): { record: T; previousTitle: string } | undefined {
  for (const previousTitle of params.previousTitles) {
    if (
      !canMatchPreviousSyncTitle({
        incomingTitle: params.incomingTitle,
        previousTitle,
        localRecords: params.localRecords,
        reservedCurrentTitles: params.reservedCurrentTitles,
      })
    ) {
      continue;
    }
    const record = findExactTitleRecord(params.localRecords, previousTitle);
    if (record) return { record, previousTitle };
  }
  return undefined;
}
