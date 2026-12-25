import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playMatch, stats } from './simulate.ts';
test('صكات كاملة بلا مخالفات مع فحص الورق المخفي بعد كل أمر', () => {
  const st = stats(); for (let i = 0; i < 25; i++) playMatch(['advanced', 'intermediate', 'beginner', 'advanced'], i, 0, st, true);
  assert.equal(st.violations, 0); assert.equal(st.claims, 0); assert.equal(st.matches, 25);
});
