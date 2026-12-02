# iso-8601-repeating-interval-expander-kit

Expands the repeating-interval syntax of ISO 8601 into a bounded list of concrete datetime intervals.

```js
import { expand } from 'iso-8601-repeating-interval-expander-kit';

const intervals = expand('R3/2020-01-01T00:00:00Z/P1D');
// [
//   { start: 2020-01-01T00:00:00.000Z, end: 2020-01-02T00:00:00.000Z },
//   { start: 2020-01-02T00:00:00.000Z, end: 2020-01-03T00:00:00.000Z },
//   { start: 2020-01-03T00:00:00.000Z, end: 2020-01-04T00:00:00.000Z },
// ]
```

## Why this exists

ISO 8601 repeating intervals are compact but not directly useful when you need to iterate over each occurrence. Parsing them by hand tends to go wrong in two places: calendar months and years are not fixed-length, and the `R/<start>/<end>` form leaves the number of intervals ambiguous. This library makes one explicit choice for each.

Calendar components (years, months) are applied with JavaScript's UTC date setters, so adding one month to January 31 gives February 28 (or 29 in a leap year) rather than rolling into March. Fixed components (weeks, days, hours, minutes, seconds) are added as milliseconds.

For the explicit-end form `R<n>/<start>/<end>`, the total span is divided into `n` equal intervals. The final interval always ends exactly at the given end, so the division is anchored at both ends. This is a deliberate simplification: the alternative would be to treat the end as an inclusive bound and derive a step from the start, which produces a different number of intervals than the repeat count says.

## API

- `expand(text)` — returns an array of `{ start, end }` objects, each a `Date`.
- `parseRepeatingInterval(text)` — returns `{ count, start, end, duration }`.
- `parseDuration(text)` — returns `{ years, months, weeks, days, hours, minutes, seconds }`.
- `addDuration(date, duration)` — returns a new `Date`.
- `formatISO(date)` — returns an ISO 8601 UTC string.

## The awkward edge

An unbounded repeat (`R/...` with no count) is rejected with a `SyntaxError`. ISO 8601 allows it, but this library exists to produce a bounded list, and silently picking a limit would hide a bug in the caller's input. If you need unbounded expansion, pass an explicit count that is large enough for your use case.

A second edge: when the explicit-end form does not divide evenly, intermediate boundaries are rounded to the nearest millisecond. The first and last boundaries are exact; only the interior ones can shift by up to half a millisecond.
