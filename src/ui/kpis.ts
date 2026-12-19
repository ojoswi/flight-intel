import * as d3 from 'd3';
import { ACC_SIZE, MEASURES, MeasureKey } from '../data/model';
import { verdict } from '../data/aggregate';
import { Ctx, hasCityOrAirlineFilter } from './ctx';
import { COLORS, compareSentence, esc, fmtFlights, fmtMeasure, verdictColor } from './format';
import { ICONS } from './icons';
import { infoIcon, wireInfoIcons } from './tooltip';

const CARDS: { key: MeasureKey; icon: string; accent: string }[] = [
  { key: 'flights', icon: ICONS.plane, accent: COLORS.neutral },
  { key: 'arr', icon: ICONS.arrive, accent: COLORS.arrival },
  { key: 'dep', icon: ICONS.depart, accent: COLORS.departure },
  { key: 'rec', icon: ICONS.recover, accent: COLORS.recovered },
];

export function renderKpis(host: HTMLElement, ctx: Ctx) {
  const filtered = hasCityOrAirlineFilter(ctx.filters);
  host.innerHTML = CARDS.map(({ key, icon, accent }) => {
    const m = MEASURES[key];
    const v = m.value(ctx.agg.total);
    const ref = m.value(ctx.base.total);
    const selected = ctx.m.key === key;
    let sub = '<span class="kpi-sub muted">All flights in scope</span>';
    if (filtered && Number.isFinite(v)) {
      const vd = verdict(v, ref, m);
      const color = m.better === 'neutral' ? COLORS.muted : verdictColor(vd);
      sub = `<span class="kpi-sub" style="color:${color}">${esc(compareSentence(v, ref, m, 'all flights'))}</span>`;
    }
    const value = key === 'flights' ? fmtFlights(v) : fmtMeasure(v, m);
    return `<div class="kpi card${selected ? ' selected' : ''}" data-key="${key}" style="--accent:${accent}"
        role="button" tabindex="0" aria-pressed="${selected}" aria-label="${esc(m.label)}: ${value}. Select to show this measure in every chart.">
      <span class="kpi-icon">${icon}</span>
      <span class="kpi-body">
        <span class="kpi-label">${esc(m.label)} ${infoIcon(m.help)}</span>
        <span class="kpi-value">${value}</span>
        ${sub}
      </span>
      <span class="kpi-spark" data-key="${key}"></span>
    </div>`;
  }).join('');

  host.querySelectorAll<HTMLElement>('.kpi').forEach((b) => {
    const pick = () => ctx.setMeasure(b.dataset.key as MeasureKey);
    b.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('.info')) pick(); });
    b.addEventListener('keydown', (e) => {
      if (e.target === b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(); }
    });
  });
  host.querySelectorAll<HTMLElement>('.kpi-spark').forEach((s) => sparkline(s, ctx, s.dataset.key as MeasureKey));
  wireInfoIcons(host);
}

/** Weekly mini-trend for full weeks only (partial edge weeks would fake a dip). */
function sparkline(host: HTMLElement, ctx: Ctx, key: MeasureKey) {
  const m = MEASURES[key];
  const pts: [number, number][] = [];
  ctx.ds.weeks.forEach((t, w) => {
    if (ctx.agg.partialWeeks.has(w)) return;
    const v = m.value(ctx.agg.weeks, w * ACC_SIZE);
    if (Number.isFinite(v)) pts.push([t, v]);
  });
  if (pts.length < 2) return;
  const W = 84, H = 34;
  const x = d3.scaleLinear().domain(d3.extent(pts, (p) => p[0]) as [number, number]).range([2, W - 2]);
  const ext = d3.extent(pts, (p) => p[1]) as [number, number];
  const y = d3.scaleLinear().domain(ext[0] === ext[1] ? [ext[0] - 1, ext[1] + 1] : ext).range([H - 3, 3]);
  const line = d3.line<[number, number]>().x((p) => x(p[0])).y((p) => y(p[1])).curve(d3.curveMonotoneX);
  const last = pts[pts.length - 1];
  host.innerHTML = `<svg width="${W}" height="${H}" aria-hidden="true">
    <path d="${line(pts)}" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".75"/>
    <circle cx="${x(last[0])}" cy="${y(last[1])}" r="2.6" fill="currentColor"/></svg>`;
  host.title = `Weekly trend of ${m.label} (full weeks only)`;
}
