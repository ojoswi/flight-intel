import type { Aggregates } from '../data/aggregate';
import type { Dataset, Filters, MeasureDef, MeasureKey } from '../data/model';

export type AirlineView = 'all' | 'best5' | 'worst5';

export interface Ctx {
  ds: Dataset;
  agg: Aggregates;     // current filters
  base: Aggregates;    // scope only (no airline/city filters) – the "all flights" reference
  m: MeasureDef;
  filters: Filters;
  airlineView: AirlineView;
  setFilters: (p: Partial<Filters>) => void;
  setMeasure: (k: MeasureKey) => void;
  setAirlineView: (v: AirlineView) => void;
}

export const hasCityOrAirlineFilter = (f: Filters) => f.airline >= 0 || f.origin >= 0 || f.dest >= 0;

/** Ensure an SVG of the container's current size exists and return it with its dimensions. */
export function sizedSvg(host: HTMLElement): { svg: SVGSVGElement; width: number; height: number } {
  host.innerHTML = '';
  const width = Math.max(120, host.clientWidth);
  const height = Math.max(80, host.clientHeight);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  host.appendChild(svg);
  return { svg, width, height };
}
