/** Line icons drawn with the same round pen as the isobars. */
const P: Record<string, string> = {
  tilt: 'M3 15l7-9 11 3-7 9zM6.5 10.5c3 2.5 6-1 11 3',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  back: 'M14.5 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6L6 18',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  key: 'M4 6h5M4 12h5M4 18h5M13 6h7M13 12h7M13 18h7',
  check: 'M5 12.5l4.5 4.5L19 7',
  cross: 'M7 7l10 10M17 7L7 17',
  play: 'M8 5.5v13l11-6.5z',
  pause: 'M8 6v12M16 6v12',
  undo: 'M9 7L4.5 11.5 9 16M5 11.5h9a5 5 0 010 10h-2',
  trash: 'M5 7h14M10 4h4M7 7l1 13h8l1-13',
  pencil: 'M4 20l1.2-4.6L16 4.6a2 2 0 012.8 0l.6.6a2 2 0 010 2.8L8.6 18.8zM14 6.6l3.4 3.4',
  share: 'M12 15V4M8 7.5L12 4l4 3.5M6 12v7h12v-7',
  star: 'M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z',
  next: 'M9.5 5l7 7-7 7',
  ship: 'M4 14h16l-2.5 5h-11zM7 14V9h7l2 5M10 9V5',
  plane: 'M21 12c0-1-1.2-1.5-2.4-1.5H14L9 4H7l2.5 6.5H5.5L4 8.5H2.7L4 12l-1.3 3.5H4l1.5-2h4L7 20h2l5-6.5h4.6C19.800 13.500 21 13 21 12z',
  town: 'M4 20V10l6-4v14M10 20V9h9v11zM13 12.500h3M13 16h3',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400',
  cloud: 'M7 18.500a4 4 0 01-.4-8A5.500 5.500 0 0117.200 9.600 4.500 4.500 0 0117 18.500z',
  rain: 'M7 13.500a3.600 3.600 0 01-.3-7.200A5 5 0 0116.300 5.500 4 4 0 0116.500 13.500zM8 17l-1 3.500M12.500 17l-1 3.500M17 17l-1 3.500',
  storm: 'M7 13.500a3.600 3.600 0 01-.3-7.200A5 5 0 0116.300 5.500 4 4 0 0116.500 13.500M13 10.500l-3.500 5.500h4L10.500 21.500',
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 20, fill }: { name: string; size?: number; fill?: boolean }) {
  return (
    <svg className={`icon${fill ? ' is-fill' : ''}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={P[name]} />
    </svg>
  );
}
