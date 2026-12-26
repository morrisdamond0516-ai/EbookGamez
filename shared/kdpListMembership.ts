import {
  KDP_UPLOAD_NOW,
  KDP_FIX_LATER,
  KDP_KIDS_UPLOAD_NOW,
  KDP_KIDS_FIX_LATER,
  KDP_HOLIDAY_UPLOAD_NOW,
  KDP_HOLIDAY_QUALITY_HOLD,
  KDP_MONEY_PRIORITY,
  KDP_MONEY_QUALITY_HOLD,
} from "./kdpQueues";

const LISTS: [string, { draftId: number }[]][] = [
  ["KDP Upload Now", KDP_UPLOAD_NOW],
  ["Money Priority (KDP + D2D)", KDP_MONEY_PRIORITY],
  ["KDP Kids Upload Now", KDP_KIDS_UPLOAD_NOW],
  ["KDP Holiday Upload Now", KDP_HOLIDAY_UPLOAD_NOW],
  ["KDP Fix Later", KDP_FIX_LATER],
  ["KDP Kids Fix Later", KDP_KIDS_FIX_LATER],
  ["KDP Holiday Quality Hold", KDP_HOLIDAY_QUALITY_HOLD as { draftId: number }[]],
  ["Money Quality Hold", KDP_MONEY_QUALITY_HOLD as { draftId: number }[]],
];

let byDraft: Map<number, string[]> | null = null;

/** Names of the KDP / Draft2Digital upload lists a book is on (empty when it is on none). */
export function kdpListsForDraft(draftId: number): string[] {
  if (!byDraft) {
    byDraft = new Map();
    for (const [name, items] of LISTS) {
      for (const item of items) {
        const names = byDraft.get(item.draftId) || [];
        if (!names.includes(name)) names.push(name);
        byDraft.set(item.draftId, names);
      }
    }
  }
  return byDraft.get(draftId) || [];
}
