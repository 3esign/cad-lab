'use strict';
/**
 * cad-lab / katalog / vezbe-ravne.js
 * Ravne vezbe: jedan crtez sa stalnim merama (isti za sve indekse), bez tri projekcije.
 * Sluze za prvo upoznavanje komandi (V00, nedelja 0, na telefonu) i za osnovu vikendice u centimetrima (V20).
 * Ne ulaze u kurikulum ni u katalog projekcija (VEZBE), pa ih alati i testovi tri projekcije ne vide.
 *
 * Ocena je ista kao za projekcije (katalog/grader.js): ceo crtez je pogled `nacrt`, a tlocrt i bokocrt
 * su prazni. Crtez se poravnava po donjem levom uglu linija, pa nije vazno gde je nacrtan.
 *
 * Jedinica crteza je milimetar, osim kad vezba kaze drugacije (`jedinica: 'cm'`): tada studio pise tu jedinicu
 * uz koordinate i ocenu, zaglavlje je uvecano (`razmeraZaglavlja`), a DXF nosi $INSUNITS te jedinice.
 * Oznaka vezbe je uvek V + dve cifre: server predaja (Urbani zurnal) prima samo taj oblik.
 */

const PUN_PI = Math.PI;
const duz = (x1, y1, x2, y2) => ({ x1, y1, x2, y2 });
const natpis = (x, y, t, a = 'middle') => ({ x, y, t, a });

const RAVNE = [
  {
    id: 'V00', nivo: 0, naziv: 'Pločica sa ručkom (probna, telefon)', ravna: true,
    cilj: 'Probna vežba: pločica 100 × 60, okvir na 10 mm, otvor Ø30, dva otvora R5 i ručka R20. Mere su iste za sve.',
    komande: ['LINE', 'UNDO', 'OFFSET', 'TRIM', 'CIRCLE', 'ARC', 'RECTANG', 'ERASE', 'ZOOM'],
    uputstvo: 'uputstva/Vezba_00_telefon.html',
    poruka: 'Crtaj pločicu korak po korak; mere su u zadatku.',
    napomena: 'Obriši sve što nije deo pločice (npr. pravougaonik iz vežbe brisanja).',
    // koraci u panelu Zadatak (katalog/koraci.js): unos = sta se kuca, deo = koji deo ocekivanog crteza korak donosi
    koraci: [
      { naslov: 'Spoljna ivica 100 × 60 (LINE)', unos: ['L', '0,0', '@100,0', '@0,60', '@-100,0', 'C'],
        posle: '`C` (Close) zatvara oblik do prve tačke. Dugme Zum E prikaže ceo crtež.',
        autocad: 'Isto. Kad je uključen unos pored kursora (F12), druga tačka je pomak i bez @.', deo: { linije: [0, 1, 2, 3] } },
      { naslov: 'Unutrašnji okvir na 10 mm (OFFSET)', kako: '`O` ↵ `10` ↵, pa klik na donju ivicu i klik unutar pločice. Isto za desnu, gornju i levu ivicu, pa ↵.',
        posle: 'Svaka ivica dobija paralelnu liniju 10 mm unutra, sa kratkim prepustima na uglovima.',
        autocad: 'Isto: rastojanje, objekat, pa strana.', deo: { linije: [4, 5, 6, 7] } },
      { naslov: 'Odseci prepuste (TRIM)', kako: '`TR` ↵, pa klik na svaki od 8 kratkih prepusta; ↵ završava.',
        posle: 'Ostaje čist unutrašnji okvir 80 × 40.',
        autocad: 'Isto u AutoCAD-u 2025: `TR` ↵, pa klik na deo koji se odseca.', deo: { linije: [4, 5, 6, 7] }, bezViskaU: [0, 0, 100, 60] },
      { naslov: 'Otvor Ø30 (CIRCLE)', unos: ['C', '50,30', 'D', '30'],
        posle: 'Broj posle centra je poluprečnik; za prečnik se prvo kuca `D`.', autocad: 'Isto.', deo: { lukovi: [0] } },
      { naslov: 'Dva otvora R5', unos: ['C', '20,30', '5', '', '80,30', '5'],
        posle: 'Prazan ↵ ponavlja poslednju komandu.', autocad: 'Isto.', deo: { lukovi: [1, 2] } },
      { naslov: 'Ručka R20 (ARC kroz tri tačke)', unos: ['A', '30,60', '50,80', '70,60'],
        posle: 'Luk ide kroz početak, tačku na luku i kraj.', autocad: 'Isto.', deo: { lukovi: [3] } },
      { naslov: 'Vežbanje: izbor okvirom i brisanje', vezbanje: true,
        kako: '`REC` ↵ `120,0` ↵ `@40,60` ↵ crta pravougaonik pored pločice. Bez komande klikni u prazno levo ispod njega, pa desno iznad: plavi okvir (Window) bira samo ono što je celo unutra. Zatim `E` ↵ briše izabrano. Probaj i zdesna nalevo: zeleni okvir (Crossing) bira i ono što preseče. ↶ vraća.',
        autocad: 'Isto: klik, pa klik. Tamo je pravougaonik jedan objekat (polilinija), pa ga bira i jedan klik.' },
    ],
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
      mere: [natpis(50, -9, '100'), natpis(-4, 30, '60', 'end'), natpis(50, 27, 'Ø30'), natpis(20, 38, 'R5'), natpis(80, 38, 'R5'),
        natpis(50, 82, 'R20'), natpis(10, 4, '10', 'start'), natpis(91, 55, '80 × 40', 'end')],
    },
  },
  {
    // Osnova vikendice 8 × 5 m (40 m²) u centimetrima: spoljni zid 30, ulazna vrata 90 sa krilom i lukom, prozor 150.
    id: 'V20', nivo: 1, naziv: 'Vikendica: osnova 8 × 5 m (crta se u cm)', ravna: true, jedinica: 'cm', razmeraZaglavlja: 10,
    cilj: 'Osnova vikendice 800 × 500 cm (8 × 5 m, 40 m²): zid debljine 30, vrata 90 sa krilom i lukom otvaranja, prozor 150. Crta se u centimetrima, 1:1. Mere su iste za sve.',
    komande: ['RECTANG', 'LINE', 'TRIM', 'ARC', 'UNDO', 'ZOOM'],
    uputstvo: 'uputstva/Vezba_20_vikendica.html',
    poruka: 'Ovde je 1 jedinica = 1 cm: zid od 8 m kucaš kao 800. Mere su u zadatku, koraci u „Koraci vežbe“.',
    napomena: 'Obriši pomoćne i dvostruke linije. Mere su u centimetrima: zid od 8 m je 800.',
    koraci: [
      { naslov: 'Spoljna ivica zida 800 × 500 (RECTANG)', unos: ['REC', '0,0', '@800,500'],
        posle: '8 m se kuca kao 800, jer je 1 jedinica = 1 cm. Dugme Zum E prikaže ceo crtež.',
        autocad: 'Isto, u crtežu iz šablona `acadiso.dwt`. Tamo je pravougaonik jedan objekat (polilinija).', deo: { linije: [0, 1, 2, 3, 4] } },
      { naslov: 'Unutrašnja ivica zida (zid 30)', unos: ['REC', '30,30', '@740,440'],
        posle: '800 − 2 × 30 = 740 i 500 − 2 × 30 = 440. Između dva pravougaonika je zid.',
        autocad: 'Isto; može i `O` ↵ `30` ↵ od spoljne ivice ka unutra.', deo: { linije: [5, 6, 7, 8, 9] } },
      { naslov: 'Strane otvora vrata (90)', unos: ['L', '350,0', '@0,30', '', 'L', '440,0', '@0,30', ''],
        posle: 'Dve kratke linije kroz zid; otvor je širok 440 − 350 = 90.', autocad: 'Isto.', deo: { linije: [10, 11] } },
      { naslov: 'Otvori zid (TRIM)', kako: '`TR` ↵, klik na donju spoljnu liniju između dve kratke linije, pa na unutrašnju liniju između njih; ↵ završava.',
        posle: 'Oba komada zida u otvoru nestaju.', autocad: 'Isto u AutoCAD-u 2025.', deo: { linije: [0, 1, 5, 6] }, bezViskaU: [350, 0, 440, 30] },
      { naslov: 'Krilo vrata', unos: ['L', '350,30', '@0,90', ''],
        posle: 'Krilo je dugo koliko je otvor širok.', autocad: 'Isto.', deo: { linije: [12] } },
      { naslov: 'Luk otvaranja vrata R90 (ARC, Centar)', unos: ['A', 'C', '350,30', '440,30', '350,120'],
        posle: 'Četvrtina kruga od ivice otvora do vrha krila. Luk ide suprotno od kazaljke.',
        autocad: 'Isto: `A` ↵ `C` ↵, centar, početak, kraj.', deo: { lukovi: [0] } },
      { naslov: 'Prozor 150: strane i staklo', unos: ['L', '325,470', '@0,30', '', 'L', '475,470', '@0,30', '', 'L', '325,485', '@150,0', ''],
        posle: 'Prozor je širok 475 − 325 = 150; staklo je po sredini zida.', autocad: 'Isto.', deo: { linije: [13, 14, 15] } },
    ],
    crtez: {
      vidljive: [
        // spoljna ivica zida (otvor vrata 350–440 na donjem zidu)
        duz(0, 0, 350, 0), duz(440, 0, 800, 0), duz(800, 0, 800, 500), duz(800, 500, 0, 500), duz(0, 500, 0, 0),
        // unutrasnja ivica zida
        duz(30, 30, 350, 30), duz(440, 30, 770, 30), duz(770, 30, 770, 470), duz(770, 470, 30, 470), duz(30, 470, 30, 30),
        // spaletne vrata i krilo otvoreno pod 90° (sarka u 350,30)
        duz(350, 0, 350, 30), duz(440, 0, 440, 30), duz(350, 30, 350, 120),
        // prozor 150 na gornjem zidu: spaletne i staklo po sredini zida
        duz(325, 470, 325, 500), duz(475, 470, 475, 500), duz(325, 485, 475, 485),
      ],
      lukovi: [{ cx: 350, cy: 30, r: 90, a: 0, b: PUN_PI / 2 }],
      sirina: 800, visina: 500,
      slika: { m: 95, s: 0.3, dole: 10 },
      mere: [natpis(400, -75, '800'), natpis(-25, 240, '500', 'end'), natpis(395, -32, 'vrata 90'), natpis(400, 520, 'prozor 150'),
        natpis(60, 60, 'zid 30', 'start'), natpis(450, 110, 'R90', 'start'), natpis(400, 300, '740 × 440')],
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

/** SVG zadatka: gotov crtez sa glavnim merama (panel Zadatak u studiju). Margina m je u jedinicama crteza, s je px po jedinici. */
function svgRavne(v) {
  const c = v.crtez, sl = c.slika || {}, m = sl.m == null ? 14 : sl.m, s = sl.s == null ? 2.2 : sl.s, dole = sl.dole == null ? 6 : sl.dole;
  const W = (c.sirina + 2 * m) * s, H = (c.visina + 2 * m + dole) * s;
  const X = (x) => +((x + m) * s).toFixed(1), Y = (y) => +((c.visina + m - y) * s).toFixed(1);
  const lin = c.vidljive.map((d) => `<line x1="${X(d.x1)}" y1="${Y(d.y1)}" x2="${X(d.x2)}" y2="${Y(d.y2)}"/>`).join('');
  const luk = c.lukovi.map((l) => {
    if (typeof l.a !== 'number') return `<circle cx="${X(l.cx)}" cy="${Y(l.cy)}" r="${+(l.r * s).toFixed(1)}"/>`;
    const p = (u) => `${X(l.cx + l.r * Math.cos(u))} ${Y(l.cy + l.r * Math.sin(u))}`;
    const vel = ((l.b - l.a + 2 * Math.PI) % (2 * Math.PI)) > Math.PI ? 1 : 0;
    return `<path d="M ${p(l.a)} A ${+(l.r * s).toFixed(1)} ${+(l.r * s).toFixed(1)} 0 ${vel} 0 ${p(l.b)}"/>`;
  }).join('');
  const mere = (c.mere || []).map((n) => `<text x="${X(n.x)}" y="${Y(n.y)}" text-anchor="${n.a}">${n.t}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${+W.toFixed(1)} ${+H.toFixed(1)}" role="img" aria-label="${v.id} ${v.naziv}: gotov crtež sa merama">`
    + `<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">${lin}${luk}</g>`
    + `<g fill="currentColor" font-size="11" font-family="system-ui, sans-serif" opacity=".8">${mere}</g></svg>`;
}

const nadjiRavnu = (id) => RAVNE.find((v) => v.id === String(id || '').toUpperCase()) || null;

/** Jedinica crteza vezbe: 'mm' za sve osim ravnih vezbi koje kazu drugacije (V20: 'cm'). */
function jedinicaVezbe(id) { const v = nadjiRavnu(id); return (v && v.jedinica) || 'mm'; }
/** Uvecanje zaglavlja na crtezu (crtez u cm je 10 puta veci u brojevima od zaglavlja mereno u mm). */
function razmeraZaglavlja(id) { const v = nadjiRavnu(id); return (v && v.razmeraZaglavlja) || 1; }

/**
 * Crtez nacrtan u pogresnoj jedinici: tacan oblik, a sve mere 10, 100 ili 1000 puta vece ili manje.
 * ocekivano, nacrtano: { sirina, visina } spoljnih mera (grader.merePogleda). Vraca recenicu za studenta ili ''.
 */
function savetJedinice(v, ocekivano, nacrtano) {
  if (!v || !ocekivano || !nacrtano || !(ocekivano.sirina > 0) || !(ocekivano.visina > 0) || !(nacrtano.sirina > 0) || !(nacrtano.visina > 0)) return '';
  const j = v.jedinica || 'mm', u = { mm: 1, cm: 10, m: 1000 };
  const kx = nacrtano.sirina / ocekivano.sirina, ky = nacrtano.visina / ocekivano.visina;
  if (Math.abs(kx - ky) > 0.02 * Math.max(kx, ky)) return '';   // nije isti oblik u drugoj velicini
  for (const [druga, mm] of Object.entries(u)) {
    if (druga === j) continue;
    const k = u[j] / mm;   // crtez u jedinici "druga" je k puta veci u brojevima
    if (Math.abs(kx - k) <= 0.02 * k) {
      const koliko = k > 1 ? `${k} puta veći` : `${Math.round(1 / k)} puta manji`;
      return `Crtež je ${koliko} od zadatka: izgleda da je crtan u ${druga}, a ova vežba je u ${j}.` + (j === 'mm' ? '' : ` Zid od 8 m se ovde kuca kao ${8000 / u[j]}.`);
    }
  }
  return '';
}

module.exports = { RAVNE, ocekivanoRavne, svgRavne, nadjiRavnu, jedinicaVezbe, razmeraZaglavlja, savetJedinice };
