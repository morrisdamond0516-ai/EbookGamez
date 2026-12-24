import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks, books } from "../shared/schema";
import { eq, sql } from "drizzle-orm";

/** Only titles from the two user-chosen priority lists */
const CHOSEN: { catalogId: number; title: string; kind: string }[] = [
  { catalogId: 665, title: "Complete Home Electrical", kind: "diy" },
  { catalogId: 730, title: "Plumbing Fundamentals", kind: "diy-empty" },
  { catalogId: 735, title: "HVAC Fundamentals", kind: "diy-empty" },
  { catalogId: 370, title: "Home EV Charging", kind: "diy" },
  { catalogId: 566, title: "Product Photography", kind: "howto" },
  { catalogId: 452, title: "Sell Digital Products Canva", kind: "howto" },
  { catalogId: 323, title: "GLP-1 Weight Loss", kind: "health-hold" },
  { catalogId: 181, title: "Perimenopause", kind: "health-hold" },
  { catalogId: 501, title: "High-Protein Meal Prep", kind: "cookbook" },
  { catalogId: 199, title: "Nervous System Reset", kind: "workbook" },
  { catalogId: 303, title: "ADHD Workbook", kind: "workbook" },
  { catalogId: 227, title: "Dopamine Reset", kind: "selfhelp" },
  { catalogId: 401, title: "Kawaii Coloring", kind: "coloring-kids" },
  { catalogId: 261, title: "Cozy Fantasy Coloring", kind: "coloring" },
  { catalogId: 429, title: "Mindful Mandalas", kind: "coloring" },
  { catalogId: 658, title: "House That Remembers", kind: "fiction-ready" },
  { catalogId: 711, title: "Neighbor's Lie", kind: "fiction-ready" },
  { catalogId: 713, title: "Last Upload", kind: "fiction-ready" },
  { catalogId: 530, title: "Anxious Attachment", kind: "selfhelp" },
  { catalogId: 670, title: "Anxiety Workbook", kind: "workbook" },
  { catalogId: 536, title: "Air Fryer Mediterranean", kind: "cookbook" },
  { catalogId: 620, title: "Bookshop on Maple Street", kind: "fiction-ready" },
  { catalogId: 666, title: "Watercolor Beginners", kind: "howto-visual" },
  { catalogId: 709, title: "Kindergarten Reading Writing", kind: "children-edu" },
  { catalogId: 698, title: "Grade 1 Mathematics", kind: "children-edu" },
  { catalogId: 466, title: "Meal Prep GLP-1", kind: "health-hold" },
  { catalogId: 678, title: "Dancing in the Rain", kind: "fiction-ready" },
  { catalogId: 626, title: "Memory Merchant", kind: "fiction-ready" },
];

function chapters(content: string): number[] {
  return [...new Set([...content.matchAll(/^#{1,3}\s*Chapter\s+(\d+)\b/gim)].map((m) => +m[1]))].sort(
    (a, b) => a - b,
  );
}

async function resolveDraft(catalogId: number, titleHint: string) {
  const [book] = await db.select().from(books).where(eq(books.id, catalogId)).limit(1);
  // Prefer title match over local catalog ID (IDs often mismatch)
  const byTitle = await db
    .select()
    .from(draftEbooks)
    .where(sql`${draftEbooks.title} ilike ${"%" + titleHint.slice(0, 22) + "%"} AND length(coalesce(${draftEbooks.content},'')) > 500`)
    .orderBy(sql`length(coalesce(${draftEbooks.content}, '')) desc`)
    .limit(3);

  let draft = byTitle[0] || null;
  if (book?.sourceDraftId) {
    const [byId] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, book.sourceDraftId)).limit(1);
    const titleOk =
      byId &&
      (byId.title.toLowerCase().includes(titleHint.slice(0, 12).toLowerCase()) ||
        titleHint.toLowerCase().includes((byId.title || "").slice(0, 12).toLowerCase()));
    if (titleOk && (byId.content || "").length > 500) draft = byId;
  }
  return { book, draft };
}

async function main() {
  console.log("CHOSEN LIST STATUS\n");
  for (const item of CHOSEN) {
    const { book, draft } = await resolveDraft(item.catalogId, item.title);
    const c = draft?.content || "";
    const words = c.trim() ? c.trim().split(/\s+/).length : 0;
    const ch = chapters(c);
    const ill = (c.match(/\[ILLUSTRATION:/gi) || []).length;
    const localTitle = book?.title || "(no local catalog row)";
    const mismatch =
      book &&
      !book.title.toLowerCase().includes(item.title.slice(0, 10).toLowerCase()) &&
      !item.title.toLowerCase().includes(book.title.slice(0, 10).toLowerCase());

    console.log(`#${item.catalogId} [${item.kind}] ${item.title}`);
    console.log(
      `  localBook="${localTitle.slice(0, 50)}" mismatch=${!!mismatch} draft=${draft?.id ?? "NONE"} words=${words} ch=${ch.length ? ch[0] + "-" + ch[ch.length - 1] : "-"} ill=${ill}`,
    );
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
