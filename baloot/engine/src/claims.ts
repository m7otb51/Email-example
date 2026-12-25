import { rankOf, strength, suitOf } from './cards.ts';
import type { Card, Mode, Rank, Seat, Suit } from './cards.ts';
import type { Rules } from './config.ts';
import { violationOf } from './play.ts';
import type { Play, PlayViolation } from './play.ts';
import { canHold, classify } from './projects.ts';
import type { Kind } from './projects.ts';
import { sawaBreaker } from './sawa.ts';

export type ClaimCategory = PlayViolation | 'false_akka' | 'false_project' | 'false_baloot' | 'false_sawa';
export const CLAIM_CATEGORIES: readonly ClaimCategory[] = ['revoke', 'no_ruff', 'no_raise', 'locked_lead', 'false_akka', 'false_project', 'false_baloot', 'false_sawa'];

export interface Declaration { seat: Seat; kind: Kind; stated?: { quad: boolean; top: Rank }; revealed?: Card[] }
export interface Trick { lead: Seat; plays: Play[]; winner: Seat | null }
/** ما حدث على الطاولة علنًا. لا يحوي أي ورقة مستورة. */
export interface PublicRecord { mode: Mode; trump: Suit | null; locked: boolean; tricks: Trick[]; declarations: Declaration[]; /** من قال سوا، وأوراقه المكشوفة، ورقم الأكلة */ sawa?: { seat: Seat; trick: number; cards: Card[] } }

export interface Claim { category: ClaimCategory; accused: Seat; /** رقم الأكلة من 0 */ trick?: number; /** رقم الإعلان من 0 */ declaration?: number; /** ورقة نزلت لاحقًا ويرى المدّعي أنها كشفته. اختيارية ولا تغيّر الحكم (U-26) */ proof?: Card }
export interface Verdict { valid: boolean; penalty: 'qaid' | 'void' | null; /** أوراق الإثبات المكشوفة */ evidence: Card[] }

export const categoriesFor = (mode: Mode): readonly ClaimCategory[] => (mode === 'sun' ? ['revoke', 'false_project'] : CLAIM_CATEGORIES.filter(c => c !== 'false_sawa'));
/** ومعها «سوا غلط» إذا قاله أحد */
export const categoriesNow = (rec: PublicRecord): readonly ClaimCategory[] => [...categoriesFor(rec.mode), ...(rec.sawa ? ['false_sawa' as const] : [])];
export const claimKey = (c: Claim): string => `${c.category}:${c.accused}:${c.category === 'false_project' ? 'd' + c.declaration : 't' + c.trick}`;

export function handBefore(rec: PublicRecord, original: readonly Card[], seat: Seat, trick: number): Card[] {
  const gone = new Set(rec.tricks.slice(0, trick).flatMap(t => t.plays.filter(p => p.seat === seat).map(p => p.card)));
  return original.filter(c => !gone.has(c));
}
/** مية مكشوفة صحيحة تضم الشايب والبنت معًا، أو أي مشروع عند تفعيل U-08 */
export function balootSwallowed(rec: PublicRecord, seat: Seat, rules: Rules): boolean {
  const pair = [`K${rec.trump}`, `Q${rec.trump}`] as Card[];
  return rec.declarations.some(d => {
    if (d.seat !== seat || !d.revealed || classify(d.revealed, rec.mode)?.kind !== d.kind) return false;
    return d.kind === 'hundred' ? pair.every(c => d.revealed!.includes(c)) || (rules.balootVoidInAnyProject && pair.some(c => d.revealed!.includes(c)))
      : rules.balootVoidInAnyProject && pair.some(c => d.revealed!.includes(c));
  });
}
/** هل البلوت المعلن مع هذه الورقة صحيح؟ أي الثانية من الشايب والبنت بيد اللاعب نفسه. */
export function balootGenuine(rec: PublicRecord, seat: Seat, trick: number): boolean {
  const card = rec.tricks[trick]?.plays.find(p => p.seat === seat)?.card;
  if (!rec.trump || !card || suitOf(card) !== rec.trump || !'KQ'.includes(rankOf(card))) return false;
  const mate = `${rankOf(card) === 'K' ? 'Q' : 'K'}${rec.trump}`;
  return rec.tricks.slice(0, trick).some(t => t.plays.some(p => p.seat === seat && p.card === mate));
}

/**
 * التحكيم. original هي الأيدي الأصلية: السيرفر يمرر الحقيقية،
 * واللاعب الآلي يمرر ما استنتجه من الورق النازل فقط.
 */
export function judge(rec: PublicRecord, original: Record<Seat, readonly Card[]>, claim: Claim, rules: Rules): Verdict {
  const no: Verdict = { valid: false, penalty: null, evidence: [] };
  const { accused, category } = claim;
  if (category === 'false_project') {
    const d = rec.declarations[claim.declaration ?? -1];
    if (!d || d.seat !== accused) return no;
    const mine = rec.declarations.filter(x => x.seat === accused);
    const honest = canHold(original[accused], rec.mode, mine.map(x => ({ kind: x.kind, ...x.stated })));
    const wrongShow = !!d.revealed && classify(d.revealed, rec.mode)?.kind !== d.kind;
    const reused = !!d.revealed && mine.some(x => x !== d && rec.declarations.indexOf(x) < rec.declarations.indexOf(d) && x.revealed?.some(c => d.revealed!.includes(c)));
    if (!honest || wrongShow || reused) return { valid: true, penalty: 'qaid', evidence: d.revealed ?? [] };
    const missed = rules.unrevealedHundred === 'qaid' && d.kind === 'hundred' && !d.revealed && rec.tricks.length > 3;
    return missed ? { valid: true, penalty: 'qaid', evidence: [] } : no;
  }
  if (category === 'false_sawa') {
    const w = rec.sawa; if (!w || w.seat !== accused) return no;
    const others = ([0, 1, 2, 3] as Seat[]).filter(s => s !== accused).map(s => handBefore(rec, original[s], s, w.trick));
    const breaker = sawaBreaker(w.cards, others, rec.trump, rec.locked);
    return breaker ? { valid: true, penalty: 'qaid', evidence: [breaker] } : no;
  }
  const n = claim.trick ?? -1, trick = rec.tricks[n];
  const at = trick?.plays.findIndex(p => p.seat === accused) ?? -1;
  if (at < 0) return no;
  const play = trick.plays[at], hand = handBefore(rec, original[accused], accused, n);
  if (category === 'false_akka') {
    if (!play.akka) return no;
    // الورق الأعلى الباقي: كل ما لم ينزل قبل هذه الأكلة ولا هو بيد القائل. لو كانت عنده الأعلى فالورقة ليست الأكبر أيضًا.
    const gone = new Set(rec.tricks.slice(0, n).flatMap(t => t.plays.map(p => p.card)));
    const higher = (['A', 'T', 'K', 'Q', 'J', '9', '8', '7'] as Rank[]).map(r => `${r}${suitOf(play.card)}` as Card)
      .filter(c => strength(c, null) > strength(play.card, null) && !gone.has(c));
    return higher.length ? { valid: true, penalty: 'qaid', evidence: [higher[0]] } : no;
  }
  if (category === 'false_baloot') {
    if (!play.baloot) return no;
    if (!balootGenuine(rec, accused, n)) return { valid: true, penalty: rules.falseBaloot, evidence: [] };
    return balootSwallowed(rec, accused, rules) ? { valid: true, penalty: 'qaid', evidence: [] } : no;
  }
  if (violationOf(hand, play.card, trick.plays.slice(0, at), accused, { trump: rec.trump, locked: rec.locked, ruffOverPartner: rules.ruffOverPartner }) !== category) return no;
  const led = suitOf(trick.plays[0].card);
  const proof = hand.filter(c => c !== play.card && (category === 'revoke' ? suitOf(c) === led : category === 'locked_lead' ? suitOf(c) !== rec.trump : suitOf(c) === rec.trump));
  proof.sort((a, b) => strength(b, rec.trump) - strength(a, rec.trump));
  return { valid: true, penalty: 'qaid', evidence: claim.proof && proof.includes(claim.proof) ? [claim.proof] : proof.slice(0, 1) };
}
