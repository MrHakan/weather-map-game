import type { Lang } from './store';

export interface Place {
  id: string;
  lon: number;
  lat: number;
  tr: string;
  en: string;
}

export const placeName = (p: Place, lang: Lang) => p[lang];

const P = (id: string, lon: number, lat: number, en: string, tr = en): Place => ({ id, lon, lat, en, tr });

/** Harbour entrances: the points lie just outside, on open water. */
export const PORTS = {
  brest: P('brest', -5.1, 48.25, 'Brest'),
  coruna: P('coruna', -8.55, 43.55, 'A Coruña'),
  bilbao: P('bilbao', -3.1, 43.5, 'Bilbao'),
  falmouth: P('falmouth', -4.95, 49.95, 'Falmouth'),
  cork: P('cork', -8.2, 51.65, 'Cork'),
  bergen: P('bergen', 4.6, 60.35, 'Bergen'),
  aberdeen: P('aberdeen', -1.9, 57.15, 'Aberdeen'),
  rotterdam: P('rotterdam', 3.75, 52.05, 'Rotterdam'),
  esbjerg: P('esbjerg', 7.95, 55.4, 'Esbjerg'),
  torshavn: P('torshavn', -6.6, 61.9, 'Tórshavn'),
  reykjavik: P('reykjavik', -22.95, 63.7, 'Reykjavík'),
  lisbon: P('lisbon', -9.6, 38.6, 'Lisbon', 'Lizbon'),
  azores: P('azores', -25.5, 37.6, 'Ponta Delgada'),
  barcelona: P('barcelona', 2.35, 41.3, 'Barcelona', 'Barselona'),
  genoa: P('genoa', 8.9, 44.25, 'Genoa', 'Cenova'),
  tunis: P('tunis', 10.6, 37.15, 'Tunis', 'Tunus'),
  valletta: P('valletta', 14.65, 35.95, 'Valletta'),
  alexandria: P('alexandria', 29.75, 31.35, 'Alexandria', 'İskenderiye'),
  antalya: P('antalya', 30.75, 36.65, 'Antalya'),
  haifa: P('haifa', 34.85, 32.9, 'Haifa', 'Hayfa'),
  samsun: P('samsun', 36.5, 41.5, 'Samsun'),
  varna: P('varna', 28.2, 43.15, 'Varna'),
  trabzon: P('trabzon', 39.7, 41.15, 'Trabzon'),
  odesa: P('odesa', 30.95, 46.2, 'Odesa'),
  bosphorus: P('bosphorus', 29.15, 41.35, 'the Bosphorus', 'İstanbul Boğazı'),
};
export type PortId = keyof typeof PORTS;

/** Passages with open water between them; `via` keeps the first plan off the land. */
export const PASSAGES: { from: PortId; to: PortId; via?: [number, number][] }[] = [
  { from: 'brest', to: 'coruna' },
  { from: 'cork', to: 'coruna' },
  { from: 'falmouth', to: 'bilbao', via: [[-6.3, 48.4]] },
  { from: 'aberdeen', to: 'bergen' },
  { from: 'aberdeen', to: 'esbjerg' },
  { from: 'rotterdam', to: 'bergen' },
  { from: 'torshavn', to: 'reykjavik', via: [[-18.5, 63.0]] },
  { from: 'lisbon', to: 'azores' },
  { from: 'barcelona', to: 'genoa', via: [[7.3, 42.7]] },
  { from: 'barcelona', to: 'tunis', via: [[7.6, 38.3]] },
  { from: 'valletta', to: 'alexandria' },
  { from: 'alexandria', to: 'antalya' },
  { from: 'samsun', to: 'varna', via: [[34.9, 42.45]] },
  { from: 'trabzon', to: 'varna', via: [[34.9, 42.6]] },
  { from: 'trabzon', to: 'odesa', via: [[34.6, 43.5], [32.3, 44.6]] },
  { from: 'bosphorus', to: 'odesa' },
];

export const AIRPORTS: Place[] = [
  P('LTFM', 28.74, 41.26, 'Istanbul', 'İstanbul'),
  P('LTAC', 32.99, 40.13, 'Ankara'),
  P('LTBJ', 27.16, 38.29, 'Izmir', 'İzmir'),
  P('LTAI', 30.8, 36.9, 'Antalya'),
  P('LTCE', 41.17, 39.96, 'Erzurum'),
  P('LTCG', 39.79, 40.99, 'Trabzon'),
  P('LTAJ', 37.48, 36.95, 'Gaziantep'),
  P('LGAV', 23.94, 37.94, 'Athens', 'Atina'),
  P('LBSF', 23.41, 42.7, 'Sofia', 'Sofya'),
  P('LROP', 26.08, 44.57, 'Bucharest', 'Bükreş'),
  P('LYBE', 20.31, 44.82, 'Belgrade', 'Belgrad'),
  P('LHBP', 19.26, 47.44, 'Budapest', 'Budapeşte'),
  P('LOWW', 16.57, 48.11, 'Vienna', 'Viyana'),
  P('EPWA', 20.97, 52.17, 'Warsaw', 'Varşova'),
  P('EDDB', 13.5, 52.36, 'Berlin'),
  P('EDDM', 11.79, 48.35, 'Munich', 'Münih'),
  P('EDDF', 8.57, 50.03, 'Frankfurt'),
  P('EHAM', 4.76, 52.31, 'Amsterdam'),
  P('LFPG', 2.55, 49.01, 'Paris'),
  P('LFBD', -0.72, 44.83, 'Bordeaux'),
  P('LEMD', -3.56, 40.47, 'Madrid'),
  P('LIRF', 12.25, 41.8, 'Rome', 'Roma'),
  P('EGLL', -0.45, 51.47, 'London', 'Londra'),
  P('EIDW', -6.27, 53.42, 'Dublin'),
  P('EGPH', -3.37, 55.95, 'Edinburgh'),
  P('EKCH', 12.65, 55.62, 'Copenhagen', 'Kopenhag'),
  P('ESSA', 17.92, 59.65, 'Stockholm', 'Stokholm'),
  P('ENGM', 11.1, 60.19, 'Oslo'),
];

export const TOWNS: Place[] = [
  P('istanbul', 28.98, 41.01, 'Istanbul', 'İstanbul'),
  P('ankara', 32.86, 39.93, 'Ankara'),
  P('izmir', 27.14, 38.42, 'Izmir', 'İzmir'),
  P('van', 43.38, 38.5, 'Van'),
  P('samsun', 36.33, 41.29, 'Samsun'),
  P('antalya', 30.7, 36.9, 'Antalya'),
  P('erzurum', 41.27, 39.9, 'Erzurum'),
  P('adana', 35.32, 37.0, 'Adana'),
  P('athens', 23.73, 37.98, 'Athens', 'Atina'),
  P('sofia', 23.32, 42.7, 'Sofia', 'Sofya'),
  P('bucharest', 26.1, 44.43, 'Bucharest', 'Bükreş'),
  P('kyiv', 30.52, 50.45, 'Kyiv', 'Kiev'),
  P('budapest', 19.04, 47.5, 'Budapest', 'Budapeşte'),
  P('vienna', 16.37, 48.21, 'Vienna', 'Viyana'),
  P('warsaw', 21.01, 52.23, 'Warsaw', 'Varşova'),
  P('berlin', 13.4, 52.52, 'Berlin'),
  P('munich', 11.58, 48.14, 'Munich', 'Münih'),
  P('milan', 9.19, 45.46, 'Milan', 'Milano'),
  P('rome', 12.5, 41.9, 'Rome', 'Roma'),
  P('paris', 2.35, 48.86, 'Paris'),
  P('bordeaux', -0.58, 44.84, 'Bordeaux'),
  P('madrid', -3.7, 40.42, 'Madrid'),
  P('lisbon', -9.14, 38.72, 'Lisbon', 'Lizbon'),
  P('london', -0.13, 51.51, 'London', 'Londra'),
  P('dublin', -6.26, 53.35, 'Dublin'),
  P('glasgow', -4.25, 55.86, 'Glasgow'),
  P('hamburg', 9.99, 53.55, 'Hamburg'),
  P('copenhagen', 12.57, 55.68, 'Copenhagen', 'Kopenhag'),
  P('oslo', 10.75, 59.91, 'Oslo'),
  P('stockholm', 18.07, 59.33, 'Stockholm', 'Stokholm'),
  P('riga', 24.1, 56.95, 'Riga'),
  P('helsinki', 24.94, 60.17, 'Helsinki'),
];
