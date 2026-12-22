const P = {
  map: 'M3 6.5 9 4l6 3 6-2.5v13L15 20l-6-3-6 2.5z M9 4v13 M15 7v13',
  list: 'M8 6h12 M8 12h12 M8 18h12 M4 6h.01 M4 12h.01 M4 18h.01',
  dice: 'M8 3h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5z M8.5 8.5h.01 M15.5 8.5h.01 M8.5 15.5h.01 M15.5 15.5h.01 M12 12h.01',
  plus: 'M12 5v14 M5 12h14',
  settings: 'M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 7m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M9 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  filter: 'M4 5h16l-6 8v6l-4-2v-4z',
  locate: 'M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M12 12m-7 0a7 7 0 1 0 14 0a7 7 0 1 0-14 0 M12 2v3 M12 19v3 M2 12h3 M19 12h3',
  back: 'M19 12H5 M11 6l-6 6 6 6',
  close: 'M6 6l12 12 M18 6 6 18',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v5 M14 11v5',
  car: 'M5 11l1.6-4.2A1.5 1.5 0 0 1 8 6h8a1.5 1.5 0 0 1 1.4.8L19 11 M4 11h16a1 1 0 0 1 1 1v5H3v-5a1 1 0 0 1 1-1z M6 17v2 M18 17v2 M7 14h.01 M17 14h.01',
  walk: 'M13 4m-1.6 0a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0 M12.5 8.5 10.5 14l3 2.5 1 4.5 M10.5 14 7.5 15.5 M12.5 8.5l-3 1.5 M12.5 8.5l3.5 2.5 2 .5',
  transit: 'M8 3h8a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z M5 11h14 M8 21l2-3 M16 21l-2-3 M9 14.5h.01 M15 14.5h.01',
  external: 'M14 4h6v6 M20 4 11 13 M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  refresh: 'M4 12a8 8 0 0 1 14-5.3L20 9 M20 4v5h-5 M20 12a8 8 0 0 1-14 5.3L4 15 M4 20v-5h5',
  clock: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0 M12 7v5l3 2',
  send: 'M21 3 3 10.5l7 3 3 7z M21 3 10 13.5',
  warning: 'M12 3.5 2.5 20h19z M12 10v4.5 M12 17.5h.01',
  chart: 'M5 20V11 M12 20V4 M19 20v-6',
  undo: 'M9 14 4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3',
  chevron: 'M6 9l6 6 6-6',
  heart: 'M12 20s-8-5-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15 12 20 12 20z',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  sun: 'M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4',
  'cloud-rain': 'M7 14.5a4 4 0 0 1-.4-7.98 5.5 5.5 0 0 1 10.6 1.5A3.5 3.5 0 0 1 17 14.5z M8 17.5l-1 2.5 M12 17.5l-1 2.5 M16 17.5l-1 2.5',
  snow: 'M12 3v18 M4.2 7.5l15.6 9 M4.2 16.5l15.6-9',
  leaf: 'M6 19c-1-9 4-14 14-15 0 10-5 15-14 15z M6 19 14 11',
  pencil: 'M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4',
  sparkle: 'M11 3l1.9 5.6L18.5 10.5l-5.6 1.9L11 18l-1.9-5.6L3.5 10.5l5.6-1.9z M19 16v4 M17 18h4',
  home: 'M4 11l8-7 8 7 M6 10v10h12V10 M10 20v-6h4v6',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z M5 17a3 3 0 0 1 3-3h11 M9 8h6',
  phone: 'M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M11 18h2',
} as const;

export type IconName = keyof typeof P;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg class="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={P[name]} />
    </svg>
  );
}
