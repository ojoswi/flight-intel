/**
 * Tableau Viz Extension adapter.
 *
 * Reads the fields the author placed on Flight Intel's encoding tiles (Marks card),
 * pulls the worksheet's summary data and normalises it into a Dataset.
 * Encoding ids must match manifests/*.trex.
 */
import type { Worksheet, FieldInstance, DataTable } from '@tableau/extensions-api-types';
import { Dataset, weekStartUTC } from './model';
import { DatasetBuilder } from './builder';

// The Extensions API library is loaded by a <script> tag and exposes a global.
declare const tableau: any;

export interface EncodingSpec {
  id: string;          // logical role used by Flight Intel
  tile: string;        // the Marks-card tile (manifest encoding) it comes from
  label: string;
  required: boolean;
  hint: string;
}

/**
 * Viz Extensions allow at most four custom encoding tiles, so Flight Intel uses:
 *   airline  – Airline
 *   route    – Origin City, then Destination City (two fields)
 *   date     – Flight Date at exact-date Week level
 *   measures – Flights count, SUM(Departure Delay), SUM(Arrival Delay), and optionally
 *              CNT(Arrival Delay) and SUM(Taxi Out)
 * Fields on the Route and Measures tiles are recognised by name, falling back to their order.
 */
export const TILES = ['airline', 'route', 'date', 'measures'] as const;

export const ENCODINGS: EncodingSpec[] = [
  { id: 'airline', tile: 'Airline', label: 'Airline', required: true, hint: 'Drop Airline Name (or Airline Code) on the Airline tile.' },
  { id: 'origin', tile: 'Route', label: 'Origin City', required: true, hint: 'Drop Origin City Name on the Route tile (first).' },
  { id: 'dest', tile: 'Route', label: 'Destination City', required: true, hint: 'Drop Dest City Name on the Route tile (second).' },
  { id: 'date', tile: 'Week', label: 'Flight Date', required: true, hint: 'Drop Flight Date on the Week tile, then right-click it and choose the exact-date Week (e.g. "Week 5, 2015"), not Week Number.' },
  { id: 'flights', tile: 'Measures', label: 'Flights', required: true, hint: 'Drop Airline Code on the Measures tile and set it to Measure > Count. Each row is one flight.' },
  { id: 'dep', tile: 'Measures', label: 'Departure Delay', required: true, hint: 'Drop Departure Delay on the Measures tile as SUM.' },
  { id: 'arr', tile: 'Measures', label: 'Arrival Delay', required: true, hint: 'Drop Arrival Delay on the Measures tile as SUM.' },
  { id: 'arrN', tile: 'Measures', label: 'Arrival Count (optional)', required: false, hint: 'Drop Arrival Delay again as Count. Makes the arrival average exact when some arrival values are blank.' },
  { id: 'taxi', tile: 'Measures', label: 'Taxi Out (optional)', required: false, hint: 'Drop Taxi Out on the Measures tile as SUM to unlock the Taxi-Out measure.' },
];

export interface EncodingStatus extends EncodingSpec {
  field?: FieldInstance;
  warning?: string;
}

export interface LoadResult {
  status: EncodingStatus[];
  ready: boolean;
  dataset?: Dataset;
  warnings: string[];
}

export function worksheet(): Worksheet {
  return tableau.extensions.worksheetContent.worksheet as Worksheet;
}

/** Initialise the API. Resolves false (instead of hanging) when not running inside Tableau. */
export async function initTableau(timeoutMs = 3500): Promise<boolean> {
  if (typeof tableau === 'undefined' || !tableau.extensions) return false;
  try {
    const ok = await Promise.race([
      tableau.extensions.initializeAsync().then(() => true),
      new Promise<boolean>((r) => setTimeout(() => r(false), timeoutMs)),
    ]);
    return ok && !!tableau.extensions.worksheetContent;
  } catch {
    return false;
  }
}

async function tileFields(ws: Worksheet): Promise<Map<string, FieldInstance[]>> {
  const spec = await ws.getVisualSpecificationAsync();
  const map = new Map<string, FieldInstance[]>();
  if (spec.activeMarksSpecificationIndex < 0) return map;
  const marks = spec.marksSpecifications[spec.activeMarksSpecificationIndex];
  for (const e of marks.encodings) {
    const list = map.get(e.id) ?? [];
    list.push(e.field);
    map.set(e.id, list);
  }
  return map;
}

const agg = (f?: FieldInstance) => String(f?.aggregation ?? '').toLowerCase();
const isCount = (f: FieldInstance) => ['count', 'countd'].includes(agg(f));

/** Resolve logical roles from the four tiles. Exported for unit tests. */
export function resolveRoles(tiles: Map<string, FieldInstance[]>): Map<string, FieldInstance> {
  const roles = new Map<string, FieldInstance>();
  const first = (id: string) => tiles.get(id)?.[0];
  if (first('airline')) roles.set('airline', first('airline')!);
  if (first('date')) roles.set('date', first('date')!);

  // Route: by name, then by order
  const route = [...(tiles.get('route') ?? [])];
  const take = (pred: (f: FieldInstance) => boolean) => {
    const i = route.findIndex(pred);
    return i >= 0 ? route.splice(i, 1)[0] : undefined;
  };
  const o = take((f) => /orig|from|depart/i.test(f.name));
  const d = take((f) => /dest|arriv|\bto\b/i.test(f.name));
  const origin = o ?? route.shift();
  const dest = d ?? route.shift();
  if (origin) roles.set('origin', origin);
  if (dest) roles.set('dest', dest);

  // Measures: by name + aggregation, then by order for anything unmatched
  const ms = [...(tiles.get('measures') ?? [])];
  const pick = (id: string, pred: (f: FieldInstance) => boolean) => {
    const i = ms.findIndex(pred);
    if (i >= 0) roles.set(id, ms.splice(i, 1)[0]);
  };
  pick('arrN', (f) => /arr/i.test(f.name) && isCount(f));
  pick('dep', (f) => /dep/i.test(f.name) && !isCount(f));
  pick('arr', (f) => /arr/i.test(f.name) && !isCount(f));
  pick('taxi', (f) => /taxi/i.test(f.name) && !isCount(f));
  pick('flights', (f) => isCount(f) || /flight|record|count|rows/i.test(f.name));
  for (const id of ['flights', 'dep', 'arr']) if (!roles.has(id) && ms.length) roles.set(id, ms.shift()!);
  return roles;
}

function checkField(spec: EncodingSpec, f: FieldInstance | undefined): string | undefined {
  if (!f) return undefined;
  const a = agg(f);
  if (['dep', 'arr', 'taxi'].includes(spec.id) && !['sum', 'avg'].includes(a))
    return `${f.name} uses ${a.toUpperCase()}. Use SUM so averages can be recalculated correctly.`;
  if (spec.id === 'flights' && a === 'countd')
    return 'Count Distinct counts unique values, not flights. Use Count instead.';
  if (spec.id === 'date' && ['week', 'weekday', 'year', 'month', 'qtr', 'day'].includes(a))
    return 'This is a date part (like a week number), so weeks from different years would merge. Right-click Flight Date and choose the exact-date Week.';
  return undefined;
}

function toWeek(v: unknown): number | undefined {
  if (v instanceof Date && !isNaN(v.getTime())) return weekStartUTC(v.getFullYear(), v.getMonth(), v.getDate());
  if (typeof v === 'string') {
    const m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return weekStartUTC(+m[1], +m[2] - 1, +m[3]);
    const t = Date.parse(v);
    if (!isNaN(t)) { const d = new Date(t); return weekStartUTC(d.getFullYear(), d.getMonth(), d.getDate()); }
  }
  return undefined;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

export async function loadFromWorksheet(): Promise<LoadResult> {
  const ws = worksheet();
  const fields = resolveRoles(await tileFields(ws));
  const status: EncodingStatus[] = ENCODINGS.map((s) => {
    const field = fields.get(s.id);
    return { ...s, field, warning: checkField(s, field) };
  });
  const ready = status.every((s) => !s.required || (s.field && !s.warning?.startsWith('This is a date part')));
  const warnings = status.filter((s) => s.field && s.warning).map((s) => `${s.label}: ${s.warning}`);
  if (!ready) return { status, ready, warnings };

  const reader = await ws.getSummaryDataReaderAsync(undefined, {
    ignoreSelection: true,
    includeDataValuesOption: tableau.IncludeDataValuesOption.OnlyNativeValues,
  });
  let table: DataTable;
  try { table = await reader.getAllPagesAsync(); } finally { await reader.releaseAsync(); }

  const col = (id: string) => {
    const f = fields.get(id);
    if (!f) return -1;
    const prefix: Record<string, string> = { sum: 'SUM', count: 'CNT', countd: 'CNTD', avg: 'AVG', 'trunc-week': 'WEEK', week: 'WEEK' };
    const p = prefix[agg(f)];
    const c = table.columns.find((x) => x.fieldName === f.name)
      ?? table.columns.find((x) => x.fieldId === f.fieldId)
      ?? (p ? table.columns.find((x) => x.fieldName === `${p}(${f.name})`) : undefined)
      ?? table.columns.find((x) => x.fieldName.includes(f.name));
    return c ? c.index : -1;
  };
  const ix = Object.fromEntries(ENCODINGS.map((e) => [e.id, col(e.id)])) as Record<string, number>;
  const avg = { dep: agg(fields.get('dep')) === 'avg', arr: agg(fields.get('arr')) === 'avg', taxi: agg(fields.get('taxi')) === 'avg' };

  const b = new DatasetBuilder();
  b.hasTaxi = ix.taxi >= 0;
  let skipped = 0;
  for (const row of table.data) {
    const val = (k: string) => (ix[k] >= 0 ? row[ix[k]].nativeValue ?? row[ix[k]].value : undefined);
    const airline = val('airline'), origin = val('origin'), dest = val('dest');
    const week = toWeek(val('date'));
    if (airline == null || origin == null || dest == null || week === undefined) { skipped++; continue; }
    const flights = num(val('flights'));
    if (!(flights > 0)) continue;
    const arrN = ix.arrN >= 0 ? num(val('arrN')) : flights;
    // AVG fields are converted back to sums (avg × count) so later re-averaging stays exact.
    const dep = num(val('dep')) * (avg.dep ? flights : 1);
    const arr = num(val('arr')) * (avg.arr ? arrN : 1);
    const taxi = ix.taxi >= 0 ? num(val('taxi')) * (avg.taxi ? flights : 1) : 0;
    b.add({ airline: String(airline), origin: String(origin), dest: String(dest), week, flights, dep, arr, arrN, taxi });
  }
  if (skipped) warnings.push(`${skipped.toLocaleString()} rows had a blank airline, city or date and were left out.`);
  return { status, ready, warnings, dataset: b.build(`Worksheet · ${ws.name}`) };
}

/** Persisted user choices (measure, airline view) travel with the workbook. */
export function getSetting(key: string): string | undefined {
  try { return tableau.extensions.settings.get(key); } catch { return undefined; }
}
export async function saveSettings(values: Record<string, string>) {
  try {
    for (const [k, v] of Object.entries(values)) tableau.extensions.settings.set(k, v);
    await tableau.extensions.settings.saveAsync();
  } catch { /* settings are a convenience; ignore failures (e.g. viewer without edit rights) */ }
}

export function onSummaryDataChanged(cb: () => void) {
  worksheet().addEventListener(tableau.TableauEventType.SummaryDataChanged, cb);
}
