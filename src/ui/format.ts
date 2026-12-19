import { MeasureDef } from '../data/model';
import type { Verdict } from '../data/aggregate';

export const COLORS = {
  better: '#0f9f9a',     // teal – better than average
  worse: '#e8772e',      // orange – worse than average
  similar: '#8fa0b8',    // grey – about average
  neutral: '#2f6fde',    // blue – volume (no good/bad)
  arrival: '#2f6fde',
  departure: '#7a5af5',
  recovered: '#0f9f9a',
  taxi: '#b0761b',
  ink: '#13233f',
  muted: '#5b6b84',
  grid: '#e3e9f2',
};

export const verdictColor = (v: Verdict) => COLORS[v];

export const verdictText: Record<Verdict, string> = {
  better: 'Better than average',
  worse: 'Worse than average',
  similar: 'About average',
  neutral: '',
};

export function fmtFlights(n: number): string {
  if (!Number.isFinite(n)) return '–';
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 2).replace(/\.?0+$/, '') + 'M';
  if (n >= 1e5) return Math.round(n / 1e3) + 'K';
  if (n >= 1e4) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  return Math.round(n).toLocaleString();
}

export const fmtInt = (n: number) => (Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '–');

export function fmtMin(v: number, signed = false): string {
  if (!Number.isFinite(v)) return '–';
  const s = Math.abs(v) < 0.05 ? '0.0' : v.toFixed(1);
  return (signed && v > 0.05 ? '+' : '') + s + ' min';
}

export function fmtMeasure(v: number, m: MeasureDef, opts: { signed?: boolean; compact?: boolean } = {}): string {
  if (m.unit === 'flights') return opts.compact ? fmtFlights(v) : fmtInt(v);
  return fmtMin(v, opts.signed);
}

/** Plain-language comparison sentence, e.g. "2.3 min less delay than average". */
export function compareSentence(v: number, ref: number, m: MeasureDef, refLabel = 'the average'): string {
  if (!Number.isFinite(v) || !Number.isFinite(ref)) return '';
  if (m.unit === 'flights') {
    const pct = ref > 0 ? (v / ref) * 100 : NaN;
    return Number.isFinite(pct) ? `${pct.toFixed(1)}% of ${refLabel}` : '';
  }
  const diff = v - ref;
  if (Math.abs(diff) < 0.05) return `Same as ${refLabel}`;
  const mag = Math.abs(diff).toFixed(1) + ' min';
  return `${mag} ${diff > 0 ? 'more' : 'less'} than ${refLabel}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtWeek(t: number): string {
  const d = new Date(t);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
export function fmtWeekRange(t: number): string {
  const e = new Date(t + 6 * 86400000);
  return `Week of ${fmtWeek(t)} – ${MONTHS[e.getUTCMonth()]} ${e.getUTCDate()}, ${e.getUTCFullYear()}`;
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
