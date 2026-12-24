import sharp from "sharp";

const after =
  "tmp/kids-kdp-review/border-fix-demo/725-Captain-Whiskers-and-the-Pirate-Moon__AFTER-fill.jpg";
const before =
  "tmp/kids-kdp-review/border-fix-demo/725-Captain-Whiskers-and-the-Pirate-Moon__BEFORE-letterbox.jpg";

for (const p of [before, after]) {
  const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width!,
    h = info.height!,
    ch = info.channels!;
  const lum = (x: number, y: number) => {
    const i = (y * w + x) * ch;
    return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  };
  // row average luminance for first/last 80 rows
  const rowAvg = (y: number) => {
    let s = 0;
    for (let x = 0; x < w; x += 8) s += lum(x, y);
    return s / Math.ceil(w / 8);
  };
  const top: number[] = [];
  const bot: number[] = [];
  for (let y = 0; y < 80; y++) top.push(Math.round(rowAvg(y)));
  for (let y = 0; y < 80; y++) bot.push(Math.round(rowAvg(h - 1 - y)));
  // how many leading rows stay very dark
  let topDark = 0;
  for (const v of top) {
    if (v < 25) topDark++;
    else break;
  }
  let botDark = 0;
  for (const v of bot) {
    if (v < 25) botDark++;
    else break;
  }
  console.log(p.split(/[/\\]/).pop(), `${w}x${h}`, `topDarkRows=${topDark}`, `botDarkRows=${botDark}`, `top0-5=${top.slice(0, 5)}`, `bot0-5=${bot.slice(0, 5)}`);
}
