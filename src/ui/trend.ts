import * as d3 from 'd3';
import { ACC_SIZE, MEASURES, MeasureDef } from '../data/model';
import { Ctx } from './ctx';
import { COLORS, esc, fmtFlights, fmtMeasure, fmtWeek, fmtWeekRange } from './format';
import { hideTip, showTip } from './tooltip';

interface Series { m: MeasureDef; color: string; values: number[]; emphasis: boolean }

/**
 * Weekly trend. For delay-type measures it shows departure and arrival delay together,
 * and shades the gap between them – that gap *is* the time recovered in the air.
 */
export function renderTrend(host: HTMLElement, legendHost: HTMLElement, ctx: Ctx) {
  host.innerHTML = '';
  const width = Math.max(220, host.clientWidth);
  const height = Math.max(120, host.clientHeight);
  const { ds, agg, m } = ctx;
  const weeks = ds.weeks;
  const val = (md: MeasureDef) => weeks.map((_, w) => md.value(agg.weeks, w * ACC_SIZE));

  const delayMode = m.key === 'arr' || m.key === 'dep' || m.key === 'rec';
  const series: Series[] = delayMode
    ? [
        { m: MEASURES.dep, color: COLORS.departure, values: val(MEASURES.dep), emphasis: m.key !== 'arr' },
        { m: MEASURES.arr, color: COLORS.arrival, values: val(MEASURES.arr), emphasis: m.key !== 'dep' },
      ]
    : [{ m, color: m.key === 'taxi' ? COLORS.taxi : COLORS.neutral, values: val(m), emphasis: true }];

  legendHost.innerHTML = (delayMode
    ? series.map((s) => `<span><i class="swatch" style="background:${s.color}"></i>${esc(s.m.short)}</span>`).join('') +
      `<span><i class="swatch band"></i>Gap = time recovered</span>`
    : `<span><i class="swatch" style="background:${series[0].color}"></i>${esc(m.short)}</span>`) +
    (agg.partialWeeks.size ? '<span><i class="swatch hollow"></i>Partial week</span>' : '');

  const margin = { top: 20, right: 14, bottom: 26, left: 40 };
  const svg = d3.select(host).append('svg').attr('width', width).attr('height', height)
    .attr('role', 'img').attr('aria-label', `Weekly trend of ${delayMode ? 'departure and arrival delay' : m.label}`);
  const defined = (v: number) => Number.isFinite(v);
  const all = series.flatMap((s) => s.values.filter(defined));
  if (!all.length) { host.innerHTML = '<div class="empty">No flights match the current filters.</div>'; return; }

  const x = d3.scaleUtc().domain(d3.extent(weeks) as [number, number]).range([margin.left, width - margin.right]);
  const isVolume = m.unit === 'flights';
  const yMin = isVolume ? 0 : Math.min(0, d3.min(all)!);
  const y = d3.scaleLinear().domain([yMin, d3.max(all)! * 1.08 || 1]).nice().range([height - margin.bottom, margin.top]);

  // grid + axes
  svg.append('g').attr('class', 'gridlines').selectAll('line').data(y.ticks(4)).join('line')
    .attr('x1', margin.left).attr('x2', width - margin.right).attr('y1', (t) => y(t)).attr('y2', (t) => y(t));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(${margin.left - 6},0)`)
    .call(d3.axisLeft(y).ticks(4).tickSize(0).tickFormat((t) => (isVolume ? fmtFlights(+t) : String(t))))
    .call((g) => g.select('.domain').remove());
  svg.append('text').attr('class', 'axis-title').attr('x', 4).attr('y', 9).text(isVolume ? 'flights' : 'min');
  const tickEvery = Math.max(1, Math.ceil(weeks.length / Math.max(2, Math.floor(width / 70))));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${height - margin.bottom + 6})`)
    .call(d3.axisBottom(x).tickValues(weeks.filter((_, i) => i % tickEvery === 0).map((t) => new Date(t))).tickSize(0)
      .tickFormat((t) => fmtWeek(+t)))
    .call((g) => g.select('.domain').remove());

  const full = (i: number) => !agg.partialWeeks.has(i);

  if (delayMode) {
    // shaded gap between departure and arrival = time recovered
    const area = d3.area<number>()
      .defined((i) => defined(series[0].values[i]) && defined(series[1].values[i]))
      .x((i) => x(weeks[i])).y0((i) => y(series[1].values[i])).y1((i) => y(series[0].values[i]))
      .curve(d3.curveMonotoneX);
    svg.append('path').attr('d', area(d3.range(weeks.length))!)
      .attr('fill', COLORS.recovered).attr('opacity', m.key === 'rec' ? 0.22 : 0.1);
  }

  for (const s of series) {
    const line = d3.line<number>().defined((i) => defined(s.values[i])).x((i) => x(weeks[i])).y((i) => y(s.values[i])).curve(d3.curveMonotoneX);
    // dashed across partial weeks, solid across full weeks
    svg.append('path').attr('d', line(d3.range(weeks.length))!).attr('fill', 'none').attr('stroke', s.color)
      .attr('stroke-width', s.emphasis ? 2.4 : 1.4).attr('stroke-dasharray', '3 4').attr('opacity', s.emphasis ? 0.9 : 0.5);
    const solid = d3.line<number>().defined((i) => defined(s.values[i]) && full(i)).x((i) => x(weeks[i])).y((i) => y(s.values[i])).curve(d3.curveMonotoneX);
    svg.append('path').attr('d', solid(d3.range(weeks.length))!).attr('fill', 'none').attr('stroke', s.color)
      .attr('stroke-width', s.emphasis ? 2.6 : 1.5).attr('opacity', s.emphasis ? 1 : 0.55);
    svg.append('g').selectAll('circle').data(d3.range(weeks.length).filter((i) => defined(s.values[i]))).join('circle')
      .attr('cx', (i) => x(weeks[i])).attr('cy', (i) => y(s.values[i])).attr('r', s.emphasis ? 3.4 : 2.4)
      .attr('fill', (i) => (full(i) ? s.color : '#fff')).attr('stroke', s.color).attr('stroke-width', 1.6)
      .attr('opacity', s.emphasis ? 1 : 0.6);
  }

  // hover crosshair
  const cross = svg.append('line').attr('class', 'crosshair').attr('y1', margin.top).attr('y2', height - margin.bottom).style('opacity', 0);
  svg.append('rect').attr('x', margin.left).attr('y', margin.top).attr('width', width - margin.left - margin.right)
    .attr('height', height - margin.top - margin.bottom).attr('fill', 'transparent')
    .on('mousemove', (e: MouseEvent) => {
      const [mx] = d3.pointer(e);
      const i = d3.minIndex(weeks, (t) => Math.abs(x(t) - mx));
      cross.attr('x1', x(weeks[i])).attr('x2', x(weeks[i])).style('opacity', 1);
      const flights = agg.weeks[i * ACC_SIZE];
      const rows = series.map((s) => `<div><i class="swatch" style="background:${s.color}"></i>${esc(s.m.short)}: <b>${fmtMeasure(s.values[i], s.m)}</b></div>`);
      if (delayMode) rows.push(`<div><i class="swatch band"></i>Time recovered: <b>${fmtMeasure(MEASURES.rec.value(agg.weeks, i * ACC_SIZE), MEASURES.rec, { signed: true })}</b></div>`);
      showTip(`<div class="tip-title">${fmtWeekRange(weeks[i])}</div>${rows.join('')}
        <div class="muted">${fmtFlights(flights)} flights</div>
        ${full(i) ? '' : '<div class="tip-warn">Partial week: fewer days of data, so read with care.</div>'}`, e.clientX, e.clientY);
    })
    .on('mouseleave', () => { cross.style('opacity', 0); hideTip(); });
}
