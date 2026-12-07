'use strict';
/**
 * cad-lab / katalog / vezbe-ravne.js
 * Ravne vezbe: jedan crtez sa stalnim merama (isti za sve indekse), bez tri projekcije.
 * Sluze za prvo upoznavanje komandi (V00, nedelja 0, na telefonu). Ne ulaze u kurikulum ni u
 * katalog projekcija (VEZBE), pa ih alati i testovi tri projekcije ne vide.
 *
 * Ocena je ista kao za projekcije (katalog/grader.js): ceo crtez je pogled `nacrt`, a tlocrt i bokocrt
 * su prazni. Crtez se poravnava po donjem levom uglu linija, pa nije vazno gde je nacrtan.
 */

const PUN_PI = Math.PI;
const duz = (x1, y1, x2, y2) => ({ x1, y1, x2, y2 });

const RAVNE = [
  {
    id: 'V00', nivo: 0, naziv: 'Pločica sa ručkom (probna, telefon)', ravna: true,
    cilj: 'Probna vežba: pločica 100 × 60, okvir na 10 mm, otvor Ø30, dva otvora R5 i ručka R20. Mere su iste za sve.',
    komande: ['LINE', 'UNDO', 'OFFSET', 'TRIM', 'CIRCLE', 'ARC', 'RECTANG', 'ERASE', 'ZOOM'],
    uputstvo: 'uputstva/Vezba_00_telefon.html',
    crtez: {
      vidljive: [
        duz(0, 0, 100, 0), duz(100, 0, 100, 60), duz(100, 60, 0, 60), duz(0, 60, 0, 0),
        duz(10, 10, 90, 10), duz(90, 10, 90, 50), duz(90, 50, 10, 50), duz(10, 50, 10, 10),
      ],
      lukovi: [
        { cx: 50, cy: 30, r: 15 }, { cx: 20, cy: 30, r: 5 }, { cx: 80, cy: 30, r: 5 },
        { cx: 50, cy: 60, r: 20, a: 0, b: PUN_PI },
      ],
      sirina: 100, visina: 80,
    },
  },
];

const prazan = () => ({ vidljive: [], nevidljive: [], ose: [], lukovi: { vidljive: [], nevidljive: [] }, sirina: 0, visina: 0 });

/** Ocekivani pogledi za grader (isti oblik kao triProjekcije().pogledi) i raspored (sve u 0,0). */
function ocekivanoRavne(v) {
  const c = v.crtez;
  const nacrt = { vidljive: c.vidljive.map((s) => ({ ...s })), nevidljive: [], ose: [],
    lukovi: { vidljive: c.lukovi.map((l) => ({ ...l })), nevidljive: [] }, sirina: c.sirina, visina: c.visina };
  const nula = { x: 0, y: 0 };
  return { pogledi: { nacrt, tlocrt: prazan(), bokocrt: prazan() }, raspored: { nacrt: nula, tlocrt: nula, bokocrt: nula } };
}

/** SVG zadatka: gotov crtez sa glavnim merama (panel Zadatak u studiju). */
function svgRavne(v) {
  const c = v.crtez, m = 14, s = 2.2;
  const W = (c.sirina + 2 * m) * s, H = (c.visina + 2 * m + 6) * s;
  const X = (x) => +((x + m) * s).toFixed(1), Y = (y) => +((c.visina + m - y) * s).toFixed(1);
  const lin = c.vidljive.map((d) => `<line x1="${X(d.x1)}" y1="${Y(d.y1)}" x2="${X(d.x2)}" y2="${Y(d.y2)}"/>`).join('');
  const luk = c.lukovi.map((l) => {
    if (typeof l.a !== 'number') return `<circle cx="${X(l.cx)}" cy="${Y(l.cy)}" r="${+(l.r * s).toFixed(1)}"/>`;
    const p = (u) => `${X(l.cx + l.r * Math.cos(u))} ${Y(l.cy + l.r * Math.sin(u))}`;
    const vel = ((l.b - l.a + 2 * Math.PI) % (2 * Math.PI)) > Math.PI ? 1 : 0;
    return `<path d="M ${p(l.a)} A ${+(l.r * s).toFixed(1)} ${+(l.r * s).toFixed(1)} 0 ${vel} 0 ${p(l.b)}"/>`;
  }).join('');
  const t = (x, y, txt, a = 'middle') => `<text x="${X(x)}" y="${Y(y)}" text-anchor="${a}">${txt}</text>`;
  const mere = t(50, -9, '100') + t(-4, 30, '60', 'end') + t(50, 27, 'Ø30') + t(20, 30 + 8, 'R5') + t(80, 30 + 8, 'R5')
    + t(50, 82, 'R20') + t(10, 4, '10', 'start') + t(91, 55, '80 × 40', 'end');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${+W.toFixed(1)} ${+H.toFixed(1)}" role="img" aria-label="${v.id} ${v.naziv}: gotov crtež sa merama">`
    + `<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">${lin}${luk}</g>`
    + `<g fill="currentColor" font-size="11" font-family="system-ui, sans-serif" opacity=".8">${mere}</g></svg>`;
}

const nadjiRavnu = (id) => RAVNE.find((v) => v.id === String(id || '').toUpperCase()) || null;

module.exports = { RAVNE, ocekivanoRavne, svgRavne, nadjiRavnu };
