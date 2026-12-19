/**
 * Core data model for Flight Intel.
 *
 * Whatever the source (a Tableau worksheet or the bundled demo file), data is
 * normalised into one columnar Dataset: one row per airline × origin × destination × week,
 * holding additive sums so averages can be recomputed correctly after any filter.
 */

export interface Dataset {
  airlines: string[];          // display names, index = airline id
  cities: string[];            // "City, ST" names, index = city id
  weeks: number[];             // week-start timestamps (UTC ms), ascending, index = week id
  n: number;                   // row count
  a: Int32Array;               // airline id per row
  o: Int32Array;               // origin city id per row
  d: Int32Array;               // destination city id per row
  w: Int32Array;               // week id per row
  f: Float64Array;             // flights
  dep: Float64Array;           // sum of departure delay (minutes)
  arr: Float64Array;           // sum of arrival delay (minutes)
  arrN: Float64Array;          // flights with a recorded arrival delay
  taxi: Float64Array;          // sum of taxi-out minutes
  hasTaxi: boolean;
  sourceLabel: string;
}

/** Additive accumulator: [flights, depSum, arrSum, arrN, taxiSum]. */
export const ACC_SIZE = 5;
export type Acc = Float64Array;

export type MeasureKey = 'arr' | 'dep' | 'rec' | 'taxi' | 'flights';

export interface MeasureDef {
  key: MeasureKey;
  label: string;          // full label
  short: string;          // compact label for chart titles
  unit: 'min' | 'flights';
  /** 'lower' = smaller is better, 'higher' = bigger is better, 'neutral' = volume only. */
  better: 'lower' | 'higher' | 'neutral';
  help: string;           // plain-language definition (data literacy!)
  value: (acc: Acc, offset?: number) => number;
}

const safeDiv = (a: number, b: number) => (b > 0 ? a / b : NaN);

export const MEASURES: Record<MeasureKey, MeasureDef> = {
  rec: {
    key: 'rec', label: 'Time Recovered', short: 'Time recovered', unit: 'min', better: 'higher',
    help: 'Minutes a flight "made up" in the air: average departure delay minus average arrival delay. A positive number means flights landed less late than they left. Higher is better.',
    value: (x, i = 0) => safeDiv(x[i + 1], x[i]) - safeDiv(x[i + 2], x[i + 3]),
  },
  arr: {
    key: 'arr', label: 'Avg Arrival Delay', short: 'Arrival delay', unit: 'min', better: 'lower',
    help: 'Average minutes a flight arrived after its scheduled time. Early arrivals count as negative minutes, so the average can be pulled down by early flights. Lower is better.',
    value: (x, i = 0) => safeDiv(x[i + 2], x[i + 3]),
  },
  dep: {
    key: 'dep', label: 'Avg Departure Delay', short: 'Departure delay', unit: 'min', better: 'lower',
    help: 'Average minutes a flight left the gate after its scheduled time. Early departures count as negative minutes. Lower is better.',
    value: (x, i = 0) => safeDiv(x[i + 1], x[i]),
  },
  taxi: {
    key: 'taxi', label: 'Avg Taxi-Out Time', short: 'Taxi-out time', unit: 'min', better: 'lower',
    help: 'Average minutes between leaving the gate and taking off – a signal of runway congestion. Lower is better.',
    value: (x, i = 0) => safeDiv(x[i + 4], x[i]),
  },
  flights: {
    key: 'flights', label: 'Flights', short: 'Flights', unit: 'flights', better: 'neutral',
    help: 'Number of flights. This is volume, so it is neither good nor bad on its own.',
    value: (x, i = 0) => x[i],
  },
};

export const MEASURE_ORDER: MeasureKey[] = ['rec', 'arr', 'dep', 'taxi', 'flights'];

export interface Filters {
  airline: number;   // -1 = all
  origin: number;    // -1 = all
  dest: number;      // -1 = all
  mainlandOnly: boolean;
}

export const NO_FILTERS: Filters = { airline: -1, origin: -1, dest: -1, mainlandOnly: true };

const NON_MAINLAND = /,\s*(AK|HI|PR|VI|GU|AS|MP|TT)\s*$/;
export const isMainland = (city: string) => !NON_MAINLAND.test(city);

/** Strip legal suffixes so airline names read cleanly: "Delta Air Lines Inc." → "Delta Air Lines". */
export function shortAirline(name: string): string {
  return name.replace(/\s+(Inc\.?|Co\.?|Corp\.?|LLC)$/i, '').replace(/\s+(Inc\.?|Co\.?)$/i, '').trim();
}

/** "Raleigh/Durham, NC" → "Raleigh/Durham"; used for compact labels. */
export function shortCity(name: string): string {
  return name.replace(/,\s*[A-Z]{2}\s*$/, '');
}

/** Week start (Sunday, matching Tableau's default US week) for a UTC date. */
export function weekStartUTC(year: number, month0: number, day: number): number {
  const t = Date.UTC(year, month0, day);
  const dow = new Date(t).getUTCDay();
  return t - dow * 86400000;
}
