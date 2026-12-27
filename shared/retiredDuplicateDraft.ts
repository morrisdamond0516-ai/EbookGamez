/** Parked leftover copies of renamed books. The app never designed this status. */
export const RETIRED_DUPLICATE_STATUS = "duplicate";

export function isRetiredDuplicateStatus(status: string | null | undefined): boolean {
  return String(status || "").trim().toLowerCase() === RETIRED_DUPLICATE_STATUS;
}

export function retiredDuplicateRenameMessage(description?: string | null): string {
  const match = String(description || "").match(/"originalId"\s*:\s*(\d+)/);
  if (match) {
    return `This is a leftover copy. Rename published draft #${match[1]} instead.`;
  }
  return "This is a leftover copy of a renamed book. Rename the published book instead.";
}
