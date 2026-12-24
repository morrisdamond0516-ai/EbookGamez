import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks, books } from "@shared/schema";
import { ilike, or, sql } from "drizzle-orm";
import fs from "fs";
import path from "path";

const LIVE = "https://ebookgamez.com";

console.log("=== LOCAL drafts matching Micro ===");
const drafts = await db
  .select({
    id: draftEbooks.id,
    title: draftEbooks.title,
    status: draftEbooks.status,
    coverUrl: draftEbooks.coverUrl,
    genre: draftEbooks.genre,
  })
  .from(draftEbooks)
  .where(ilike(draftEbooks.title, "%Micro%"));
for (const d of drafts) {
  console.log(
    d.id,
    d.status,
    d.coverUrl?.split("/").pop(),
    "|",
    d.title?.slice(0, 80),
  );
}

console.log("\n=== LOCAL catalog books matching Micro ===");
try {
  const localBooks = await db
    .select({
      id: books.id,
      title: books.title,
      coverUrl: books.coverUrl,
      sourceDraftId: books.sourceDraftId,
    })
    .from(books)
    .where(ilike(books.title, "%Micro%"));
  for (const b of localBooks) {
    console.log(
      b.id,
      "src",
      b.sourceDraftId,
      b.coverUrl?.split("/").pop(),
      "|",
      b.title?.slice(0, 80),
    );
  }
} catch (e: any) {
  console.log("local books query failed", e.message);
}

console.log("\n=== LIVE search Micro ===");
const live = await (
  await fetch(`${LIVE}/api/books?search=${encodeURIComponent("Mastering Micro")}&limit=50`)
).json();
const list = Array.isArray(live) ? live : live.books || [];
for (const b of list) {
  console.log(
    b.id,
    "src",
    b.sourceDraftId,
    b.coverUrl?.split("/").pop(),
    "|",
    b.title?.slice(0, 80),
  );
}

// Check if Micro-Habits cover exists on live for assigning to #100
const habitFile = "ai-overlay-38-1771409197390.png";
for (const p of [`/objstore/covers/${habitFile}`, `/uploads/covers/${habitFile}`]) {
  const r = await fetch(`${LIVE}${p}`, { method: "HEAD", signal: AbortSignal.timeout(15000) });
  console.log("habit cover on live", r.status, p);
}

const localHabit = path.join("uploads", "covers", habitFile);
console.log("habit cover local disk", fs.existsSync(localHabit), localHabit);
