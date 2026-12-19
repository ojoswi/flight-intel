import './styles.css';
import { aggregate, rankItems, sortBest, sumAcc } from './data/aggregate';
import { loadDemo } from './data/builder';
import { Dataset, Filters, MEASURES, MEASURE_ORDER, MeasureKey, NO_FILTERS, isMainland, shortAirline, shortCity } from './data/model';
import { ENCODINGS, LoadResult, getSetting, initTableau, loadFromWorksheet, onSummaryDataChanged, saveSettings } from './data/tableau';
import { renderBars } from './ui/bars';
import { AirlineView, Ctx } from './ui/ctx';
import { esc, fmtFlights, fmtMeasure, fmtWeek } from './ui/format';
import { ICONS } from './ui/icons';
import { renderKpis } from './ui/kpis';
import { renderMap } from './ui/map';
import { hideTip, infoIcon, wireInfoIcons } from './ui/tooltip';
import { renderTrend } from './ui/trend';

const app = document.getElementById('app')!;

const state = {
  mode: 'demo' as 'demo' | 'tableau',
  ds: null as Dataset | null,
  filters: { ...NO_FILTERS } as Filters,
  measure: 'rec' as MeasureKey,
  airlineView: 'all' as AirlineView,
  warnings: [] as string[],
  mapExpanded: false,
};

// ------------------------------------------------------------------ boot
async function boot() {
  app.innerHTML = `<div class="loading"><span class="spinner"></span>Loading Flight Intel…</div>`;
  const forceDemo = new URLSearchParams(location.search).has('demo');
  const inTableau = !forceDemo && (await initTableau());
  if (inTableau) {
    state.mode = 'tableau';
    state.measure = (getSetting('measure') as MeasureKey) || state.measure;
    state.airlineView = (getSetting('airlineView') as AirlineView) || state.airlineView;
    await loadTableau();
    onSummaryDataChanged(() => { void loadTableau(); });
  } else {
    state.mode = 'demo';
    try {
      state.ds = await loadDemo(new URL('demo/demo-data.json', document.baseURI).href);
      renderShell();
    } catch (e) {
      app.innerHTML = `<div class="setup card"><h2>Flight Intel</h2><p>Could not load preview data: ${esc(String(e))}</p></div>`;
    }
  }
}

async function loadTableau() {
  let res: LoadResult;
  try {
    res = await loadFromWorksheet();
  } catch (e) {
    app.innerHTML = `<div class="setup card"><h2>Something went wrong reading the worksheet</h2><p>${esc(String(e))}</p></div>`;
    return;
  }
  state.warnings = res.warnings;
  if (!res.ready || !res.dataset) return renderSetup(res);
  const prev = state.ds;
  state.ds = res.dataset;
  // keep filters only if their names still exist in the refreshed data
  if (prev) state.filters = remapFilters(prev, res.dataset, state.filters);
  if (!res.dataset.hasTaxi && state.measure === 'taxi') state.measure = 'rec';
  renderShell();
}

function remapFilters(prev: Dataset, next: Dataset, f: Filters): Filters {
  const map = (id: number, a: string[], b: string[]) => (id < 0 ? -1 : b.indexOf(a[id]));
  return { ...f, airline: map(f.airline, prev.airlines, next.airlines), origin: map(f.origin, prev.cities, next.cities), dest: map(f.dest, prev.cities, next.cities) };
}

// ------------------------------------------------------------------ setup screen (Tableau, fields missing)
function renderSetup(res: LoadResult) {
  const rows = res.status.map((s) => {
    const ok = !!s.field && !s.warning;
    const icon = ok ? '✓' : s.field ? '!' : s.required ? '○' : '–';
    const cls = ok ? 'ok' : s.field ? 'warn' : s.required ? 'todo' : 'opt';
    return `<li class="${cls}"><span class="st">${icon}</span><div><b>${esc(s.label)}</b> <span class="tile">${esc(s.tile)} tile</span>
      ${s.field ? `<span class="field">${esc(s.field.name)}</span>` : ''}
      <div class="hint">${esc(s.warning ?? s.hint)}</div></div></li>`;
  }).join('');
  app.innerHTML = `<div class="setup card">
    <div class="setup-head">${ICONS.plane}<div><h2>Set up Flight Intel</h2>
    <p>Drag fields from the Data pane onto the matching tiles on the <b>Marks card</b>. Flight Intel draws itself as soon as the required ones are filled.</p></div></div>
    <ul class="checklist">${rows}</ul>
    <p class="muted small">Why SUM and Count? Flight Intel recalculates averages for every filter you pick, so it needs totals and flight counts rather than pre-averaged values.</p>
  </div>`;
}

// ------------------------------------------------------------------ main layout
function renderShell() {
  const ds = state.ds!;
  const measureOpts = MEASURE_ORDER.filter((k) => k !== 'taxi' || ds.hasTaxi)
    .map((k) => `<option value="${k}">${esc(MEASURES[k].label)}</option>`).join('');
  app.innerHTML = `
  <header class="hero">
    <div class="hero-brand">
      <span class="logo">${ICONS.plane}</span>
      <div><h1>Flight Intel</h1><p class="tagline">Explore · Analyze · Fly Better</p></div>
    </div>
    <svg class="hero-art" viewBox="0 0 420 90" aria-hidden="true">
      <path d="M0 70 C120 66 220 50 330 22" stroke="url(#trail)" stroke-width="3" fill="none" stroke-linecap="round"/>
      <defs><linearGradient id="trail" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".9"/></linearGradient></defs>
      <g transform="translate(330 22) rotate(-18) scale(1.5)" fill="#fff"><path d="M-2 0 l-14 -2 v-3 l14 -1 6 -10 h3 l-3 10 8 1 3 -3 h2 l-1 5 1 5 h-2 l-3 -3 -8 1 3 10 h-3z"/></g>
    </svg>
    <div class="hero-side">
      <p class="mission">Turning Flight Data into<br/>Actionable Insights</p>
      <button class="icon-btn" id="help-btn" aria-label="How to read Flight Intel" title="How to read Flight Intel">${ICONS.help}<span>How to read</span></button>
    </div>
  </header>

  <section class="controls" aria-label="Filters">
    ${control('airline', ICONS.plane, 'Airline', 'Pick one airline to focus every chart on it.', `<option value="-1">All airlines</option>`)}
    ${control('origin', ICONS.pin, 'Origin City', 'Pick the city flights depart from. Tip: you can also click a city on the map.', `<option value="-1">All origins</option>`)}
    ${control('dest', ICONS.flag, 'Destination City', 'Pick the city flights arrive in.', `<option value="-1">All destinations</option>`)}
    ${control('measure', ICONS.chart, 'Measure', 'Choose what the charts compare. You can also click a KPI card below.', measureOpts, true)}
    <div class="control-extras">
      <label class="scope" title="Only count flights where both cities are in the lower 48 states">
        <input type="checkbox" id="scope" ${state.filters.mainlandOnly ? 'checked' : ''}/> Mainland US only
        ${infoIcon('When on, flights to or from Alaska, Hawaii and US territories are left out, matching the map.')}
      </label>
      <button class="link-btn" id="reset">${ICONS.reset} Reset filters</button>
    </div>
  </section>

  <section class="kpis" id="kpis" aria-label="Key numbers"></section>
  <p class="insight" id="insight" aria-live="polite"></p>

  <main class="board">
    <article class="card map-card" id="map-card">
      <div class="card-head"><h2>${ICONS.pin} US Flight Network ${infoIcon('Each line is a route between two cities. Brighter, thicker lines carry more flights. Dots are cities: size shows how busy they are, and color shows how their departing flights score on the selected measure compared with the average. Click a dot to filter by that origin.')}</h2>
        <button class="icon-btn ghost" id="expand" aria-label="Expand map">${ICONS.expand}</button></div>
      <div class="chart" id="map"></div>
    </article>
    <article class="card airline-card">
      <div class="card-head"><h2>${ICONS.chart} Performance by Airline ${infoIcon('Airlines ranked from best to worst on the selected measure. Bars are teal when better than the average of the airlines shown, orange when worse, grey when about average. The dashed line marks that average. Click a bar to filter.')}</h2>
        <div class="seg" role="group" aria-label="Airlines shown">
          ${(['all', 'best5', 'worst5'] as AirlineView[]).map((v) => `<button data-view="${v}" aria-pressed="${state.airlineView === v}">${v === 'all' ? 'All' : v === 'best5' ? 'Best 5' : 'Worst 5'}</button>`).join('')}
        </div></div>
      <p class="card-sub" id="airline-sub"></p>
      <div class="chart" id="airlines"></div>
    </article>
    <article class="card trend-card">
      <div class="card-head"><h2>${ICONS.calendar} Weekly Trend ${infoIcon('How the measure moved week by week. For delays, the purple line is departure delay and the blue line is arrival delay. The shaded gap between them is the time flights made up in the air. Hollow dots mark partial weeks at the edges of the data.')}</h2>
        <div class="legend" id="trend-legend"></div></div>
      <div class="chart" id="trend"></div>
    </article>
    <article class="card origin-card">
      <div class="card-head"><h2>${ICONS.pin} Busiest Origin Cities ${infoIcon('The cities with the most departures (in the current filters), showing the selected measure for flights leaving each city. Click a bar to filter by that origin.')}</h2></div>
      <p class="card-sub" id="origin-sub"></p>
      <div class="chart" id="origins"></div>
    </article>
    <article class="card dest-card">
      <div class="card-head"><h2>${ICONS.globe} Busiest Destination Cities ${infoIcon('The cities with the most arrivals (in the current filters), showing the selected measure for flights arriving in each city. Click a bar to filter by that destination.')}</h2></div>
      <p class="card-sub" id="dest-sub"></p>
      <div class="chart" id="dests"></div>
    </article>
  </main>
  <footer class="foot" id="foot"></footer>
  <div class="help-panel" id="help" hidden></div>`;

  fillOptions();
  bindControls();
  update();
}

function control(id: string, icon: string, label: string, help: string, opts: string, highlight = false) {
  return `<div class="control${highlight ? ' highlight' : ''}">
    <span class="control-icon">${icon}</span>
    <label for="sel-${id}"><span class="control-label">${label} ${infoIcon(help)}</span>
    <select id="sel-${id}">${opts}</select></label></div>`;
}

function fillOptions() {
  const ds = state.ds!;
  const scope = state.filters.mainlandOnly;
  const a = document.getElementById('sel-airline') as HTMLSelectElement;
  const air = ds.airlines.map((n, i) => ({ n: shortAirline(n), i })).sort((x, y) => x.n.localeCompare(y.n));
  a.innerHTML = `<option value="-1">All airlines</option>` + air.map((x) => `<option value="${x.i}">${esc(x.n)}</option>`).join('');
  const cities = ds.cities.map((n, i) => ({ n, i })).filter((c) => !scope || isMainland(c.n)).sort((x, y) => x.n.localeCompare(y.n));
  const cityOpts = cities.map((c) => `<option value="${c.i}">${esc(c.n)}</option>`).join('');
  (document.getElementById('sel-origin') as HTMLSelectElement).innerHTML = `<option value="-1">All origins</option>${cityOpts}`;
  (document.getElementById('sel-dest') as HTMLSelectElement).innerHTML = `<option value="-1">All destinations</option>${cityOpts}`;
}

function bindControls() {
  const sel = (id: string) => document.getElementById(id) as HTMLSelectElement;
  sel('sel-airline').addEventListener('change', (e) => setFilters({ airline: +(e.target as HTMLSelectElement).value }));
  sel('sel-origin').addEventListener('change', (e) => setFilters({ origin: +(e.target as HTMLSelectElement).value }));
  sel('sel-dest').addEventListener('change', (e) => setFilters({ dest: +(e.target as HTMLSelectElement).value }));
  sel('sel-measure').addEventListener('change', (e) => setMeasure((e.target as HTMLSelectElement).value as MeasureKey));
  (document.getElementById('scope') as HTMLInputElement).addEventListener('change', (e) => {
    const on = (e.target as HTMLInputElement).checked;
    const ds = state.ds!;
    const keep = (id: number) => (id >= 0 && on && !isMainland(ds.cities[id]) ? -1 : id);
    state.filters = { ...state.filters, mainlandOnly: on, origin: keep(state.filters.origin), dest: keep(state.filters.dest) };
    fillOptions();
    update();
  });
  document.getElementById('reset')!.addEventListener('click', () => setFilters({ airline: -1, origin: -1, dest: -1 }));
  document.querySelectorAll<HTMLButtonElement>('.seg button').forEach((b) => b.addEventListener('click', () => setAirlineView(b.dataset.view as AirlineView)));
  document.getElementById('expand')!.addEventListener('click', toggleMap);
  document.getElementById('help-btn')!.addEventListener('click', toggleHelp);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!document.getElementById('help')?.hidden) toggleHelp();
    else if (state.mapExpanded) toggleMap();
  });
  wireInfoIcons(app);
}

function setFilters(p: Partial<Filters>) {
  state.filters = { ...state.filters, ...p };
  update();
}
function setMeasure(k: MeasureKey) {
  state.measure = k;
  if (state.mode === 'tableau') void saveSettings({ measure: k });
  update();
}
function setAirlineView(v: AirlineView) {
  state.airlineView = v;
  document.querySelectorAll<HTMLButtonElement>('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
  if (state.mode === 'tableau') void saveSettings({ airlineView: v });
  update();
}

function toggleMap() {
  state.mapExpanded = !state.mapExpanded;
  const card = document.getElementById('map-card')!;
  card.classList.toggle('expanded', state.mapExpanded);
  const btn = document.getElementById('expand')!;
  btn.innerHTML = state.mapExpanded ? ICONS.collapse : ICONS.expand;
  btn.setAttribute('aria-label', state.mapExpanded ? 'Close full-size map' : 'Expand map');
  update();
}

function toggleHelp() {
  const h = document.getElementById('help')!;
  if (h.hidden) {
    h.innerHTML = helpHtml();
    h.hidden = false;
    h.querySelector<HTMLButtonElement>('.close')?.addEventListener('click', toggleHelp);
    h.querySelector<HTMLButtonElement>('.close')?.focus();
  } else {
    h.hidden = true;
    document.getElementById('help-btn')?.focus();
  }
}

function helpHtml() {
  const defs = MEASURE_ORDER.filter((k) => k !== 'taxi' || state.ds!.hasTaxi)
    .map((k) => `<dt>${esc(MEASURES[k].label)}</dt><dd>${esc(MEASURES[k].help)}</dd>`).join('');
  return `<div class="help-inner" role="dialog" aria-modal="true" aria-labelledby="help-title">
    <button class="icon-btn ghost close" aria-label="Close help">${ICONS.close}</button>
    <h2 id="help-title">How to read Flight Intel</h2>
    <ol class="steps">
      <li><b>Pick a measure</b> with the Measure menu or by clicking a KPI card. Every chart switches to it.</li>
      <li><b>Read the colors.</b> <span class="chip better">Teal</span> is better than average, <span class="chip worse">orange</span> is worse, and <span class="chip similar">grey</span> is about average (within 5%). The dashed line in each bar chart is that average.</li>
      <li><b>Filter by clicking.</b> Click a map dot, an airline bar or a city bar. Click it again, or use <i>Reset filters</i>, to undo.</li>
      <li><b>Hover anything</b> for exact numbers, how many flights they are based on, and a plain-language comparison.</li>
    </ol>
    <h3>Measures</h3><dl>${defs}</dl>
    <h3>Good to know</h3>
    <ul>
      <li>Averages are recalculated from totals for every filter, so they always match the flights you are looking at.</li>
      <li>Weeks at the start or end of the data can be partial (fewer days). They are drawn hollow and dashed so a short week is not mistaken for a real drop.</li>
      <li>Delays include early flights as negative minutes, which is why an average can look smaller than you might expect.</li>
    </ul></div>`;
}

// ------------------------------------------------------------------ render everything for current state
let raf = 0;
function update() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(renderAll);
}

function renderAll() {
  const ds = state.ds;
  if (!ds || !document.getElementById('kpis')) return;
  hideTip();
  const f = state.filters;
  const m = MEASURES[state.measure];
  const agg = aggregate(ds, f);
  const base = aggregate(ds, { ...NO_FILTERS, mainlandOnly: f.mainlandOnly });
  const ctx: Ctx = { ds, agg, base, m, filters: f, airlineView: state.airlineView, setFilters, setMeasure, setAirlineView };

  // sync controls
  (document.getElementById('sel-airline') as HTMLSelectElement).value = String(f.airline);
  (document.getElementById('sel-origin') as HTMLSelectElement).value = String(f.origin);
  (document.getElementById('sel-dest') as HTMLSelectElement).value = String(f.dest);
  (document.getElementById('sel-measure') as HTMLSelectElement).value = m.key;
  document.querySelectorAll('.control').forEach((c, i) => c.classList.toggle('active', [f.airline, f.origin, f.dest][i] >= 0));

  renderKpis(document.getElementById('kpis')!, ctx);
  renderMap(document.getElementById('map')!, ctx);
  if (state.mapExpanded) return;

  // airlines
  const nA = ds.airlines.length;
  let air = sortBest(rankItems(agg.airlines, ds.airlines, m, 50), m);
  const airRef = m.value(sumAcc(agg.airlines, nA));
  if (state.airlineView === 'best5') air = air.slice(0, 5);
  if (state.airlineView === 'worst5') air = air.slice(-5);
  const airHost = document.getElementById('airlines')!;
  document.getElementById('airline-sub')!.textContent =
    `${m.label}, ${m.better === 'neutral' ? 'most to fewest' : 'best to worst'}${scopeNote(f, 'airline')}`;
  renderBars(airHost, {
    items: air, m, ref: airRef, refLabel: 'the airline average', selectedId: f.airline,
    label: (r) => shortAirline(r.name), orientation: 'h',
    onClick: (r) => setFilters({ airline: f.airline === r.id ? -1 : r.id }),
    clickHint: (r) => (f.airline === r.id ? 'Click to show all airlines' : 'Click to focus on this airline'),
    ariaLabel: `Bar chart of ${m.label} by airline`,
  });

  // cities: busiest by volume, showing the selected measure
  const nc = ds.cities.length;
  const cityN = (host: HTMLElement, per: number) => Math.max(3, Math.min(8, Math.floor(host.clientWidth / per)));
  const oHost = document.getElementById('origins')!;
  const busiest = (acc: Float64Array, n: number) =>
    rankItems(acc, ds.cities, MEASURES.flights).sort((x, y) => y.value - x.value).slice(0, n).map((r) => r.id);
  const asMeasure = (acc: Float64Array, ids: number[]) =>
    rankItems(acc, ds.cities, m).filter((r) => ids.includes(r.id)).sort((x, y) => ids.indexOf(x.id) - ids.indexOf(y.id));
  const oIds = busiest(agg.origins, cityN(oHost, 62));
  const oRef = m.value(sumAcc(agg.origins, nc));
  document.getElementById('origin-sub')!.textContent = `${m.label}, departing flights${scopeNote(f, 'origin')}` +
    (m.better !== 'neutral' ? ` · dashed = avg ${fmtMeasure(oRef, m)}` : '');
  renderBars(oHost, {
    items: asMeasure(agg.origins, oIds), m, ref: oRef, refLabel: 'the average', selectedId: f.origin,
    label: (r) => shortCity(r.name), orientation: 'v',
    onClick: (r) => setFilters({ origin: f.origin === r.id ? -1 : r.id }),
    clickHint: (r) => (f.origin === r.id ? 'Click to show all origins' : 'Click to filter to flights leaving this city'),
    ariaLabel: `Bar chart of ${m.label} for the busiest origin cities`,
  });
  const dHost = document.getElementById('dests')!;
  const dIds = busiest(agg.dests, Math.max(4, Math.min(7, Math.floor(dHost.clientHeight / 30))));
  document.getElementById('dest-sub')!.textContent = `${m.label}, arriving flights${scopeNote(f, 'dest')}`;
  renderBars(dHost, {
    items: asMeasure(agg.dests, dIds), m, ref: m.value(sumAcc(agg.dests, nc)), refLabel: 'the average', selectedId: f.dest,
    label: (r) => shortCity(r.name), orientation: 'h',
    onClick: (r) => setFilters({ dest: f.dest === r.id ? -1 : r.id }),
    clickHint: (r) => (f.dest === r.id ? 'Click to show all destinations' : 'Click to filter to flights arriving here'),
    ariaLabel: `Bar chart of ${m.label} for the busiest destination cities`,
  });

  renderTrend(document.getElementById('trend')!, document.getElementById('trend-legend')!, ctx);
  renderInsight(ctx, air.length ? sortBest(rankItems(agg.airlines, ds.airlines, m, 50), m) : []);
  renderFooter(ds, agg.total[0]);
  wireInfoIcons(app);
}

function scopeNote(f: Filters, self: 'airline' | 'origin' | 'dest'): string {
  const ds = state.ds!;
  const parts: string[] = [];
  if (self !== 'airline' && f.airline >= 0) parts.push(shortAirline(ds.airlines[f.airline]));
  if (self !== 'origin' && f.origin >= 0) parts.push('from ' + shortCity(ds.cities[f.origin]));
  if (self !== 'dest' && f.dest >= 0) parts.push('to ' + shortCity(ds.cities[f.dest]));
  return parts.length ? ` · ${parts.join(', ')}` : '';
}

/** One plain-language sentence that states the headline, so nobody has to decode the charts first. */
function renderInsight(ctx: Ctx, rankedAirlines: ReturnType<typeof sortBest>) {
  const el = document.getElementById('insight')!;
  const { m, agg } = ctx;
  const flights = agg.total[0];
  if (!flights) { el.innerHTML = 'No flights match these filters. Try <b>Reset filters</b>.'; return; }
  const v = m.value(agg.total);
  const lead = m.key === 'rec'
    ? `Flights made up <b>${fmtMeasure(v, m)}</b> in the air on average`
    : m.key === 'flights' ? `There are <b>${fmtFlights(flights)}</b> flights in view`
    : `<b>${esc(m.label)}</b> is <b>${fmtMeasure(v, m)}</b>`;
  const across = m.key === 'flights' ? '' : ` across ${fmtFlights(flights)} flights`;
  let tail = '';
  if (rankedAirlines.length > 1 && ctx.filters.airline < 0) {
    const best = rankedAirlines[0], worst = rankedAirlines[rankedAirlines.length - 1];
    tail = m.better === 'neutral'
      ? `. ${esc(shortAirline(best.name))} flies the most (${fmtFlights(best.value)}).`
      : `. Best airline: <b class="t-better">${esc(shortAirline(best.name))}</b> (${fmtMeasure(best.value, m)}); furthest behind: <b class="t-worse">${esc(shortAirline(worst.name))}</b> (${fmtMeasure(worst.value, m)}).`;
  } else tail = '.';
  el.innerHTML = `<span class="insight-tag">Key insight</span> ${lead}${across}${tail}`;
}

function renderFooter(ds: Dataset, flights: number) {
  const first = ds.weeks[0], last = ds.weeks[ds.weeks.length - 1];
  const range = first ? `weeks of ${fmtWeek(first)} – ${fmtWeek(last)}, ${new Date(last).getUTCFullYear()}` : '';
  const mode = state.mode === 'demo'
    ? `<span class="badge">Preview</span> Showing bundled sample data. Inside Tableau, Flight Intel reads the fields on its Marks card.`
    : `<span class="badge live">Live</span> Reading ${esc(ds.sourceLabel)}.`;
  const warn = state.warnings.length ? `<div class="warn-line">${state.warnings.map(esc).join(' ')}</div>` : '';
  document.getElementById('foot')!.innerHTML =
    `<div>${mode} ${fmtFlights(flights)} flights · ${range}${state.filters.mainlandOnly ? ' · Mainland US' : ''}.</div>
     <div class="muted">Data: US-Flight-Data-Ojo · Built to make data literacy accessible to all.</div>${warn}`;
}

// re-render on resize (the worksheet zone can be resized at any time)
let resizeT = 0;
new ResizeObserver(() => { clearTimeout(resizeT); resizeT = window.setTimeout(update, 120); }).observe(app);

void boot();
// expose for debugging in the browser console
(window as unknown as { flightIntel: unknown }).flightIntel = { state, ENCODINGS };
