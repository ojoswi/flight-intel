import { Dataset } from './model';

/** Incrementally builds a columnar Dataset from records, interning names. */
export class DatasetBuilder {
  private airlineIdx = new Map<string, number>();
  private cityIdx = new Map<string, number>();
  private weekIdx = new Map<number, number>();
  airlines: string[] = [];
  cities: string[] = [];
  weeks: number[] = [];
  private cols = { a: [] as number[], o: [] as number[], d: [] as number[], w: [] as number[],
    f: [] as number[], dep: [] as number[], arr: [] as number[], arrN: [] as number[], taxi: [] as number[] };
  hasTaxi = false;

  private intern<K>(m: Map<K, number>, list: K[], k: K): number {
    let i = m.get(k);
    if (i === undefined) { i = list.length; m.set(k, i); list.push(k); }
    return i;
  }

  add(r: { airline: string; origin: string; dest: string; week: number; flights: number;
    dep: number; arr: number; arrN: number; taxi: number }) {
    const c = this.cols;
    c.a.push(this.intern(this.airlineIdx, this.airlines, r.airline));
    c.o.push(this.intern(this.cityIdx, this.cities, r.origin));
    c.d.push(this.intern(this.cityIdx, this.cities, r.dest));
    c.w.push(this.intern(this.weekIdx, this.weeks, r.week));
    c.f.push(r.flights); c.dep.push(r.dep); c.arr.push(r.arr); c.arrN.push(r.arrN); c.taxi.push(r.taxi);
  }

  build(sourceLabel: string): Dataset {
    // Re-map weeks so ids are in chronological order (charts rely on it).
    const order = this.weeks.map((t, i) => [t, i] as const).sort((x, y) => x[0] - y[0]);
    const remap = new Int32Array(this.weeks.length);
    order.forEach(([, old], neu) => (remap[old] = neu));
    const c = this.cols;
    return {
      airlines: this.airlines,
      cities: this.cities,
      weeks: order.map(([t]) => t),
      n: c.a.length,
      a: Int32Array.from(c.a), o: Int32Array.from(c.o), d: Int32Array.from(c.d),
      w: Int32Array.from(c.w, (x) => remap[x]),
      f: Float64Array.from(c.f), dep: Float64Array.from(c.dep), arr: Float64Array.from(c.arr),
      arrN: Float64Array.from(c.arrN), taxi: Float64Array.from(c.taxi),
      hasTaxi: this.hasTaxi,
      sourceLabel,
    };
  }
}

/** Loads the bundled preview file (real data from US-Flight-Data-Ojo, pre-aggregated by week). */
export async function loadDemo(url: string): Promise<Dataset> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load preview data (${res.status})`);
  const j = await res.json();
  const r = j.rows;
  const n = r.a.length;
  // weeks in the file are in first-seen order; sort them chronologically and remap ids
  const raw = (j.weeks as string[]).map((s) => Date.parse(s + 'T00:00:00Z'));
  const order = raw.map((t, i) => [t, i] as const).sort((x, y) => x[0] - y[0]);
  const remap = new Int32Array(raw.length);
  order.forEach(([, old], neu) => (remap[old] = neu));
  return {
    airlines: j.airlines,
    cities: j.cities,
    weeks: order.map(([t]) => t),
    n,
    a: Int32Array.from(r.a), o: Int32Array.from(r.o), d: Int32Array.from(r.d),
    w: Int32Array.from(r.w as number[], (x) => remap[x]),
    f: Float64Array.from(r.f), dep: Float64Array.from(r.dep), arr: Float64Array.from(r.arr),
    arrN: Float64Array.from(r.arrN), taxi: Float64Array.from(r.taxi),
    hasTaxi: true,
    sourceLabel: 'Preview data · US-Flight-Data-Ojo',
  };
}
