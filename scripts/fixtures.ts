/** A small invented garden. It has no relation to a real plot. */
import JSZip from "jszip";
import type { OldGarden } from "./oldGarden.ts";

const room = (id: string, name: string | null, points: [number, number][]): string =>
  [
    `  <room id='${id}'${name ? ` name='${name}'` : ""} floorColor='00808080'>`,
    ...points.map(([x, y]) => `    <point x='${x}' y='${y}'/>`),
    "  </room>",
  ].join("\n");

const rectangle = (x1: number, y1: number, x2: number, y2: number): [number, number][] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

const piece = (id: string, name: string, x: number, y: number, width: number, depth: number): string =>
  `  <pieceOfFurniture id='${id}' name='${name}' x='${x}' y='${y}' width='${width}' depth='${depth}' height='50'/>`;

const wall = (id: string, x1: number, y1: number, x2: number, y2: number): string =>
  `  <wall id='${id}' xStart='${x1}' yStart='${y1}' xEnd='${x2}' yEnd='${y2}' height='250' thickness='30'/>`;

export const HOME_XML = [
  "<?xml version='1.0'?>",
  "<home version='7400' name='test.sh3d' wallHeight='250'>",
  "  <property name='other' value='1'/>",
  "  <compass x='0' y='0' diameter='100' northDirection='0.5235988' longitude='0.1' latitude='0.8' timeZone='Europe/Vienna'/>",
  piece("pieceOfFurniture-tree", "Marillenbaum", 100, 900, 300, 300),
  piece("pieceOfFurniture-play", "Sandkiste, später Trampolin", 600, 900, 300, 300),
  piece("pieceOfFurniture-road", "Straße", 500, 1600, 900, 300),
  wall("wall-north", 15, 15, 385, 15),
  wall("wall-inner", 200, 15, 200, 285),
  room("room-ground", null, rectangle(500, 0, 900, 400)),
  room("room-lawn", "Rasen", rectangle(0, 400, 800, 1200)),
  room("room-bed", "Beet", rectangle(0, 400, 100, 500)),
  room("room-ditch", "Sickermulde", rectangle(700, 500, 800, 700)),
  "</home>",
  "",
].join("\n");

export const GARDEN: OldGarden = {
  titel: "Testgarten",
  stand: "1.1.2000",
  norden: 30,
  breite: 45,
  laenge: 10,
  grundstueck: [[-100, -100], [1000, -100], [1000, 1400], [-100, 1400]],
  gelaende: { null: 100, amHaus: 99.9, rand: [[0, 0, 99]] },
  haus: {
    baukoerper: [{ id: "house", form: [[0, 0], [400, 0], [400, 300], [0, 300]], oben: 3.5, farbe: "#ffffff" }],
    vordaecher: [{ id: "porch", form: [[0, 300], [100, 300], [100, 400]], unten: 2.5, oben: 3 }],
    oeffnungen: [{}],
    innenwaende: [[0, 0, 1, 1]],
    photovoltaik: { form: [[0, 0], [100, 0], [100, 100]], module: 8 },
    kamin: [50, 60],
  },
  pflanzen: {
    _hinweis: "Text",
    Lavendel: {
      form: "aehre",
      hoehe: 50,
      breite: 50,
      laub: "#8a9a7e",
      bluete: "#7a62b8",
      blueht: [6, 8],
      wintergruen: true,
    },
    Testkraut: { form: "polster", hoehe: 5, breite: 20, laub: "#00ff00" },
  },
  flaechen: [
    {
      id: "vorplatz",
      name: "Vorplatz",
      art: { einzug: "schotter", ziel: "pflaster" },
      stufen: ["einzug", "ziel"],
      form: [[500, 0], [900, 0], [900, 400], [500, 400]],
      info: { einzug: "Schotter.", ziel: "Pflaster." },
    },
    { id: "sickermulde", name: "Sickermulde", art: "mulde", stufen: ["ziel"], breite: 90, tiefe: 0.2, linie: [[750, 500], [750, 700]] },
  ],
  beete: [
    { id: "beet", name: "Beet", stufen: ["ziel"], form: [[0, 400], [100, 400], [100, 500], [0, 500]], dichte: 1, pflanzen: { Lavendel: 2 }, unterpflanzung: { Testkraut: 1 }, info: "Ein Beet." },
  ],
  objekte: [
    { id: "marille", name: "Marille", typ: "baum", art: "Marille", x: 100, y: 900, stufen: ["einzug", "ziel"], groesse: { einzug: 0.5, ziel: 1 } },
    { id: "sandkiste", name: "Sandkiste", typ: "sandkiste", x: 600, y: 900, breite: 200, tiefe: 200, stufen: ["einzug"], info: "Sand." },
    { id: "trampolin", name: "Trampolin", typ: "trampolin", x: 600, y: 900, durchmesser: 300, stufen: ["ziel"], info: "Sprung." },
    { id: "lounge", name: "Lounge", typ: "lounge", x: 200, y: 600, winkel: 90, stufen: ["ziel"] },
    { id: "auto", name: "Auto", typ: "auto", x: 700, y: 200, winkel: -90, stufen: ["einzug", "ziel"] },
  ],
  zaeune: [{ id: "zaun", name: "Zaun", art: "maschendraht", hoehe: 1.25, stufen: ["einzug", "ziel"], linien: [[[0, 0], [100, 0]]], tore: [{ von: [10, 0], bis: [50, 0] }] }],
  leuchten: [{ typ: "poller", x: 1, y: 2, stufen: ["ziel"] }],
  blickpunkte: [{ name: "Oben", x: 1, y: 2, blick: [3, 4], hoehe: 19 }],
};

export function planZip(homeXml = HOME_XML): Buffer {
  const zip = new JSZip();
  zip.file("Home", "stale serialized home");
  zip.file("Home.xml", homeXml);
  zip.file("ContentDigests", "ContentDigests-Version: 1.0\n\nName: 0\nSHA-1-Digest: AAAA\n\n");
  zip.file("0", "content");
  return zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}
