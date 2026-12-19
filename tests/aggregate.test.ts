import { describe, expect, it } from 'vitest';
import { aggregate, findPartialWeeks, rankItems, sortBest, verdict } from '../src/data/aggregate';
import { DatasetBuilder } from '../src/data/builder';
import { ACC_SIZE, MEASURES, NO_FILTERS, shortAirline, weekStartUTC } from '../src/data/model';
import { resolveRoles } from '../src/data/tableau';
import type { FieldInstance } from '@tableau/extensions-api-types';

const W1 = weekStartUTC(2015, 0, 4), W2 = weekStartUTC(2015, 0, 11);

function sample() {
  const b = new DatasetBuilder();
  b.hasTaxi = true;
  // Delta ATL→DFW: 10 flights, dep 100 min total, arr 50 min total
  b.add({ airline: 'Delta Air Lines Inc.', origin: 'Atlanta, GA', dest: 'Dallas/Fort Worth, TX', week: W1, flights: 10, dep: 100, arr: 50, arrN: 10, taxi: 150 });
  // United ATL→DFW: 30 flights, dep 600, arr 600
  b.add({ airline: 'United Air Lines Inc.', origin: 'Atlanta, GA', dest: 'Dallas/Fort Worth, TX', week: W2, flights: 30, dep: 600, arr: 600, arrN: 30, taxi: 450 });
  // Alaska ANC→SEA: excluded by the mainland scope
  b.add({ airline: 'Alaska Airlines Inc.', origin: 'Anchorage, AK', dest: 'Seattle, WA', week: W1, flights: 5, dep: 0, arr: 0, arrN: 5, taxi: 50 });
  return b.build('test');
}

describe('aggregate', () => {
  it('re-computes weighted averages from sums (not averages of averages)', () => {
    const a = aggregate(sample(), NO_FILTERS);
    expect(a.total[0]).toBe(40);
    expect(MEASURES.dep.value(a.total)).toBeCloseTo(700 / 40);
    expect(MEASURES.arr.value(a.total)).toBeCloseTo(650 / 40);
    expect(MEASURES.rec.value(a.total)).toBeCloseTo(700 / 40 - 650 / 40);
    expect(MEASURES.taxi.value(a.total)).toBeCloseTo(600 / 40);
  });

  it('includes non-mainland flights when the scope is off', () => {
    const a = aggregate(sample(), { ...NO_FILTERS, mainlandOnly: false });
    expect(a.total[0]).toBe(45);
  });

  it('applies filters but keeps each chart\'s own dimension unfiltered for context', () => {
    const ds = sample();
    const delta = ds.airlines.indexOf('Delta Air Lines Inc.');
    const a = aggregate(ds, { ...NO_FILTERS, airline: delta });
    expect(a.total[0]).toBe(10);
    // airline chart still shows both mainland airlines
    expect(a.airlines[ds.airlines.indexOf('United Air Lines Inc.') * ACC_SIZE]).toBe(30);
    // but origins respect the airline filter
    expect(a.origins[ds.cities.indexOf('Atlanta, GA') * ACC_SIZE]).toBe(10);
  });

  it('keeps weeks in chronological order', () => {
    const ds = sample();
    expect(ds.weeks).toEqual([...ds.weeks].sort((x, y) => x - y));
  });
});

describe('ranking and verdicts', () => {
  it('sorts best-first using the measure direction', () => {
    const ds = sample();
    const a = aggregate(ds, NO_FILTERS);
    const lowerBetter = sortBest(rankItems(a.airlines, ds.airlines, MEASURES.arr), MEASURES.arr);
    expect(lowerBetter[0].name).toBe('Delta Air Lines Inc.');
    const higherBetter = sortBest(rankItems(a.airlines, ds.airlines, MEASURES.rec), MEASURES.rec);
    expect(higherBetter[0].name).toBe('Delta Air Lines Inc.'); // recovered 5 min vs 0
  });

  it('classifies better / worse / similar around the average', () => {
    expect(verdict(5, 10, MEASURES.arr)).toBe('better');
    expect(verdict(15, 10, MEASURES.arr)).toBe('worse');
    expect(verdict(10.2, 10, MEASURES.arr)).toBe('similar');
    expect(verdict(5, 2, MEASURES.rec)).toBe('better');
    expect(verdict(5, 2, MEASURES.flights)).toBe('neutral');
  });
});

describe('partial weeks', () => {
  it('flags low-volume weeks only at the edges', () => {
    const vols = [300, 1000, 1000, 400, 1000, 1000, 200];
    const acc = new Float64Array(vols.length * ACC_SIZE);
    vols.forEach((v, i) => (acc[i * ACC_SIZE] = v));
    expect([...findPartialWeeks(acc, vols.length)].sort()).toEqual([0, 6]);
  });
});

describe('Tableau tile mapping', () => {
  const f = (name: string, aggregation: string) => ({ name, aggregation, fieldId: name } as unknown as FieldInstance);
  it('recognises measures by name and aggregation regardless of order', () => {
    const tiles = new Map<string, FieldInstance[]>([
      ['airline', [f('Airline Name', 'none')]],
      ['route', [f('Dest City Name', 'none'), f('Origin City Name', 'none')]],
      ['date', [f('Flight Date', 'trunc-week')]],
      ['measures', [f('Arrival Delay', 'sum'), f('Airline Code', 'count'), f('Taxi Out', 'sum'), f('Departure Delay', 'sum'), f('Arrival Delay', 'count')]],
    ]);
    const r = resolveRoles(tiles);
    expect(r.get('origin')!.name).toBe('Origin City Name');
    expect(r.get('dest')!.name).toBe('Dest City Name');
    expect(r.get('flights')!.name).toBe('Airline Code');
    expect(r.get('dep')!.name).toBe('Departure Delay');
    expect(r.get('arr')!.aggregation).toBe('sum');
    expect(r.get('arrN')!.aggregation).toBe('count');
    expect(r.get('taxi')!.name).toBe('Taxi Out');
  });

  it('falls back to field order for unrecognised names', () => {
    const tiles = new Map<string, FieldInstance[]>([
      ['route', [f('From', 'none'), f('To', 'none')]],
      ['measures', [f('Flights', 'sum'), f('Dep Mins', 'sum'), f('Arr Mins', 'sum')]],
    ]);
    const r = resolveRoles(tiles);
    expect(r.get('origin')!.name).toBe('From');
    expect(r.get('dest')!.name).toBe('To');
    expect(r.get('flights')!.name).toBe('Flights');
  });
});

describe('labels', () => {
  it('cleans airline names', () => {
    expect(shortAirline('Delta Air Lines Inc.')).toBe('Delta Air Lines');
    expect(shortAirline('Southwest Airlines Co.')).toBe('Southwest Airlines');
  });
});
