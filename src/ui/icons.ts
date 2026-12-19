/** Small inline SVG icons (no icon font or CDN needed). */
const svg = (body: string, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  plane: svg('<path d="M10.5 21l1.5-1.2v-5.3l7.5 3.4v-2l-7.5-5.2V4.6a1.5 1.5 0 10-3 0v6.1L1.5 15.9v2L9 14.5v5.3L10.5 21z" fill="currentColor" stroke="none"/>'),
  pin: svg('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0119 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  flag: svg('<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>'),
  chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  clock: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>'),
  depart: svg('<path d="M3 20h18"/><path d="M4.5 14.5l2.7 1.6 13.4-7.7a1.8 1.8 0 00-1.8-3.1L14 7.9 7.8 5.6 6 6.6l4.4 3.6-3 1.7-2-.9-1.4.8z"/>'),
  arrive: svg('<path d="M3 20h18"/><path d="M5.6 10.4l2.6 3.6 14.3 3.8a1.8 1.8 0 00.9-3.4l-4.6-1.3-3.7-5.6-2-.5 1.6 5.4-3.3-.9-1-2-1.5-.4z"/>'),
  recover: svg('<path d="M20 11a8 8 0 00-14.7-4.3L3 9"/><path d="M3 4v5h5"/><path d="M4 13a8 8 0 0014.7 4.3L21 15"/><path d="M21 20v-5h-5"/>'),
  taxi: svg('<path d="M4 18h16"/><path d="M6 18v-5l2-5h8l2 5v5"/><circle cx="8.5" cy="14.5" r="1"/><circle cx="15.5" cy="14.5" r="1"/>'),
  calendar: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/>'),
  expand: svg('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>', 18),
  collapse: svg('<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>', 18),
  help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 015 .5c0 1.7-2.5 2-2.5 3.5M12 17h.01"/>', 18),
  reset: svg('<path d="M3 12a9 9 0 109-9 9.7 9.7 0 00-6.7 2.8L3 8"/><path d="M3 3v5h5"/>', 16),
  close: svg('<path d="M18 6L6 18M6 6l12 12"/>', 18),
};
