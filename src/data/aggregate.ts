import { ACC_SIZE, Acc, Dataset, Filters, MeasureDef, isMainland } from './model';

export interface Aggregates {
  total: Acc;                 // all filters applied
  weeks: Acc;                 // per week, all filters (length weeks*ACC_SIZE)
  airlines: Acc;              // per airline, ignoring the airline filter (so the selection can be highlighted in context)
  origins: Acc;               // per origin city, ignoring the origin filter
  dests: Acc;                 // per destination city, ignoring the destination filter
  traffic: Float64Array;      // per city, flights in + out, all filters (map dot size)
  routes: Float64Array;       // flights per directed route o*nc+d, all filters
  partialWeeks: Set<number>;  // week ids with unusually low volume (likely partial weeks at the data's edges)
}

function add(target: Acc, slot: number, ds: Dataset, i: number) {
  const k = slot * ACC_SIZE;
  target[k] += ds.f[i];
  target[k + 1] += ds.dep[i];
  target[k + 2] += ds.arr[i];
  target[k + 3] += ds.arrN[i];
  target[k + 4] += ds.taxi[i];
}

/** Cities kept by the mainland scope, cached per dataset. */
const mainlandCache = new WeakMap<Dataset, Uint8Array>();
export function mainlandMask(ds: Dataset): Uint8Array {
  let m = mainlandCache.get(ds);
  if (!m) {
    m = new Uint8Array(ds.cities.length);
    ds.cities.forEach((c, i) => (m![i] = isMainland(c) ? 1 : 0));
    mainlandCache.set(ds, m);
  }
  return m;
}

/** One pass over the rows computes everything every chart needs. */
export function aggregate(ds: Dataset, f: Filters): Aggregates {
  const nc = ds.cities.length;
  const out: Aggregates = {
    total: new Float64Array(ACC_SIZE),
    weeks: new Float64Array(ds.weeks.length * ACC_SIZE),
    airlines: new Float64Array(ds.airlines.length * ACC_SIZE),
    origins: new Float64Array(nc * ACC_SIZE),
    dests: new Float64Array(nc * ACC_SIZE),
    traffic: new Float64Array(nc),
    routes: new Float64Array(nc * nc),
    partialWeeks: new Set(),
  };
  const mm = mainlandMask(ds);
  for (let i = 0; i < ds.n; i++) {
    const o = ds.o[i], d = ds.d[i], a = ds.a[i];
    if (f.mainlandOnly && (!mm[o] || !mm[d])) continue;
    const okA = f.airline < 0 || a === f.airline;
    const okO = f.origin < 0 || o === f.origin;
    const okD = f.dest < 0 || d === f.dest;
    if (okO && okD) add(out.airlines, a, ds, i);
    if (okA && okD) add(out.origins, o, ds, i);
    if (okA && okO) add(out.dests, d, ds, i);
    if (okA && okO && okD) {
      add(out.total, 0, ds, i);
      add(out.weeks, ds.w[i], ds, i);
      out.traffic[o] += ds.f[i];
      out.traffic[d] += ds.f[i];
      out.routes[o * nc + d] += ds.f[i];
    }
  }
  out.partialWeeks = findPartialWeeks(out.weeks, ds.weeks.length);
  return out;
}

/**
 * A week at the start or end of the range with far fewer flights than a typical week
 * is almost always a partial week (e.g. data starting on a Thursday). We flag rather
 * than drop it, so readers are not misled by an artificial dip.
 */
export function findPartialWeeks(weeks: Acc, count: number): Set<number> {
  const vols: number[] = [];
  for (let w = 0; w < count; w++) vols.push(weeks[w * ACC_SIZE]);
  const nonZero = vols.filter((v) => v > 0).sort((x, y) => x - y);
  const set = new Set<number>();
  if (nonZero.length < 3) return set;
  const median = nonZero[Math.floor(nonZero.length / 2)];
  // walk in from both edges only – a dip in the middle is a real signal, not a partial week
  for (let w = 0; w < count && vols[w] < 0.75 * median; w++) set.add(w);
  for (let w = count - 1; w >= 0 && vols[w] < 0.75 * median; w--) set.add(w);
  return set;
}

export function sumAcc(arr: Acc, count: number): Acc {
  const t = new Float64Array(ACC_SIZE);
  for (let i = 0; i < count; i++) for (let k = 0; k < ACC_SIZE; k++) t[k] += arr[i * ACC_SIZE + k];
  return t;
}

export interface Ranked {
  id: number;
  name: string;
  value: number;
  flights: number;
}

/** Items of a per-entity accumulator with their measure value, skipping empty ones. */
export function rankItems(arr: Acc, names: string[], m: MeasureDef, minFlights = 1): Ranked[] {
  const items: Ranked[] = [];
  for (let i = 0; i < names.length; i++) {
    const fl = arr[i * ACC_SIZE];
    if (fl < minFlights) continue;
    const v = m.value(arr, i * ACC_SIZE);
    if (Number.isFinite(v)) items.push({ id: i, name: names[i], value: v, flights: fl });
  }
  return items;
}

/** Sort best → worst according to the measure's semantics (volume: biggest first). */
export function sortBest(items: Ranked[], m: MeasureDef): Ranked[] {
  const dir = m.better === 'lower' ? 1 : -1;
  return [...items].sort((x, y) => dir * (x.value - y.value));
}

export type Verdict = 'better' | 'worse' | 'similar' | 'neutral';

/** Compare a value with a reference (the average) using the measure's direction. */
export function verdict(value: number, ref: number, m: MeasureDef): Verdict {
  if (m.better === 'neutral' || !Number.isFinite(ref)) return 'neutral';
  const tol = Math.max(0.25, Math.abs(ref) * 0.05); // within ±5% (or a quarter-minute) reads as "about average"
  const diff = value - ref;
  if (Math.abs(diff) <= tol) return 'similar';
  const good = m.better === 'lower' ? diff < 0 : diff > 0;
  return good ? 'better' : 'worse';
}
