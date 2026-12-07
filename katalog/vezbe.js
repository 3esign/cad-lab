'use strict';
/**
 * cad-lab / katalog / vezbe.js
 * Katalog vezbi "tri projekcije -> precrtaj" (originalne vezbe cad-lab, mere u mm).
 * Telo: slojevi[k][j] je red celija na visini k (odozdo), dubini j (j=0 = PREDNJI red),
 * znak po x (levo -> desno); '#' puno, '.' prazno.
 * parametri: ime -> [min, max, korak]; mera za studenta se bira iz indeksa (projekcije.parametriZa).
 */

const VEZBE = [
  {
    id: 'V01', nivo: 1, naziv: 'Kvadar',
    cilj: 'LINE sa relativnim koordinatama (@a,0), zatvoren pravougaonik, tri pogleda u metodi E.',
    komande: ['LINE', 'RECTANG', 'OSNAP', 'ORTHO'],
    parametri: { a: [40, 90, 5], b: [20, 50, 5], c: [15, 40, 5] },
    telo: { dx: ['a'], dy: ['b'], dz: ['c'], slojevi: [['#']] },
  },
  {
    id: 'V02', nivo: 1, naziv: 'L-profil',
    cilj: 'Stepen vidljiv spreda; poravnanje pogleda po ordinalama (ORTHO + OSNAP Endpoint).',
    komande: ['LINE', 'OFFSET', 'TRIM', 'LAYER'],
    parametri: { a: [20, 45, 5], b: [20, 45, 5], c: [20, 50, 5], d: [10, 25, 5], e: [10, 30, 5] },
    telo: { dx: ['a', 'b'], dy: ['c'], dz: ['d', 'e'], slojevi: [['##'], ['#.']] },
  },
  {
    id: 'V03', nivo: 1, naziv: 'Stepenik pozadi',
    cilj: 'Prva nevidljiva ivica: sloj NEVIDLJIVE sa tipom linije HIDDEN u prednjem izgledu.',
    komande: ['LAYER', 'LINETYPE', 'LINE'],
    parametri: { a: [40, 80, 5], b: [15, 30, 5], c: [15, 30, 5], d: [10, 25, 5], e: [10, 25, 5] },
    telo: { dx: ['a'], dy: ['b', 'c'], dz: ['d', 'e'], slojevi: [['#', '#'], ['#', '.']] },
  },
  {
    id: 'V04', nivo: 2, naziv: 'Obrnuti T-blok',
    cilj: 'Simetrija: MIRROR polovine pogleda oko ose.',
    komande: ['LINE', 'MIRROR', 'OFFSET'],
    parametri: { s: [15, 30, 5], m: [15, 35, 5], d: [20, 45, 5], h1: [10, 20, 5], h2: [15, 35, 5] },
    telo: { dx: ['s', 'm', 's'], dy: ['d'], dz: ['h1', 'h2'], slojevi: [['###'], ['.#.']] },
  },
  {
    id: 'V05', nivo: 2, naziv: 'U-kanal',
    cilj: 'Zleb kroz celu dubinu: OFFSET od ivice, TRIM viska.',
    komande: ['OFFSET', 'TRIM', 'MIRROR', 'LAYER'],
    parametri: { z: [10, 20, 5], o: [15, 35, 5], d: [25, 60, 5], h1: [10, 20, 5], h2: [10, 25, 5] },
    telo: { dx: ['z', 'o', 'z'], dy: ['d'], dz: ['h1', 'h2'], slojevi: [['###'], ['#.#']] },
  },
  {
    id: 'V06', nivo: 2, naziv: 'Stepenice (tri gazista)',
    cilj: 'Ponavljanje mera: COPY/ARRAY gazista i ucitavanje lanca kota.',
    komande: ['LINE', 'COPY', 'ARRAY'],
    parametri: { g: [15, 30, 5], d: [25, 50, 5], h: [10, 20, 5] },
    telo: { dx: ['g', 'g', 'g'], dy: ['d'], dz: ['h', 'h', 'h'], slojevi: [['###'], ['.##'], ['..#']] },
  },
  {
    id: 'V07', nivo: 3, naziv: 'Ugaoni izrez',
    cilj: 'Izrez prednjeg desnog gornjeg ugla: ista ivica u tri pogleda (provera ordinala).',
    komande: ['LINE', 'OFFSET', 'TRIM', 'XLINE', 'LAYER'],
    parametri: { a: [25, 50, 5], b: [15, 30, 5], c: [15, 30, 5], d: [20, 40, 5], e: [15, 25, 5], f: [10, 25, 5] },
    telo: { dx: ['a', 'b'], dy: ['c', 'd'], dz: ['e', 'f'], slojevi: [['##', '##'], ['#.', '##']] },
  },
  {
    id: 'V08', nivo: 3, naziv: 'Ploca sa prolaznim otvorom',
    cilj: 'Otvor odozgo do dna: vidljiv u osnovi, nevidljiv u prednjem i bocnom izgledu.',
    komande: ['RECTANG', 'OFFSET', 'LAYER', 'LINETYPE'],
    parametri: { a: [10, 25, 5], b: [15, 35, 5], c: [10, 20, 5], d: [15, 30, 5], h: [10, 30, 5] },
    telo: { dx: ['a', 'b', 'a'], dy: ['c', 'd', 'c'], dz: ['h'], slojevi: [['###', '#.#', '###']] },
  },
  {
    id: 'V09', nivo: 3, naziv: 'Slepi dzep',
    cilj: 'Dzep ne ide do dna: razlika dubine u nevidljivim linijama.',
    komande: ['RECTANG', 'OFFSET', 'TRIM', 'LAYER', 'LINETYPE'],
    parametri: { a: [10, 20, 5], b: [20, 40, 5], c: [10, 20, 5], d: [15, 30, 5], h1: [10, 20, 5], h2: [10, 20, 5] },
    telo: { dx: ['a', 'b', 'a'], dy: ['c', 'd', 'c'], dz: ['h1', 'h2'], slojevi: [['###', '###', '###'], ['###', '#.#', '###']] },
  },
  {
    id: 'V10', nivo: 4, naziv: 'Krst sa glavom',
    cilj: 'Krstast osnovni oblik i centralni stub: simetrija po dve ose.',
    komande: ['MIRROR', 'OFFSET', 'TRIM', 'OSNAP'],
    parametri: { a: [10, 25, 5], b: [15, 30, 5], c: [10, 25, 5], d: [15, 30, 5], h1: [10, 20, 5], h2: [10, 30, 5] },
    telo: { dx: ['a', 'b', 'a'], dy: ['c', 'd', 'c'], dz: ['h1', 'h2'], slojevi: [['.#.', '###', '.#.'], ['...', '.#.', '...']] },
  },
  {
    id: 'V11', nivo: 4, naziv: 'Viljuska',
    cilj: 'Krakovi iza visokog prednjeg dela: nevidljive ivice u prednjem izgledu, vidljive u osnovi.',
    komande: ['LINE', 'OFFSET', 'TRIM', 'MIRROR', 'LAYER'],
    parametri: { p: [10, 20, 5], g: [15, 30, 5], l1: [15, 25, 5], l2: [25, 50, 5], h1: [10, 20, 5], h2: [10, 25, 5] },
    telo: { dx: ['p', 'g', 'p'], dy: ['l1', 'l2'], dz: ['h1', 'h2'], slojevi: [['###', '#.#'], ['###', '...']] },
  },
  {
    id: 'V12', nivo: 4, naziv: 'Postolje sa zidom i rebrom',
    cilj: 'Tri visine i dve dubine: potpun skup vidljivih i nevidljivih ivica u sva tri pogleda.',
    komande: ['LINE', 'OFFSET', 'TRIM', 'MIRROR', 'LAYER', 'LINETYPE'],
    parametri: { a: [15, 30, 5], b: [15, 30, 5], c: [20, 35, 5], d: [15, 30, 5], h1: [10, 15, 5], h2: [15, 30, 5], h3: [10, 20, 5] },
    telo: { dx: ['a', 'b', 'a'], dy: ['c', 'd'], dz: ['h1', 'h2', 'h3'], slojevi: [['###', '###'], ['#.#', '###'], ['...', '.#.']] },
  },
  {
    id: 'V17', nivo: 3, naziv: 'Ploca sa zakosenim uglovima',
    cilj: 'CHAMFER 45 stepeni na dva prednja ugla pravougaonika u osnovi; kosa ravan daje pravu ivicu, pa prednji izgled dobija dve uspravne linije, a bocni izgled jednu.',
    komande: ['RECTANG', 'CHAMFER', 'LINE', 'OSNAP'],
    parametri: { a: [50, 90, 10], b: [30, 60, 10], h: [10, 25, 5], c: [5, 15, 5] },
    telo: { dx: ['a'], dy: ['b'], dz: ['h'], slojevi: [['#']],
      uglovi: [{ ugao: 'PL', tip: 'zakosi', r: 'c' }, { ugao: 'PD', tip: 'zakosi', r: 'c' }] },
  },
  // nivo 5: krug. valjci: uspravni valjak (tip 'valjak') ili prolazna rupa (tip 'rupa'); d je precnik.
  // Svaki valjak i rupa imaju osu (pogled.ose, sloj OSE) koju student crta crta-tackom.
  {
    id: 'V13', nivo: 5, naziv: 'Ploca sa rupom',
    cilj: 'Prolazna rupa: krug u osnovi (CIRCLE, centar + poluprecnik), konturne izvodnice rupe kao nevidljive linije u prednjem i bocnom izgledu; osa rupe na sloju OSE (krst u osnovi).',
    komande: ['RECTANG', 'CIRCLE', 'LAYER', 'LINETYPE'],
    parametri: { a: [50, 90, 10], b: [30, 60, 10], h: [10, 25, 5], d: [10, 20, 5] },
    telo: { dx: ['a'], dy: ['b'], dz: ['h'], slojevi: [['#']],
      valjci: [{ tip: 'rupa', x: (p) => p.a / 2, y: (p) => p.b / 2, d: 'd', z0: 0, z1: 'h' }] },
  },
  {
    id: 'V14', nivo: 5, naziv: 'Postolje sa valjkom',
    cilj: 'Valjak na postolju: krug u osnovi, pravougaonik valjka na postolju u prednjem i bocnom izgledu; centar kruga se hvata OSNAP-om (MID, CEN); osa valjka na sloju OSE u sva tri pogleda.',
    komande: ['LINE', 'CIRCLE', 'OSNAP', 'OFFSET', 'LAYER'],
    parametri: { a: [50, 80, 10], b: [40, 60, 10], h1: [10, 20, 5], d: [20, 30, 5], h2: [15, 35, 5] },
    telo: { dx: ['a'], dy: ['b'], dz: ['h1'], slojevi: [['#']],
      valjci: [{ tip: 'valjak', x: (p) => p.a / 2, y: (p) => p.b / 2, d: 'd', z0: 'h1', z1: (p) => p.h1 + p.h2 }] },
  },
  {
    id: 'V15', nivo: 5, naziv: 'Caura',
    cilj: 'Valjak sa prolaznom rupom: osnova su dva koncentricna kruga bez ijedne linije, rupa je nevidljiva u prednjem i bocnom izgledu; valjak i rupa dele jednu osu (sloj OSE).',
    komande: ['CIRCLE', 'LINE', 'LAYER', 'OSNAP'],
    parametri: { D: [40, 60, 10], d: [10, 25, 5], h: [20, 50, 5] },
    telo: { dx: [], dy: [], dz: [], slojevi: [],
      valjci: [{ tip: 'valjak', x: (p) => p.D / 2, y: (p) => p.D / 2, d: 'D', z0: 0, z1: 'h' },
        { tip: 'rupa', x: (p) => p.D / 2, y: (p) => p.D / 2, d: 'd', z0: 0, z1: 'h' }] },
  },
  {
    id: 'V16', nivo: 5, naziv: 'Ploca sa zaobljenim uglovima i rupama',
    cilj: 'FILLET R na sva cetiri ugla u osnovi, rupe u centrima zaobljenja (OSNAP CEN); zaobljenje u prednjem i bocnom izgledu nema linije (tangentan prelaz), rupe su nevidljive sa osama na sloju OSE.',
    komande: ['RECTANG', 'FILLET', 'CIRCLE', 'OSNAP', 'LAYER', 'LINETYPE'],
    parametri: { a: [60, 100, 10], b: [40, 70, 10], h: [10, 20, 5], R: [8, 12, 2], d: [6, 10, 2] },
    telo: { dx: ['a'], dy: ['b'], dz: ['h'], slojevi: [['#']],
      uglovi: ['PL', 'PD', 'ZL', 'ZD'].map((ugao) => ({ ugao, tip: 'zaobli', r: 'R' })),
      valjci: [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => ({ tip: 'rupa', x: (p) => (i ? p.a - p.R : p.R), y: (p) => (j ? p.b - p.R : p.R), d: 'd', z0: 0, z1: 'h' })) },
  },
];

module.exports = { VEZBE };
