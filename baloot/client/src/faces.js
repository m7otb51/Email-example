// رسوم الورق: كلها أصلية ومرسومة هنا، دون صور أو خطوط خارجية.
const RED = '#c4161c', INK = '#15151a', GOLD = '#f0bf2b', BLUE = '#23356f', SKIN = '#fbe9d6', WHITE = '#fffdf8';
const color = s => (s === 'H' || s === 'D' ? RED : INK);

// كل نوع داخل مربع 100×100 مركزه 50،50
const PIP = {
  H: 'M50 92C40 76 8 58 8 32C8 16 20 8 31 8C41 8 48 15 50 25C52 15 59 8 69 8C80 8 92 16 92 32C92 58 60 76 50 92Z',
  D: 'M50 4C58 22 70 38 84 50C70 62 58 78 50 96C42 78 30 62 16 50C30 38 42 22 50 4Z',
  S: 'M50 5C56 24 91 38 91 62C91 76 80 83 70 83C62 83 56 79 53 72C54 84 58 91 66 96H34C42 91 46 84 47 72C44 79 38 83 30 83C20 83 9 76 9 62C9 38 44 24 50 5Z',
  C: 'M50 5C62 5 71 14 71 25C71 33 67 39 61 43C65 41 69 40 74 40C86 40 94 49 94 60C94 72 85 80 74 80C64 80 56 74 53 66C54 82 58 91 66 96H34C42 91 46 82 47 66C44 74 36 80 26 80C15 80 6 72 6 60C6 49 14 40 26 40C31 40 35 41 39 43C33 39 29 33 29 25C29 14 38 5 50 5Z'
};
export const pip = (s, x, y, size, flip = false, fill = color(s)) =>
  `<path fill="${fill}" d="${PIP[s]}" transform="translate(${x} ${y})${flip ? ' rotate(180)' : ''} scale(${size / 100}) translate(-50 -50)"/>`;

// أرقام الزوايا بخطوط ذات أطراف، في مربع 30×44
const GLYPH = {
  A: 'M4 42L14.5 3H16L26 42M8.5 28H21.5M0 42H9M21 42H30', K: 'M7 2V42M26 2L8 25M13 19L25 42M1 2H13M1 42H13M20 2H30M19 42H30',
  Q: 'M15 2C6 2 3 10 3 21S6 40 15 40S27 32 27 21S24 2 15 2ZM10 31C16 29 19 41 28 42', J: 'M20 2V30C20 38 17 42 11 42C5 42 3 38 3 32M12 2H27',
  T: 'M5 3V42M0 8L5 3M0 42H10M22 2C16 2 14 8 14 22S16 42 22 42S30 36 30 22S28 2 22 2Z',
  9: 'M25 15C25 23 21 27 15 27S4 22 4 15S8 2 15 2S26 8 26 20C26 34 21 42 13 42C9 42 6 40 5 36',
  8: 'M15 20C9 20 6 16 6 11S9 2 15 2S24 6 24 11S21 20 15 20C8 20 3 25 3 31S7 42 15 42S27 37 27 31S22 20 15 20Z', 7: 'M4 9V3H26C18 14 13 26 12 42'
};
const glyph = (r, x, y, k, c) => `<path transform="translate(${x} ${y}) scale(${k})" d="${GLYPH[r]}" fill="none" stroke="${c}" stroke-width="4.6" stroke-linejoin="round"/>`;

const SPOTS = {
  7: [[0, 0], [2, 0], [0, 3], [2, 3], [0, 6], [2, 6], [1, 1.5]], 8: [[0, 0], [2, 0], [0, 3], [2, 3], [0, 6], [2, 6], [1, 1.5], [1, 4.5]],
  9: [[0, 0], [2, 0], [0, 2], [2, 2], [0, 4], [2, 4], [0, 6], [2, 6], [1, 3]], T: [[0, 0], [2, 0], [0, 2], [2, 2], [0, 4], [2, 4], [0, 6], [2, 6], [1, 1], [1, 5]]
};

/** نصف صورة، تُكرر مقلوبة. المساحة 150×141 والوسط أسفلها. */
function court(r, s) {
  const alt = s === 'S' || s === 'D', a = alt ? RED : BLUE, b = alt ? BLUE : RED, hair = r === 'Q' ? (alt ? '#2a2422' : '#d9a521') : alt ? '#d9a521' : '#e9e4da';
  const L = `stroke="${INK}" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"`, P = (d, f, x = '') => `<path d="${d}" fill="${f}" ${L} ${x}/>`, l = (d, w = 1.4, c = INK) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  let o = '';
  // الرداء: كتفان بنقش سدو ولوح أوسط
  o += P('M2 141C4 118 14 101 34 93L58 84H92L116 93C136 101 146 118 148 141Z', a);
  for (let i = 0; i < 4; i++) for (const m of [0, 1]) {
    const x = m ? 150 - (16 + i * 9) : 16 + i * 9, y = 128 - i * 9;
    o += `<path d="M${x} ${y - 7}l5.5 7l-5.5 7l-5.5 -7z" fill="${GOLD}" ${L}/><circle cx="${x}" cy="${y}" r="1.7" fill="${b}"/>`;
  }
  for (const m of [0, 1]) o += `<g ${m ? 'transform="translate(150 0) scale(-1 1)"' : ''}>${l('M30 141C32 126 40 112 54 101', 5, WHITE)}${l('M30 141C32 126 40 112 54 101', 5, INK).replace('stroke-width="5"', 'stroke-width="1.6" stroke-dasharray="1 5"')}${l('M27 141C29 124 38 109 53 98')}${l('M33.500 141C35 128 43 115 56 104')}</g>`;
  o += P('M56 88L75 141H75L94 88L88 82H62Z', GOLD) + P('M56 88L48 141H102L94 88L75 118Z', b);
  for (let i = 0; i < 3; i++) o += `<path d="M75 ${121 + i * 8}l5 -4M75 ${121 + i * 8}l-5 -4" fill="none" stroke="${GOLD}" stroke-width="2.200"/>`;
  o += l('M66 141L60 104M84 141L90 104', 2, WHITE);
  // الياقة
  o += P('M50 90C58 80 64 78 75 78S92 80 100 90C94 99 85 104 75 104S56 99 50 90Z', WHITE);
  for (let i = -3; i <= 3; i++) o += l(`M${75 + i * 6.4} ${95 - Math.abs(i) * 1.4}v4`, 2);
  // الشعر خلف الوجه
  const curl = m => { const x = v => (m ? 150 - v : v); return P(`M${x(58)} 38C${x(42)} 42 ${x(44)} 58 ${x(47)} 66C${x(40)} 72 ${x(42)} 84 ${x(52)} 84C${x(60)} 84 ${x(62)} 76 ${x(60)} 70Z`, hair) + l(`M${x(56)} 44C${x(48)} 52 ${x(52)} 60 ${x(53)} 66M${x(47)} 77C${x(47)} 71 ${x(55)} 71 ${x(54)} 77C${x(53)} 80 ${x(50)} 79 ${x(50)} 77`); };
  o += curl(0) + curl(1);
  if (r === 'Q') o += P('M52 34C36 48 34 76 28 92C40 92 48 90 54 84L58 44ZM98 34C114 48 116 76 122 92C110 92 102 90 96 84L92 44Z', alt ? GOLD : a) + l('M46 52C43 66 40 78 37 88M104 52C107 66 110 78 113 88', 1.6, WHITE);
  // الوجه
  o += P('M57 36H93C95 52 93 66 88 74C84 80 80 83 75 83S66 80 62 74C57 66 55 52 57 36Z', SKIN);
  o += l('M61 49C64 46 69 46 71 48.500M79 48.500C81 46 86 46 89 49', 1.8) + l('M62 54C65 51.500 69 51.500 71 54C68 56 65 56 62 54ZM79 54C81 51.500 85 51.500 88 54C85 56 82 56 79 54Z', 1.2);
  o += `<circle cx="67.500" cy="53.700" r="1.700" fill="${INK}"/><circle cx="84.500" cy="53.700" r="1.700" fill="${INK}"/>` + l('M76 51C77 57 79 61 78 63.500C77 65 74 65 73 64');
  o += `<path d="M69.500 70C72 68.200 74 69 75 69.600C76 69 78 68.200 80.500 70C78 73 72 73 69.500 70Z" fill="${RED}"/>`;
  if (r === 'K') {
    o += P('M57 58C58 66 64 66 70 67C73 65 77 65 80 67C86 66 92 66 93 58C97 74 90 94 75 98C60 94 53 74 57 58ZM69 70.500C73 73 77 73 81 70.500C78 68 72 68 69 70.500Z', hair, 'fill-rule="evenodd"');
    o += l('M63 72C64 80 68 87 72 91M87 72C86 80 82 87 78 91M75 77V94');
    o += P('M50 37L44 10L58 21L64 5L75 19L86 5L92 21L106 10L100 37C84 32 66 32 50 37Z', GOLD);
    for (const [x, y] of [[44, 9], [64, 5], [86, 5], [106, 9]]) o += `<circle cx="${x}" cy="${y}" r="3.200" fill="${WHITE}" ${L}/>`;
    o += P('M50 37C66 32 84 32 100 37L99 43C84 38 66 38 51 43Z', a) + [60, 75, 90].map(x => `<circle cx="${x}" cy="${x === 75 ? 36.500 : 37.800}" r="1.900" fill="${WHITE}"/>`).join('');
    // السيف
    o += P('M128 6L133 0L138 6V88H128Z', WHITE) + l('M133 8V86', 1) + P('M118 88H148V94H118Z', GOLD) + P('M129 94H137V112H129Z', a) + P('M121 101C127 97 139 97 144 102C146 109 140 114 133 114S119 110 121 101Z', SKIN) + l('M124 105H141M125 109H140', 1);
  } else if (r === 'Q') {
    o += l('M58 45C64 38 86 38 92 45', 3.5, hair) + P('M54 36L52 17L62 25L68 13L75 24L82 13L88 25L98 17L96 36C84 32 66 32 54 36Z', GOLD);
    for (const [x, y] of [[52, 16], [68, 12], [82, 12], [98, 16]]) o += `<circle cx="${x}" cy="${y}" r="2.500" fill="${b}" ${L}/>`;
    o += l('M57 34C68 30.500 82 30.500 93 34', 1.6, a);
    // الزهرة
    o += l('M131 118C130 96 129 82 128 66', 2.6, '#2f6b45') + P('M130 92C120 90 116 84 115 79C124 80 129 85 130 92Z', '#2f6b45');
    for (let i = 0; i < 5; i++) o += `<ellipse cx="128" cy="49" rx="6" ry="8.500" fill="${i % 2 ? WHITE : b}" ${L} transform="rotate(${i * 72} 128 58)"/>`;
    o += `<circle cx="128" cy="58" r="4.500" fill="${GOLD}" ${L}/>` + P('M121 108C127 103 138 104 142 109C143 116 137 120 131 120S119 116 121 108Z', SKIN) + l('M124 112H140M126 116H138', 1);
  } else {
    o += l('M70 66.500C66 64.500 63 66 61 68.500M80 66.500C84 64.500 87 66 89 68.500', 1.8);
    o += P('M48 37C46 22 58 13 76 13C95 13 106 22 102 37C86 31 64 31 48 37Z', b) + P('M46 36C64 29 86 29 104 36L103 43C86 37 64 37 47 43Z', GOLD);
    for (let i = 0; i < 6; i++) o += l(`M${54 + i * 8.4} ${36.500 - (i > 0 && i < 5 ? 1.500 : 0)}l3 3.500`, 1.8, a);
    o += P('M98 26C108 4 126 0 140 8C130 10 118 18 104 32Z', WHITE) + l('M102 28C112 14 124 9 134 9M112 17l-1 -7M120 12l0 -7', 1);
    // الرمح
    o += P('M129 48H135V141H129Z', GOLD) + P('M132 22L141 42L132 54L123 42Z', WHITE) + l('M132 27V50', 1) + P('M121 100C127 96 139 96 143 101C145 108 139 112 132 112S119 109 121 100Z', SKIN) + l('M124 104H141M125 108H140', 1);
  }
  return o;
}
export function face(card) {
  const [r, s] = card, c = color(s), corner = `${glyph(r, 13, 13, 1.12, c)}${pip(s, 30, 86, 36)}`;
  let mid = '';
  if (r === 'A') mid = s === 'S'
    ? `${pip('S', 125, 170, 150)}<g fill="none" stroke="${WHITE}" stroke-width="2.200"><path d="M125 122C131 140 170 158 170 183C170 196 158 201 149 199C139 197 132 190 125 178C118 190 111 197 101 199C92 201 80 196 80 183C80 158 119 140 125 122Z"/><path d="M125 146l13 19l-13 19l-13 -19zM125 154l7.500 11l-7.500 11l-7.500 -11z"/></g>`
    : pip(s, 125, 175, 86);
  else if (SPOTS[r]) mid = SPOTS[r].map(([x, y]) => pip(s, 80 + x * 45, 62 + y * 37.700, 46, y > 3)).join('');
  else {
    const half = `<g transform="translate(50 34)"><g clip-path="url(#h)">${court(r, s)}</g></g>${pip(s, 71, 60, 32)}`;
    mid = `<defs><clipPath id="h"><path d="M0 0H150V141H0Z"/></clipPath></defs><path d="M50 34H200V316H50Z" fill="#fffaf0"/>${half}<g transform="rotate(180 125 175)">${half}</g><path d="M50 175H200" stroke="${INK}" stroke-width="1.700"/><path d="M50 34H200V316H50Z" fill="none" stroke="${BLUE}" stroke-width="2"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350"><rect width="250" height="350" rx="15" fill="#fdfbf6"/>${mid}${corner}<g transform="rotate(180 125 175)">${corner}</g><rect x=".75" y=".75" width="248.500" height="348.500" rx="14.500" fill="none" stroke="#b9b2a6" stroke-width="1.500"/></svg>`;
}
/** ظهر الورقة: أحمر بإطار أبيض ونجمة سدو */
export function back() {
  let k = '';
  const cell = [[0, 0, GOLD], [1, 0, INK], [0, 1, INK], [2, 0, GOLD], [1, 1, WHITE], [0, 2, GOLD], [3, 0, WHITE], [2, 1, INK], [1, 2, INK], [0, 3, WHITE], [4, 0, GOLD], [0, 4, GOLD], [3, 1, WHITE], [1, 3, WHITE], [2, 2, GOLD], [5, 0, WHITE], [0, 5, WHITE]];
  const seen = new Set();
  for (const [x, y, c] of cell) for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const id = `${x * i},${y * j}`; if (!seen.has(id)) { seen.add(id); k += `<rect x="${x * i * 9 - 4.500}" y="${y * j * 9 - 4.500}" width="9.300" height="9.300" fill="${c}"/>`; } }
  let edge = '';
  for (let i = 0; i < 9; i++) edge += `<path d="M${37 + i * 22} 30l7 7l-7 7l-7 -7zM${37 + i * 22} 306l7 7l-7 7l-7 -7z"/>`;
  for (let i = 1; i < 12; i++) edge += `<path d="M37 ${30 + i * 23}l7 7l-7 7l-7 -7zM213 ${30 + i * 23}l7 7l-7 7l-7 -7z"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350"><rect width="250" height="350" rx="15" fill="#fdfbf6"/><rect x="5" y="5" width="240" height="340" rx="11" fill="#a3171d"/><rect x="15" y="15" width="220" height="320" rx="5" fill="none" stroke="#f6e9d8" stroke-width="2.500"/><g fill="#7d0f15">${edge}</g><rect x="54" y="54" width="142" height="242" fill="none" stroke="#7d0f15" stroke-width="3"/><g transform="translate(125 175)">${k}</g></svg>`;
}
export const uri = svg => `data:image/svg+xml,${encodeURIComponent(svg)}`;
