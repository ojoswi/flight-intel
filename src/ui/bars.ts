import * as d3 from 'd3';
import { MeasureDef } from '../data/model';
import { Ranked, verdict } from '../data/aggregate';
import { COLORS, compareSentence, esc, fmtInt, fmtMeasure, verdictColor, verdictText } from './format';
import { hideTip, showTip } from './tooltip';

export interface BarOpts {
  items: Ranked[];
  m: MeasureDef;
  ref: number;               // average of the population shown (reference line)
  refLabel: string;
  selectedId: number;        // highlighted item (-1 = none)
  label: (r: Ranked) => string;
  orientation: 'h' | 'v';
  onClick: (r: Ranked) => void;
  clickHint: (r: Ranked) => string;
  ariaLabel: string;
}

/** Ranked bar chart with an average reference line; bars colored better / about / worse than average. */
export function renderBars(host: HTMLElement, o: BarOpts) {
  host.innerHTML = '';
  const width = Math.max(160, host.clientWidth);
  const height = Math.max(100, host.clientHeight);
  const { items, m } = o;
  if (!items.length) {
    host.innerHTML = '<div class="empty">No flights match the current filters.</div>';
    return;
  }
  const svg = d3.select(host).append('svg').attr('width', width).attr('height', height)
    .attr('role', 'img').attr('aria-label', o.ariaLabel);

  const vals = items.map((d) => d.value);
  const lo = Math.min(0, d3.min(vals)!, m.unit === 'flights' ? 0 : o.ref);
  const hi = Math.max(0, d3.max(vals)!, m.unit === 'flights' ? 0 : o.ref);
  const color = (d: Ranked) => (m.better === 'neutral' ? COLORS.neutral : verdictColor(verdict(d.value, o.ref, m)));
  const dim = (d: Ranked) => (o.selectedId >= 0 && d.id !== o.selectedId ? 0.35 : 1);
  const valueText = (d: Ranked) => fmtMeasure(d.value, m, { compact: true });

  const tip = (d: Ranked) => {
    const vd = verdict(d.value, o.ref, m);
    return `<div class="tip-title">${esc(d.name)}</div>
      <div><b>${esc(m.label)}:</b> ${fmtMeasure(d.value, m)}</div>
      ${m.better !== 'neutral' ? `<div class="tip-verdict" style="color:${verdictColor(vd)}">${verdictText[vd]} · ${esc(compareSentence(d.value, o.ref, m, o.refLabel))}</div>` : ''}
      <div class="muted">Based on ${fmtInt(d.flights)} flights</div>
      <div class="tip-hint">${esc(o.clickHint(d))}</div>`;
  };

  let marks: d3.Selection<SVGRectElement, Ranked, SVGGElement, unknown>;
  let refLine: { x1: number; x2: number; y1: number; y2: number; tx: number; ty: number; anchor: string };

  if (o.orientation === 'h') {
    const labelW = Math.min(150, Math.max(70, width * 0.34));
    const valueW = 58;
    const top = 6, bottom = 22;
    const x = d3.scaleLinear().domain([lo, hi]).nice().range([labelW + 8, width - valueW]);
    const y = d3.scaleBand<number>().domain(items.map((d) => d.id)).range([top, height - bottom]).padding(0.28);
    const g = svg.append('g');
    marks = g.selectAll<SVGRectElement, Ranked>('rect').data(items).join('rect')
      .attr('x', (d) => x(Math.min(0, d.value))).attr('width', (d) => Math.max(1, Math.abs(x(d.value) - x(0))))
      .attr('y', (d) => y(d.id)!).attr('height', y.bandwidth()).attr('rx', 3)
      .attr('fill', color).attr('opacity', dim);
    g.selectAll('text.lbl').data(items).join('text').attr('class', 'bar-label')
      .attr('x', labelW).attr('y', (d) => y(d.id)! + y.bandwidth() / 2).attr('dy', '0.35em').attr('text-anchor', 'end')
      .attr('opacity', dim).text((d) => o.label(d))
      .each(function (d) { truncate(this as SVGTextElement, labelW - 4, o.label(d)); });
    g.selectAll('text.val').data(items).join('text').attr('class', 'bar-value')
      .attr('x', (d) => (d.value >= 0 ? x(d.value) + 5 : x(0) + 5)).attr('y', (d) => y(d.id)! + y.bandwidth() / 2)
      .attr('dy', '0.35em').attr('opacity', dim).text(valueText);
    if (lo < 0) g.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', top).attr('y2', height - bottom).attr('stroke', COLORS.muted).attr('stroke-width', 1);
    refLine = { x1: x(o.ref), x2: x(o.ref), y1: top - 2, y2: height - bottom + 2, tx: x(o.ref), ty: height - 6, anchor: 'middle' };
  } else {
    const left = 6, right = 6, top = 20, bottom = 34;
    const x = d3.scaleBand<number>().domain(items.map((d) => d.id)).range([left, width - right]).padding(0.32);
    const y = d3.scaleLinear().domain([lo, hi]).nice().range([height - bottom, top]);
    const g = svg.append('g');
    marks = g.selectAll<SVGRectElement, Ranked>('rect').data(items).join('rect')
      .attr('x', (d) => x(d.id)!).attr('width', x.bandwidth())
      .attr('y', (d) => y(Math.max(0, d.value))).attr('height', (d) => Math.max(1, Math.abs(y(d.value) - y(0))))
      .attr('rx', 3).attr('fill', color).attr('opacity', dim);
    g.selectAll('text.val').data(items).join('text').attr('class', 'bar-value')
      .attr('x', (d) => x(d.id)! + x.bandwidth() / 2).attr('text-anchor', 'middle')
      .attr('y', (d) => (d.value >= 0 ? y(d.value) - 5 : y(0) - 5)).attr('opacity', dim).text(valueText);
    g.selectAll('text.lbl').data(items).join('text').attr('class', 'bar-label')
      .attr('x', (d) => x(d.id)! + x.bandwidth() / 2).attr('y', height - bottom + 15).attr('text-anchor', 'middle')
      .attr('opacity', dim).text((d) => o.label(d))
      .each(function (d) { truncate(this as SVGTextElement, x.step() - 2, o.label(d)); });
    g.append('line').attr('x1', left).attr('x2', width - right).attr('y1', y(0)).attr('y2', y(0)).attr('stroke', COLORS.grid);
    refLine = { x1: left, x2: width - right, y1: y(o.ref), y2: y(o.ref), tx: width - right, ty: y(o.ref) - 4, anchor: 'end' };
  }

  if (m.better !== 'neutral' && Number.isFinite(o.ref)) {
    svg.insert('line', ':first-child').attr('class', 'ref-line')
      .attr('x1', refLine.x1).attr('x2', refLine.x2).attr('y1', refLine.y1).attr('y2', refLine.y2);
    // vertical charts state the average in the subtitle instead, so it never collides with bar values
    if (o.orientation === 'h') svg.append('text').attr('class', 'ref-label').attr('x', refLine.tx).attr('y', refLine.ty)
      .attr('text-anchor', refLine.anchor).text(`Avg ${fmtMeasure(o.ref, m)}`);
  }

  marks.attr('tabindex', 0).attr('role', 'button').style('cursor', 'pointer')
    .attr('aria-label', (d) => `${d.name}: ${fmtMeasure(d.value, m)}. ${o.clickHint(d)}`)
    .on('mouseenter mousemove', (e: MouseEvent, d) => showTip(tip(d), e.clientX, e.clientY))
    .on('mouseleave', hideTip)
    .on('focus', (e: FocusEvent, d) => { const r = (e.target as Element).getBoundingClientRect(); showTip(tip(d), r.right, r.top); })
    .on('blur', hideTip)
    .on('click', (_e, d) => { hideTip(); o.onClick(d); })
    .on('keydown', (e: KeyboardEvent, d) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.onClick(d); } });
}

function truncate(node: SVGTextElement, maxW: number, full: string) {
  let s = full;
  while (s.length > 3 && node.getComputedTextLength() > maxW) {
    s = s.slice(0, -1);
    node.textContent = s.trimEnd() + '…';
  }
  if (s !== full) {
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    t.textContent = full;
    node.appendChild(t);
  }
}
