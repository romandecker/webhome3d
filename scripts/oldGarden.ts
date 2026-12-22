/** The format of the old garten.json, as far as the conversion reads it. */

export type OldPoint = [number, number];
export type OldStaged<T> = T | { einzug?: T; ziel?: T };

export interface OldArea {
  id: string;
  name?: string;
  art?: OldStaged<string>;
  stufen?: string[];
  form?: OldPoint[];
  info?: OldStaged<string>;
  linie?: OldPoint[];
  breite?: number;
  tiefe?: number;
}

export interface OldBed {
  id: string;
  name?: string;
  stufen?: string[];
  form: OldPoint[];
  dichte?: number;
  pflanzen?: OldStaged<Record<string, number>>;
  unterpflanzung?: OldStaged<Record<string, number>>;
  info?: OldStaged<string>;
}

export interface OldObject {
  id: string;
  name?: string;
  typ: string;
  art?: string;
  x: number;
  y: number;
  winkel?: number;
  breite?: number;
  tiefe?: number;
  durchmesser?: number;
  hoehe?: number;
  groesse?: OldStaged<number>;
  stufen?: string[];
  info?: OldStaged<string>;
}

export interface OldPlant {
  form: string;
  hoehe: number;
  breite: number;
  laub: string;
  bluete?: string;
  blueht?: [number, number];
  wintergruen?: boolean;
  herbst?: string;
  austrieb?: string;
  frucht?: string;
  fruchtmonate?: [number, number];
}

export interface OldGarden {
  titel?: string;
  stand?: string;
  norden?: number;
  breite?: number;
  laenge?: number;
  grundstueck?: OldPoint[];
  gelaende?: { null?: number; amHaus?: number; rand?: [number, number, number][] };
  haus?: {
    baukoerper?: { id: string; form: OldPoint[]; oben: number; farbe: string }[];
    vordaecher?: { id: string; form: OldPoint[]; unten: number; oben: number }[];
    oeffnungen?: unknown[];
    innenwaende?: unknown[];
    photovoltaik?: { form: OldPoint[]; module: number };
    kamin?: OldPoint;
  };
  pflanzen?: Record<string, OldPlant | string>;
  flaechen?: OldArea[];
  beete?: OldBed[];
  objekte?: OldObject[];
  zaeune?: {
    id?: string;
    name?: string;
    art: string;
    hoehe: number;
    stufen?: string[];
    linien: OldPoint[][];
    tore?: { von: OldPoint; bis: OldPoint }[];
    info?: string;
  }[];
  leuchten?: { typ: string; x: number; y: number; stufen?: string[] }[];
  blickpunkte?: { name: string; x: number; y: number; blick: OldPoint; hoehe?: number }[];
}
