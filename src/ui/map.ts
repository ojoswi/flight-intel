import * as d3 from 'd3';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import statesTopo from 'us-atlas/states-10m.json';
import coords from '../data/city-coords.json';
import { ACC_SIZE, shortCity } from '../data/model';
import { verdict, sumAcc } from '../data/aggregate';
import { Ctx } from './ctx';
import { COLORS, compareSentence, esc, fmtInt, fmtMeasure, verdictColor, verdictText } from './format';
import { hideTip, showTip } from './tooltip';

type LatLon = { lat: number; lon: number; ref?: string };
const CITY: Record<string, LatLon> = coords as Record<string, LatLon>;

// Lower 48 + DC only (FIPS for AK, HI and territories removed).
const EXCLUDE = new Set(['02', '15', '60', '66', '69', '72', '78']);
const topo = statesTopo as unknown as Topology<{ states: GeometryCollection }>;
const allStates = feature(topo, topo.objects.states) as FeatureCollection<Geometry>;
const lower48: FeatureCollection<Geometry> = {
  type: 'FeatureCollection',
  features: allStates.features.filter((f: Feature) => !EXCLUDE.has(String(f.id))),
};

const MAX_ROUTES = 350;

export function renderMap(host: HTMLElement, ctx: Ctx) {
  host.innerHTML = '';
  const width = Math.max(200, host.clientWidth);
  const height = Math.max(160, host.clientHeight);
  const { ds, agg, m } = ctx;
  const nc = ds.cities.length;

  // On wide cards, reserve a side panel for the busiest-routes list so the map is not lost in empty space.
  const sideW = width > 760 ? Math.min(250, width * 0.27) : 0;
  const mapW = width - sideW;
  const projection = d3.geoAlbers().fitExtent([[10, 10], [mapW - 10, height - 28]], lower48);
  const path = d3.geoPath(projection);
  const pos = (i: number): [number, number] | null => {
    const c = CITY[ds.cities[i]];
    if (!c) return null;
    const p = projection([c.lon, c.lat]);
    return p ? [p[0], p[1]] : null;
  };

  const svg = d3.select(host).append('svg').attr('width', width).attr('height', height)
    .attr('role', 'img')
    .attr('aria-label', `Map of US flight routes. Dots are cities sized by flights and colored by ${m.label} compared with the average.`);

  const defs = svg.append('defs');
  const glow = defs.append('filter').attr('id', 'fi-glow').attr('x', '-50%').attr('y', '-50%').attr('width', '200%').attr('height', '200%');
  glow.append('feGaussianBlur').attr('stdDeviation', 2.2).attr('result', 'b');
  const merge = glow.append('feMerge');
  merge.append('feMergeNode').attr('in', 'b');
  merge.append('feMergeNode').attr('in', 'SourceGraphic');

  svg.append('g').selectAll('path').data(lower48.features).join('path')
    .attr('d', path as never).attr('fill', '#16305a').attr('stroke', '#3a5f96').attr('stroke-width', 0.6);

  // ---- routes: undirected pairs, busiest first
  const pairs: { a: number; b: number; f: number }[] = [];
  for (let o = 0; o < nc; o++) for (let d = o + 1; d < nc; d++) {
    const f = agg.routes[o * nc + d] + agg.routes[d * nc + o];
    if (f > 0) pairs.push({ a: o, b: d, f });
  }
  pairs.sort((x, y) => y.f - x.f);
  const shown = pairs.slice(0, MAX_ROUTES).filter((p) => pos(p.a) && pos(p.b));
  const maxF = d3.max(shown, (p) => p.f) ?? 1;
  const wScale = d3.scaleSqrt().domain([0, maxF]).range([0.3, 3.2]);
  const oScale = d3.scaleSqrt().domain([0, maxF]).range([0.12, 0.85]);
  const arc = (p: { a: number; b: number }) => {
    const [x1, y1] = pos(p.a)!, [x2, y2] = pos(p.b)!;
    const dx = x2 - x1, dy = y2 - y1, dist = Math.hypot(dx, dy);
    const mx = (x1 + x2) / 2 - dy * 0.18, my = (y1 + y2) / 2 + dx * 0.18 - dist * 0.05;
    return `M${x1},${y1}Q${mx},${my} ${x2},${y2}`;
  };
  const routeG = svg.append('g').attr('filter', 'url(#fi-glow)').style('mix-blend-mode', 'screen');
  const routes = routeG.selectAll('path').data(shown).join('path')
    .attr('d', arc).attr('fill', 'none').attr('stroke', '#ffb347')
    .attr('stroke-width', (p) => wScale(p.f)).attr('stroke-opacity', (p) => oScale(p.f))
    .attr('stroke-linecap', 'round');

  // ---- city dots: size = flights in+out, color = measure vs average (departing flights)
  const originRef = m.value(sumAcc(agg.origins, nc));
  const cities = d3.range(nc).filter((i) => agg.traffic[i] > 0 && pos(i)).map((i) => {
    const v = m.value(agg.origins, i * ACC_SIZE);
    return { i, p: pos(i)!, traffic: agg.traffic[i], v, vd: verdict(v, originRef, m), dep: agg.origins[i * ACC_SIZE] };
  }).sort((x, y) => y.traffic - x.traffic);
  const maxT = d3.max(cities, (c) => c.traffic) ?? 1;
  const rScale = d3.scaleSqrt().domain([0, maxT]).range([1.2, Math.max(8, Math.min(16, width / 60))]);
  const dotColor = (c: (typeof cities)[number]) =>
    m.better === 'neutral' || !Number.isFinite(c.v) || c.dep < 30 ? '#ffd38a' : verdictColor(c.vd);

  const dotG = svg.append('g');
  const dots = dotG.selectAll('circle').data([...cities].reverse()).join('circle')
    .attr('cx', (c) => c.p[0]).attr('cy', (c) => c.p[1]).attr('r', (c) => rScale(c.traffic))
    .attr('fill', dotColor).attr('fill-opacity', 0.92)
    .attr('stroke', (c) => (c.i === ctx.filters.origin || c.i === ctx.filters.dest ? '#ffffff' : '#0b1f3a'))
    .attr('stroke-width', (c) => (c.i === ctx.filters.origin || c.i === ctx.filters.dest ? 2.4 : 0.8))
    .style('cursor', 'pointer');

  // labels for the busiest few
  const labelN = width > 700 ? 12 : width > 450 ? 7 : 3;
  const placed: DOMRect[] = [];
  svg.append('g').selectAll('text').data(cities.slice(0, labelN)).join('text')
    .attr('x', (c) => c.p[0] + rScale(c.traffic) + 3).attr('y', (c) => c.p[1] + 3)
    .text((c) => shortCity(ds.cities[c.i]))
    .attr('class', 'map-label')
    .each(function () {
      // greedy collision check: hide a label that would overlap one already placed
      const self = this as SVGTextElement;
      const b = self.getBBox();
      const clash = placed.some((p) => b.x < p.x + p.width && b.x + b.width > p.x && b.y < p.y + p.height && b.y + b.height > p.y);
      if (clash) self.remove(); else placed.push(b);
    });

  const cityTip = (c: (typeof cities)[number]) => {
    const name = ds.cities[c.i];
    const lines = [`<div class="tip-title">${esc(name)}</div>`,
      `<div>${fmtInt(c.traffic)} flights in + out (in current filters)</div>`];
    if (m.better !== 'neutral' && c.dep >= 30) {
      lines.push(`<div><b>${esc(m.label)}</b> for departures: ${fmtMeasure(c.v, m)}</div>`,
        `<div class="tip-verdict" style="color:${verdictColor(c.vd)}">${verdictText[c.vd]} · ${esc(compareSentence(c.v, originRef, m))}</div>`);
    } else if (m.better !== 'neutral') {
      lines.push('<div class="muted">Too few departures to judge reliably.</div>');
    }
    lines.push(`<div class="tip-hint">${ctx.filters.origin === c.i ? 'Click to clear the origin filter' : 'Click to filter to flights leaving this city'}</div>`);
    return lines.join('');
  };

  dots.on('mouseenter', (e: MouseEvent, c) => {
    routes.attr('stroke-opacity', (p) => (p.a === c.i || p.b === c.i ? 0.95 : 0.04));
    showTip(cityTip(c), e.clientX, e.clientY);
  }).on('mousemove', (e: MouseEvent, c) => showTip(cityTip(c), e.clientX, e.clientY))
    .on('mouseleave', () => { routes.attr('stroke-opacity', (p) => oScale(p.f)); hideTip(); })
    .on('click', (_e, c) => ctx.setFilters({ origin: ctx.filters.origin === c.i ? -1 : c.i }));

  routes.style('pointer-events', 'stroke')
    .on('mouseenter', (e: MouseEvent, p) => {
      d3.select(e.currentTarget as SVGPathElement).attr('stroke-opacity', 1);
      showTip(`<div class="tip-title">${esc(shortCity(ds.cities[p.a]))} ⇄ ${esc(shortCity(ds.cities[p.b]))}</div><div>${fmtInt(p.f)} flights (both directions)</div>`, e.clientX, e.clientY);
    })
    .on('mouseleave', (e: MouseEvent, p) => { d3.select(e.currentTarget as SVGPathElement).attr('stroke-opacity', oScale(p.f)); hideTip(); });

  // legend
  const legend = document.createElement('div');
  legend.className = 'map-legend';
  const colorKey = m.better === 'neutral'
    ? ''
    : `<span class="muted">Dot color = ${esc(m.short.toLowerCase())} of departing flights:</span><span><i class="dot" style="background:${COLORS.better}"></i>Better</span><span><i class="dot" style="background:${COLORS.similar}"></i>About avg</span><span><i class="dot" style="background:${COLORS.worse}"></i>Worse</span>`;
  legend.innerHTML = `<span><i class="line"></i>Brighter line = more flights</span><span><i class="dot big"></i>Bigger dot = busier city</span>${colorKey}
    <span class="muted">Showing the ${fmtInt(shown.length)} busiest routes</span>`;
  host.appendChild(legend);

  if (sideW) {
    const side = document.createElement('div');
    side.className = 'route-list';
    side.style.width = sideW - 8 + 'px';
    const top = pairs.slice(0, Math.max(4, Math.min(8, Math.floor((height - 100) / 40))));
    const total = agg.total[0] || 1;
    side.innerHTML = `<h3>Busiest routes</h3><ol>${top.map((p) => `<li data-a="${p.a}" data-b="${p.b}">
        <span class="rl-name">${esc(shortCity(ds.cities[p.a]))} ⇄ ${esc(shortCity(ds.cities[p.b]))}</span>
        <span class="rl-val">${fmtInt(p.f)} flights · ${((p.f / total) * 100).toFixed(1)}%</span></li>`).join('')}</ol>
      <p class="rl-note">Both directions combined. % = share of flights in view.</p>`;
    host.appendChild(side);
    side.querySelectorAll<HTMLLIElement>('li').forEach((li) => {
      const a = +li.dataset.a!, b = +li.dataset.b!;
      li.addEventListener('mouseenter', () => routes.attr('stroke-opacity', (p) => (p.a === a && p.b === b ? 1 : 0.05))
        .attr('stroke', (p) => (p.a === a && p.b === b ? '#ffffff' : '#ffb347')));
      li.addEventListener('mouseleave', () => routes.attr('stroke-opacity', (p) => oScale(p.f)).attr('stroke', '#ffb347'));
    });
  }
}
