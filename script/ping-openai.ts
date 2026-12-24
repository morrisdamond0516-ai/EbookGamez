import "./load-env.ts";
import OpenAI from "openai";

async function main() {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    console.error("NO_OPENAI_API_KEY");
    process.exit(2);
  }
  const client = new OpenAI({ apiKey: key });
  const r = await client.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: "Reply with OK only" }],
    max_tokens: 5,
  });
  console.log("PING_OK", r.choices[0]?.message?.content?.trim());
}

main().catch((e) => {
  console.error("PING_FAIL", e?.message || e);
  if (e?.cause) console.error("CAUSE", e.cause?.message || e.cause?.code || e.cause);
  process.exit(1);
});
