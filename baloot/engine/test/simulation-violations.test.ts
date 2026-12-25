import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playMatch, stats } from './simulate.ts';
test('لاعبون يخالفون عشوائيًا: القيود المؤكدة تُكتشف والصكة تكتمل دائمًا', () => {
  const st = stats(); for (let i = 0; i < 150; i++) playMatch(['advanced', 'intermediate', 'advanced', 'advanced'], 1000 + i, 0.08, st);
  assert.ok(st.violations > 100 && st.claims > 50); assert.equal(st.claims, st.validClaims);
});
test('المحترف يكمل الصكة', () => { playMatch(['professional', 'intermediate', 'professional', 'intermediate'], 7); });
