import { other } from './cards.ts';
import type { Mode, Team } from './cards.ts';
import type { Rules } from './config.ts';

export type Pair<T = number> = [T, T];
export type Level = 1 | 2 | 3 | 4 | 5; // 5 = قهوة
export const RAW_TOTAL: Record<Mode, number> = { hokm: 162, sun: 130 };
export const HAND_VALUE: Record<Mode, number> = { hokm: 16, sun: 26 };
export const KABOOT_VALUE: Record<Mode, number> = { hokm: 25, sun: 44 };

/** تحويل أبناط الفريق المعدود له. الفريق الآخر يأخذ الباقي بالطرح. */
export function convert(raw: number, mode: Mode): number {
  const unit = raw % 10, ten = raw - unit;
  if (mode === 'hokm') return (unit > 5 ? ten + 10 : ten) / 10;
  return (unit === 5 ? raw : unit > 5 ? ten + 10 : ten) / 5;
}

export interface ScoreInput {
  mode: Mode; level: Level; buyer: Team; doubler: Team | null;
  /** أبناط الورق مع الأرض */ raw: Pair;
  tricks: Pair;
  /** نقاط قيد المشاريع المحتسبة قبل المضاعفة */ projects: Pair;
  /** أبناط المشاريع الخام */ projectRaw: Pair;
  /** عدد البلوت الصحيح */ baloots: Pair;
  /** شروط الكبوت المقلوب متحققة */ reverseEligible?: boolean;
}
export interface ScoreResult { points: Pair; winner: Team | null; reason: 'made' | 'failed' | 'doubled' | 'kaboot' | 'qaid'; wholeMatch: boolean; totals: Pair }

const multiplier = (l: Level): number => (l === 5 ? 4 : l);

export function scoreRound(x: ScoreInput, rules: Rules): ScoreResult {
  const m = multiplier(x.level);
  const totals: Pair = [0, 1].map(t => x.raw[t] + x.projectRaw[t] + 20 * x.baloots[t]) as Pair;
  const give = (winner: Team, pts: number, reason: ScoreResult['reason']): ScoreResult =>
    ({ points: winner === 0 ? [pts, 0] : [0, pts], winner, reason, wholeMatch: x.level === 5, totals });

  for (const t of [0, 1] as const) if (x.tricks[t] === 8) {
    const reverse = rules.reverseKaboot && !!x.reverseEligible && t !== x.buyer && x.mode === 'sun';
    const base = reverse ? 88 : KABOOT_VALUE[x.mode] * (rules.kabootMultiplies ? m : 1);
    return give(t, base + x.projects[t] * m + 2 * x.baloots[t], 'kaboot'); // مشاريع المكبوت وبلوته تسقط
  }
  const b = x.buyer, o = other(b);
  const all = HAND_VALUE[x.mode] * m + (x.projects[0] + x.projects[1]) * m + 2 * (x.baloots[0] + x.baloots[1]);
  // النجاح يُحسم بالأبناط الخام قبل التقريب. التعادل للمشتري، ومع الدبل يخسره صاحب الدبل الأول.
  if (x.level > 1) return give(totals[0] === totals[1] ? other(x.doubler!) : totals[0] > totals[1] ? 0 : 1, all, 'doubled');
  if (totals[o] > totals[b]) return give(o, all, 'failed');
  const pts: Pair = [0, 0];
  pts[o] = convert(x.raw[o], x.mode);
  pts[b] = HAND_VALUE[x.mode] - pts[o];
  for (const t of [0, 1] as const) pts[t] += x.projects[t] + 2 * x.baloots[t];
  return { points: pts, winner: b, reason: 'made', wholeMatch: false, totals };
}

/** نقاط الفريق الذي سجّل القيد، والمخالف صفر. لا يُحتسب كبوت لأن الأكلات لم تكتمل. */
export function scoreQaid(winner: Team, x: Pick<ScoreInput, 'mode' | 'level' | 'projects' | 'baloots'>, rules: Rules): ScoreResult {
  const m = multiplier(x.level);
  const own = rules.qaidProjects === 'own';
  const pr = own ? x.projects[winner] : x.projects[0] + x.projects[1];
  const ba = own ? x.baloots[winner] : x.baloots[0] + x.baloots[1];
  const pts = HAND_VALUE[x.mode] * m + pr * m + 2 * ba;
  return { points: winner === 0 ? [pts, 0] : [0, pts], winner, reason: 'qaid', wholeMatch: x.level === 5, totals: [0, 0] };
}

/** null = الصكة مستمرة. وصول الفريقين معًا: الأعلى يفوز، والتساوي يلزمه يد إضافية. */
export function matchWinner(scores: Pair, target: number): Team | null {
  if (Math.max(...scores) < target || scores[0] === scores[1]) return null;
  return scores[0] > scores[1] ? 0 : 1;
}
