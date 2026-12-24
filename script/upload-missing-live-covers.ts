/**
 * Upload missing local cover files for specific live books, then set coverUrl.
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import { db } from "../server/storage";
import { draftEbooks } from "@shared/schema";
import { eq } from "drizzle-orm";

const LIVE = "https://ebookgamez.com";
const ADMIN = process.env.ADMIN_PASSWORD!;

const JOBS = [
  { liveId: 604, draftId: 648 },
  { liveId: 601, draftId: 646 },
  { liveId: 594, draftId: 619 },
];

async function main() {
  const login = await fetch(`${LIVE}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: ADMIN }),
  });
  const { token } = (await login.json()) as { token: string };

  for (const job of JOBS) {
    const [d] = await db
      .select({
        id: draftEbooks.id,
        title: draftEbooks.title,
        coverUrl: draftEbooks.coverUrl,
        genre: draftEbooks.genre,
      })
      .from(draftEbooks)
      .where(eq(draftEbooks.id, job.draftId));
    if (!d?.coverUrl) {
      console.error("no cover draft", job.draftId);
      continue;
    }
    const file = d.coverUrl.split("/").pop()!;
    const localPath = path.join("uploads", "covers", file);
    if (!fs.existsSync(localPath)) {
      console.error("missing file", localPath);
      continue;
    }
    const buf = fs.readFileSync(localPath);
    const up = await fetch(`${LIVE}/api/admin/receive-cover-file`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": token,
      },
      body: JSON.stringify({
        filename: file,
        dataBase64: buf.toString("base64"),
      }),
      signal: AbortSignal.timeout(120000),
    });
    const upText = await up.text();
    console.log("upload", file, up.status, upText.slice(0, 100));

    const liveBook = await (await fetch(`${LIVE}/api/books/${job.liveId}`)).json();
    if (liveBook.title?.trim().toLowerCase() !== d.title?.trim().toLowerCase()) {
      console.error("title mismatch", liveBook.title, d.title);
      continue;
    }
    const patch: Record<string, string> = {
      coverUrl: `/objstore/covers/${file}`,
    };
    if (d.genre) patch.genre = d.genre;
    const resp = await fetch(`${LIVE}/api/books/${job.liveId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": token,
      },
      body: JSON.stringify(patch),
    });
    console.log("patch", job.liveId, resp.status, (await resp.text()).slice(0, 80));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
