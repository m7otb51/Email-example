// سجادة منسوجة عقدة عقدة. كل وحدة في الشبكة خيط، والنقش يُحسب ولا يُحمّل كصورة.
const PALETTE = {
  dark: { red: [150, 34, 40], deep: [108, 24, 34], wine: [76, 22, 36], navy: [36, 30, 54], white: [226, 212, 192], gold: [214, 168, 84], green: [78, 124, 104], rust: [196, 104, 66] },
  light: { red: [250, 246, 238], deep: [242, 232, 217], wine: [246, 239, 227], navy: [216, 172, 156], white: [186, 92, 84], gold: [224, 184, 112], green: [138, 172, 148], rust: [150, 178, 190] }
};
let C = PALETTE.dark;
const mod = (a, n) => ((a % n) + n) % n;

/** لون الميدالية المثمنة. x وy من المركز، وR نصف الحجم */
function medallion(x, y, R) {
  const ax = Math.abs(x), ay = Math.abs(y), m = Math.max(ax, ay), oct = Math.max(m, (ax + ay) * 0.72);
  if (m >= R) return C.red;
  if (m >= R - 1) return C.navy;
  if (m >= R - 3) return C.red;
  if (m >= R - 4) return C.navy;
  const r = R - 6;
  if (oct > r) { // زوايا بزخرفة مدرجة
    const d = ax + ay - Math.round(r / 0.72);
    return mod(d, 5) < 2 || (mod(ax, 6) < 2 && mod(ay, 6) < 2) ? C.navy : C.deep;
  }
  if (oct > r - 2) return C.navy;
  if (oct > r - 4) return C.red;
  if (oct > r - 9) return mod(Math.round(ax > ay ? ay : ax), 6) < 3 ? C.navy : C.deep;
  if (oct > r - 10) return C.red;
  if (oct > r - 12) return C.navy;
  const q = r - 12;
  if (ax + ay < 5) return ax + ay < 2 ? C.red : C.navy;
  if (ax < 2) return C.red;
  if (ay < 2) return ax > q * 0.55 ? C.navy : C.red;
  // أذرع هندسية متناظرة مثل السدو
  const u = mod(ay, 9), v = mod(ax, 11);
  if (u < 2) return ax < q * 0.85 ? C.navy : C.red;
  if (v < 3) return C.navy;
  if (u === 5 && v > 5 && v < 10) return C.navy;
  return u === 4 && v === 7 ? C.deep : C.red;
}
/** حاشية المعينات: i على طول الحاشية وj عبرها */
function lozenge(i, j, w) {
  const P = 24, a = mod(i, P) - P / 2, b = j - w / 2, d = Math.abs(a) + Math.abs(b) * 1.05, k = mod(Math.floor(i / P), 3);
  const inner = [C.white, C.gold, C.rust][k];
  if (d > 12) return mod(i + j, 4) < 1 ? C.navy : C.wine;
  if (d > 10.5) return C.navy;
  if (d > 8) return [C.red, C.deep, C.red][k];
  if (d > 7) return C.navy;
  if (d > 5) return inner;
  if (d > 3) return Math.abs(a) < 1 || Math.abs(b) < 1 ? C.navy : C.red;
  return d > 1.2 ? inner : C.navy;
}
const SQUIG = ['..##...##.', '.#..#.#..#', '.#...#...#', '..##.#.##.', '....###...', '..##.#.##.', '.#...#...#'];
function squiggle(i, j) {
  const P = 15, x = mod(i, P) - 2, y = j - 2, k = mod(Math.floor(i / P), 3);
  return SQUIG[y]?.[x] === '#' ? [C.white, C.gold, C.green][k] : C.navy;
}
export function paintCarpet(canvas, w, h, dpr, theme = 'dark') {
  C = PALETTE[theme];
  const K = w > 700 ? 2.6 : 2, nx = Math.ceil(w / K), ny = Math.ceil(h / K), px = Math.max(2, Math.round(K * Math.min(dpr, 2)));
  canvas.width = nx * px; canvas.height = ny * px;
  const g = canvas.getContext('2d'), img = g.createImageData(canvas.width, canvas.height), D = img.data;
  const wide = nx > 240, bands = wide ? [5, 24, 3, 11, 3, 3] : [2, 13, 2, 11, 2, 2], edge = []; // حافة، معينات، خط، تعاريج، خط، فراغ
  let acc = 0; for (const b of bands) edge.push(acc += b);
  const inX = nx - 2 * acc, inY = ny - 2 * acc, target = wide ? 88 : 74, cx = Math.max(1, Math.round(inX / target)), cell = inX / cx, cy = Math.max(1, Math.round(inY / cell)), cellY = inY / cy, R = Math.floor(Math.min(cell, cellY) / 2) - 1;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const rowTone = Array.from({ length: ny }, () => 0.98 + rnd() * 0.04), colTone = Array.from({ length: nx }, () => 0.985 + rnd() * 0.03);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const d = Math.min(x, y, nx - 1 - x, ny - 1 - y), side = d === x || d === nx - 1 - x;
    const along = side ? y - Math.floor(ny / 2) : x - Math.floor(nx / 2);
    let c;
    if (d < edge[0]) c = mod(along, 6) < 3 ? C.navy : C.red;
    else if (d < edge[1]) c = lozenge(along + 12, d - edge[0], bands[1] - 1);
    else if (d < edge[2]) c = C.red;
    else if (d < edge[3]) c = squiggle(along + 7, d - edge[2]);
    else if (d < edge[4]) c = mod(along, 4) < 2 ? C.red : C.wine;
    else if (d < edge[5]) c = C.red;
    else {
      const ix = x - acc, iy = y - acc;
      c = medallion(Math.round(mod(ix, cell) - cell / 2), Math.round(mod(iy, cellY) - cellY / 2), R);
    }
    const tone = rowTone[y] * colTone[x] * (0.97 + rnd() * 0.06);
    for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
      // ظل الخيط: أفتح في الوسط وأغمق بين العقد
      const s = tone * (theme === 'light' ? (j === px - 1 ? 0.95 : i === px - 1 ? 0.975 : 1.02) : j === px - 1 ? 0.88 : i === px - 1 ? 0.94 : 1.02), o = ((y * px + j) * canvas.width + x * px + i) * 4;
      D[o] = c[0] * s; D[o + 1] = c[1] * s; D[o + 2] = c[2] * s; D[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}
