import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  expand,
  parseDuration,
  addDuration,
  formatISO,
  parseRepeatingInterval,
} from '../src/index.js';

test('parseDuration parses a full duration', () => {
  assert.deepEqual(parseDuration('P1Y2M3W4DT5H6M7S'), {
    years: 1,
    months: 2,
    weeks: 3,
    days: 4,
    hours: 5,
    minutes: 6,
    seconds: 7,
  });
});

test('parseDuration rejects zero-length and malformed durations', () => {
  assert.throws(() => parseDuration('P'), SyntaxError);
  assert.throws(() => parseDuration('P0D'), SyntaxError);
  assert.throws(() => parseDuration('1Y'), SyntaxError);
});

test('addDuration handles month-end overflow by clamping the day', () => {
  const jan31 = new Date('2021-01-31T00:00:00.000Z');
  const result = addDuration(jan31, parseDuration('P1M'));
  assert.equal(formatISO(result), '2021-02-28T00:00:00.000Z');
});

test('addDuration handles leap-year February', () => {
  const jan31 = new Date('2020-01-31T00:00:00.000Z');
  const result = addDuration(jan31, parseDuration('P1M'));
  assert.equal(formatISO(result), '2020-02-29T00:00:00.000Z');
});

test('addDuration adds fixed components as milliseconds', () => {
  const start = new Date('2020-01-01T00:00:00.000Z');
  const result = addDuration(start, parseDuration('P1DT1H'));
  assert.equal(formatISO(result), '2020-01-02T01:00:00.000Z');
});

test('parseRepeatingInterval accepts a duration form', () => {
  const parsed = parseRepeatingInterval('R3/2020-01-01T00:00:00Z/P1D');
  assert.equal(parsed.count, 3);
  assert.equal(formatISO(parsed.start), '2020-01-01T00:00:00.000Z');
  assert.equal(parsed.end, null);
  assert.deepEqual(parsed.duration, {
    years: 0,
    months: 0,
    weeks: 0,
    days: 1,
    hours: 0,
    minutes: 0,
    seconds: 0,
  });
});

test('parseRepeatingInterval accepts an explicit end form', () => {
  const parsed = parseRepeatingInterval('R2/2020-01-01/2020-01-03');
  assert.equal(parsed.count, 2);
  assert.equal(formatISO(parsed.start), '2020-01-01T00:00:00.000Z');
  assert.equal(formatISO(parsed.end), '2020-01-03T00:00:00.000Z');
  assert.equal(parsed.duration, null);
});

test('parseRepeatingInterval rejects unbounded and backwards intervals', () => {
  assert.throws(() => parseRepeatingInterval('R/2020-01-01/P1D'), SyntaxError);
  assert.throws(() => parseRepeatingInterval('R2/2020-01-03/2020-01-01'), RangeError);
});

test('expand with a duration produces consecutive intervals', () => {
  const intervals = expand('R3/2020-01-01T00:00:00Z/P1D');
  assert.equal(intervals.length, 3);
  assert.deepEqual(
    intervals.map((i) => [formatISO(i.start), formatISO(i.end)]),
    [
      ['2020-01-01T00:00:00.000Z', '2020-01-02T00:00:00.000Z'],
      ['2020-01-02T00:00:00.000Z', '2020-01-03T00:00:00.000Z'],
      ['2020-01-03T00:00:00.000Z', '2020-01-04T00:00:00.000Z'],
    ],
  );
});

test('expand with a duration respects calendar month arithmetic', () => {
  const intervals = expand('R3/2021-01-31T00:00:00Z/P1M');
  assert.deepEqual(
    intervals.map((i) => [formatISO(i.start), formatISO(i.end)]),
    [
      ['2021-01-31T00:00:00.000Z', '2021-02-28T00:00:00.000Z'],
      ['2021-02-28T00:00:00.000Z', '2021-03-28T00:00:00.000Z'],
      ['2021-03-28T00:00:00.000Z', '2021-04-28T00:00:00.000Z'],
    ],
  );
});

test('expand with an explicit end divides the span into equal intervals', () => {
  const intervals = expand('R3/2020-01-01T00:00:00Z/2020-01-04T00:00:00Z');
  assert.deepEqual(
    intervals.map((i) => [formatISO(i.start), formatISO(i.end)]),
    [
      ['2020-01-01T00:00:00.000Z', '2020-01-02T00:00:00.000Z'],
      ['2020-01-02T00:00:00.000Z', '2020-01-03T00:00:00.000Z'],
      ['2020-01-03T00:00:00.000Z', '2020-01-04T00:00:00.000Z'],
    ],
  );
});

test('expand with a zero repeat count returns an empty list', () => {
  assert.deepEqual(expand('R0/2020-01-01T00:00:00Z/P1D'), []);
  assert.deepEqual(expand('R0/2020-01-01/2020-01-02'), []);
});

test('expand keeps the last explicit-end interval anchored to the given end', () => {
  const intervals = expand('R3/2020-01-01T00:00:00Z/2020-01-02T00:00:00Z');
  assert.equal(intervals.length, 3);
  assert.equal(formatISO(intervals[0].start), '2020-01-01T00:00:00.000Z');
  assert.equal(formatISO(intervals[0].end), '2020-01-01T08:00:00.000Z');
  assert.equal(formatISO(intervals[1].start), '2020-01-01T08:00:00.000Z');
  assert.equal(formatISO(intervals[1].end), '2020-01-01T16:00:00.000Z');
  assert.equal(formatISO(intervals[2].start), '2020-01-01T16:00:00.000Z');
  assert.equal(formatISO(intervals[2].end), '2020-01-02T00:00:00.000Z');
});
