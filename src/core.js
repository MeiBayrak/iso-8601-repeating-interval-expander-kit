const DURATION_RE = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

/**
 * Parses an ISO 8601 duration string into a normalized object.
 *
 * The object uses the same keys as the duration components (years, months,
 * weeks, days, hours, minutes, seconds) so that arithmetic is explicit and
 * does not rely on a single total number of milliseconds. This is important
 * because calendar months and years do not have a fixed length, while weeks,
 * days, hours, minutes and seconds do. Mixing them into one number would
 * silently produce wrong results for month-end boundaries.
 *
 * @param {string} text
 * @returns {{years:number, months:number, weeks:number, days:number, hours:number, minutes:number, seconds:number}}
 */
export function parseDuration(text) {
  if (typeof text !== 'string') {
    throw new TypeError('duration must be a string');
  }
  const match = DURATION_RE.exec(text);
  if (!match) {
    throw new SyntaxError(`invalid ISO 8601 duration: ${text}`);
  }
  const [, y, mo, w, d, h, mi, s] = match;
  const out = {
    years: y ? Number(y) : 0,
    months: mo ? Number(mo) : 0,
    weeks: w ? Number(w) : 0,
    days: d ? Number(d) : 0,
    hours: h ? Number(h) : 0,
    minutes: mi ? Number(mi) : 0,
    seconds: s ? Number(s) : 0,
  };
  if (out.years === 0 && out.months === 0 && out.weeks === 0 && out.days === 0 &&
      out.hours === 0 && out.minutes === 0 && out.seconds === 0) {
    throw new SyntaxError(`duration must have at least one non-zero component: ${text}`);
  }
  return out;
}

/**
 * Adds a parsed duration to a Date, returning a new Date.
 *
 * Calendar components (years, months) are applied with Date's UTC setters so
 * that month-end overflow is handled the same way JavaScript handles it
 * (e.g. Jan 31 + 1 month = Mar 3 in a non-leap year). Fixed components
 * (weeks, days, hours, minutes, seconds) are added as milliseconds.
 *
 * @param {Date} date
 * @param {{years:number, months:number, weeks:number, days:number, hours:number, minutes:number, seconds:number}} duration
 * @returns {Date}
 */
export function addDuration(date, duration) {
  const result = new Date(date.getTime());
  if (duration.years !== 0 || duration.months !== 0) {
    const totalMonths = duration.years * 12 + duration.months;
    const day = result.getUTCDate();
    result.setUTCDate(1);
    result.setUTCMonth(result.getUTCMonth() + totalMonths);
    const daysInTargetMonth = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
    result.setUTCDate(Math.min(day, daysInTargetMonth));
  }
  const fixedMs = ((duration.weeks * 7 + duration.days) * 24 * 60 * 60 +
    duration.hours * 60 * 60 +
    duration.minutes * 60 +
    duration.seconds) * 1000;
  result.setTime(result.getTime() + fixedMs);
  return result;
}

/**
 * Formats a Date as an ISO 8601 UTC string with millisecond precision.
 *
 * @param {Date} date
 * @returns {string}
 */
export function formatISO(date) {
  return date.toISOString();
}

const REPEATING_RE = /^R(\d*)\/(.+)$/;

/**
 * Parses an ISO 8601 repeating interval string of the form
 * `R<n>/<start>/<duration>` or `R<n>/<start>/<end>`.
 *
 * The repeat count is mandatory in this implementation. ISO 8601 allows
 * omitting it (`R/...`) to mean an unbounded repeat, but the whole point of
 * this library is to produce a *bounded* list, so an unbounded interval is
 * rejected with a clear error rather than silently choosing an arbitrary
 * limit.
 *
 * The start may be a date-time (`2020-01-01T00:00:00Z`) or a date
 * (`2020-01-01`, interpreted as midnight UTC).
 *
 * @param {string} text
 * @returns {{count:number, start:Date, end:Date|null, duration:object|null}}
 */
export function parseRepeatingInterval(text) {
  if (typeof text !== 'string') {
    throw new TypeError('repeating interval must be a string');
  }
  const match = REPEATING_RE.exec(text);
  if (!match) {
    throw new SyntaxError(`invalid repeating interval: ${text}`);
  }
  const [, countText, body] = match;
  if (countText === '') {
    throw new SyntaxError('unbounded repeating interval is not supported; provide a repeat count');
  }
  const count = Number(countText);
  if (!Number.isInteger(count) || count < 0) {
    throw new SyntaxError(`repeat count must be a non-negative integer: ${countText}`);
  }
  const parts = body.split('/');
  if (parts.length !== 2) {
    throw new SyntaxError(`repeating interval body must have two parts separated by '/': ${body}`);
  }
  const [startText, secondText] = parts;
  const start = parseDateTime(startText);
  let end = null;
  let duration = null;
  if (secondText.startsWith('P')) {
    duration = parseDuration(secondText);
  } else {
    end = parseDateTime(secondText);
    if (end.getTime() < start.getTime()) {
      throw new RangeError('interval end must not be before start');
    }
  }
  return { count, start, end, duration };
}

function parseDateTime(text) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const date = new Date(`${text}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) {
      throw new SyntaxError(`invalid date: ${text}`);
    }
    return date;
  }
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) {
    throw new SyntaxError(`invalid date-time: ${text}`);
  }
  return date;
}

/**
 * Expands a repeating interval into a bounded list of concrete intervals.
 *
 * The returned array has `count` entries. Each entry is an object with
 * `start` and `end` Dates. When the source interval uses a duration, the
 * first interval runs from the start for one duration, and each subsequent
 * interval starts where the previous one ended. When the source interval
 * uses an explicit end, the total span is divided into `count` equal
 * intervals; the last interval ends exactly at the given end.
 *
 * @param {string} text
 * @returns {Array<{start:Date, end:Date}>}
 */
export function expand(text) {
  const { count, start, end, duration } = parseRepeatingInterval(text);
  if (count === 0) {
    return [];
  }
  const intervals = [];
  if (duration) {
    let cursor = new Date(start.getTime());
    for (let i = 0; i < count; i += 1) {
      const next = addDuration(cursor, duration);
      intervals.push({ start: new Date(cursor.getTime()), end: next });
      cursor = next;
    }
    return intervals;
  }
  const totalMs = end.getTime() - start.getTime();
  const stepMs = totalMs / count;
  for (let i = 0; i < count; i += 1) {
    const intervalStart = new Date(start.getTime() + Math.round(stepMs * i));
    const intervalEnd = i === count - 1
      ? new Date(end.getTime())
      : new Date(start.getTime() + Math.round(stepMs * (i + 1)));
    intervals.push({ start: intervalStart, end: intervalEnd });
  }
  return intervals;
}
