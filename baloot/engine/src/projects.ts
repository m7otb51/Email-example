import { SEQUENCE, SUITS, rankOf, suitOf } from './cards.ts';
import type { Card, Mode, Rank } from './cards.ts';

export type Kind = 'sira' | 'fifty' | 'hundred' | 'fourhundred';
export const KINDS: readonly Kind[] = ['sira', 'fifty', 'hundred', 'fourhundred'];
export interface Project { kind: Kind; quad: boolean; top: Rank; cards: Card[] }

/** نقاط القيد قبل المضاعفة */
export const VALUE: Record<Mode, Record<Kind, number>> = {
  hokm: { sira: 2, fifty: 5, hundred: 10, fourhundred: 0 },
  sun: { sira: 4, fifty: 10, hundred: 20, fourhundred: 40 }
};
/** الأبناط الخام المستخدمة في تحديد نجاح المشتري فقط */
export const RAW: Record<Kind, number> = { sira: 20, fifty: 50, hundred: 100, fourhundred: 200 };

/** يصنّف أوراقًا مكشوفة كما هي، ويعيد null إذا لم تكن مشروعًا. */
export function classify(cards: readonly Card[], mode: Mode): Project | null {
  if (new Set(cards).size !== cards.length) return null;
  const idx = cards.map(c => SEQUENCE.indexOf(rankOf(c))).sort((a, b) => a - b);
  const top = SEQUENCE[idx[0]];
  if (cards.length === 4 && idx.every(i => i === idx[0])) {
    if (idx[0] > SEQUENCE.indexOf('T')) return null; // أربع 9 أو 8 أو 7 بلا قيمة
    return { kind: top === 'A' && mode === 'sun' ? 'fourhundred' : 'hundred', quad: true, top, cards: [...cards] };
  }
  if (cards.length < 3 || cards.some(c => suitOf(c) !== suitOf(cards[0]))) return null;
  if (idx.some((v, i) => i > 0 && v !== idx[i - 1] + 1)) return null;
  return { kind: cards.length === 3 ? 'sira' : cards.length === 4 ? 'fifty' : 'hundred', quad: false, top, cards: [...cards] };
}

/** كل المشاريع الممكنة في اليد، بما فيها المتداخلة. للتحقق وللاعب الآلي على يده هو فقط. */
export function allProjects(hand: readonly Card[], mode: Mode): Project[] {
  const out: Project[] = [];
  const has = new Set(hand);
  for (const r of SEQUENCE) {
    const q = SUITS.map(s => `${r}${s}` as Card);
    if (q.every(c => has.has(c))) { const p = classify(q, mode); if (p) out.push(p); }
  }
  for (const s of SUITS) for (let i = 0; i < 8; i++) for (let n = 3; i + n <= 8; n++) {
    const seq = SEQUENCE.slice(i, i + n).map(r => `${r}${s}` as Card);
    if (!seq.every(c => has.has(c))) break;
    out.push(classify(seq, mode)!);
  }
  return out;
}

export interface Stated { kind: Kind; quad?: boolean; top?: Rank }
/** هل تتسع اليد لكل المشاريع المذكورة معًا دون تكرار ورقة؟ */
export function canHold(hand: readonly Card[], mode: Mode, wanted: readonly Stated[]): boolean {
  const all = allProjects(hand, mode);
  const go = (i: number, used: ReadonlySet<Card>): boolean => i === wanted.length || all.some(p =>
    p.kind === wanted[i].kind && (wanted[i].quad === undefined || p.quad === wanted[i].quad) && (wanted[i].top === undefined || p.top === wanted[i].top) &&
    p.cards.every(c => !used.has(c)) && go(i + 1, new Set([...used, ...p.cards])));
  return go(0, new Set());
}

/** أكبر = أقوى. 400 ثم مية الخمس ثم مية الأربع ثم خمسين ثم سرا، ثم أعلى ورقة. */
export function rankProject(p: { kind: Kind; quad?: boolean; top?: Rank }): number {
  const tier = p.kind === 'fourhundred' ? 5 : p.kind === 'hundred' ? (p.quad ? 3 : 4) : p.kind === 'fifty' ? 2 : 1;
  return tier * 10 + (p.top ? 8 - SEQUENCE.indexOf(p.top) : 0);
}
