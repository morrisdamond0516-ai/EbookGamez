import sharp from "sharp";
import fs from "fs";

const paths = [
  "tmp/kids-kdp-review/725-Captain-Whiskers-and-the-Pirate-Moon.png",
  "tmp/kids-kdp-review/723-The-Clockwork-Forest.png",
  "tmp/kids-kdp-review/724-Luna-Ortiz-and-the-Unbuttoning-Stars.png",
  "tmp/kids-kdp-review/696-The-Secret-Library-Under-the-Stairs-A-C.png",
];

for (const p of paths) {
  if (!fs.existsSync(p)) {
    console.log("missing", p);
    continue;
  }
  const meta = await sharp(p).metadata();
  const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width!,
    h = info.height!,
    ch = info.channels!;
  const px = (x: number, y: number) => {
    const i = (y * w + x) * ch;
    return [data[i], data[i + 1], data[i + 2]] as const;
  };
  const lum = ([r, g, b]: readonly [number, number, number]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // measure how many pixels from edge until brightness jumps (border thickness)
  const edgeDepth = (dir: "top" | "bottom" | "left" | "right") => {
    const max = dir === "top" || dir === "bottom" ? Math.floor(h / 3) : Math.floor(w / 3);
    const samples = 7;
    let depth = 0;
    for (let d = 0; d < max; d++) {
      let dark = 0;
      for (let s = 0; s < samples; s++) {
        const t = (s + 1) / (samples + 1);
        let c: readonly [number, number, number];
        if (dir === "top") c = px(Math.floor(w * t), d);
        else if (dir === "bottom") c = px(Math.floor(w * t), h - 1 - d);
        else if (dir === "left") c = px(d, Math.floor(h * t));
        else c = px(w - 1 - d, Math.floor(h * t));
        if (lum(c) < 35) dark++;
      }
      if (dark >= samples - 1) depth = d + 1;
      else break;
    }
    return depth;
  };
  const depths = {
    top: edgeDepth("top"),
    bottom: edgeDepth("bottom"),
    left: edgeDepth("left"),
    right: edgeDepth("right"),
  };
  const trimmed = await sharp(p)
    .trim({ background: "#0a0a0a", threshold: 28 })
    .toBuffer({ resolveWithObject: true });
  console.log(
    p.split(/[/\\]/).pop(),
    `${meta.width}x${meta.height}`,
    "borderPx",
    depths,
    `trim→${trimmed.info.width}x${trimmed.info.height}`,
  );
}
