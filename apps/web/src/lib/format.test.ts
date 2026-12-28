import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateInWords, formatSigned } from './format.ts';

test('a chosen date is written in words, day first', () => {
  assert.equal(dateInWords('2026-12-27'), 'Sun 27 Dec 2026');
  assert.equal(dateInWords('2026-04-03'), 'Fri 3 Apr 2026');
  assert.equal(dateInWords('2028-02-29'), 'Tue 29 Feb 2028');
});

test('an empty or unreadable date has no words', () => {
  for (const value of ['', 'tomorrow', '27/12/2026', '2026-13-01']) {
    assert.equal(dateInWords(value), '');
  }
});

test('signed volumes show a plus or a real minus sign', () => {
  assert.deepEqual([-3_400, 900, 0].map(formatSigned), ['−3,400', '+900', '0']);
});
