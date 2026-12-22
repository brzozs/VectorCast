import assert from 'node:assert/strict';
import test from 'node:test';
import { getElapsedAnimationSeconds } from './animationTiming.ts';

test('negative elapsed animation frame times clamp to zero', () => {
  assert.equal(getElapsedAnimationSeconds(999.5, 1000), 0);
  assert.equal(getElapsedAnimationSeconds(2000, 1000), 1);
});
test('invalid animation clocks fail explicitly', () => {
  assert.throws(() => getElapsedAnimationSeconds(Number.NaN, 0), RangeError);
});
