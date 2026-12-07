'use strict';
// F46: dinamicki unos mera na platnu (DYN, F12). Racun je u studio/mere.js, opis mera daje komanda (mere(k)),
// a tacka iz mera ide istim putem kao klik (motor.tacka), pa je crtez isti kao kliknut i ocena se ne menja.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const K = require('../studio/komande.js');
const MR = require('../studio/mere.js');
const B = require('../tools/build-studio.js');
const RV = require('../katalog/vezbe-ravne.js');
const G = require('../katalog/grader.js');
const PK = require('../predaja/cadpack.js');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const blizu = (a, b) => Math.abs(a - b) < 1e-6;
const istaTacka = (p, q) => p && q && blizu(p.x, q.x) && blizu(p.y, q.y);

/** Studio bez stranice (isto kao u tests/komande.test.js). */
function studio() {
  const S = { ent: [], undo: [], nextId: 1, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: { x: 0, y: 0 }, ortho: false, kom: null };
  const trag = { dnevnik: [], poruke: [] };
  const M = K.motor(S, { zapisi: (ev, d) => trag.dnevnik.push({ ev, ...d }), poruka: (t) => trag.poruke.push(t), sacuvaj() {}, zum() {}, tolerancija: () => 2 });
  /** Ono sto radi tabla mera: mere + kursor -> tacka -> motor.tacka(p, 'mera'). */
  const mera = (z, kursor) => { const p = MR.tacka(M.mere(), kursor || null, z); assert.ok(p, 'mera daje tacku: ' + JSON.stringify(z)); M.tacka(p, 'mera'); return p; };
  return { S, M, trag, mera };
}
const duzi = (S) => S.ent.filter((e) => e.type === 'LINE').map((e) => [e.p1.x, e.p1.y, e.p2.x, e.p2.y]);

test('f46: broj i prikaz — tacka ili zarez kao decimala, sve drugo nije mera', () => {
  for (const [t, v] of [['500', 500], ['12.5', 12.5], ['12,5', 12.5], [' 7 ', 7], ['-30', -30], ['.5', 0.5], ['+4', 4], ['1 250', 1250]]) assert.equal(MR.broj(t), v, t);
  for (const t of ['', ' ', 'abc', '12,5,3', '1.2.3', '@30', '30<90', '5m', null, undefined]) assert.equal(MR.broj(t), null, String(t));
  assert.equal(MR.prikaz(12.345), '12.35'); assert.equal(MR.prikaz(800), '800'); assert.equal(MR.prikaz(0.1 + 0.2), '0.3'); assert.equal(MR.prikaz(-0.001), '0'); assert.equal(MR.prikaz(null), '');
});

test('f46: zive mere iz kursora — duzina i ugao, sirina i visina, poluprecnik i precnik', () => {
  const od = { x: 10, y: 20 };
  let z = MR.izKursora({ vrsta: 'polarno', od }, { x: 13, y: 24 });
  assert.ok(blizu(z.a, 5) && blizu(z.b, 53.13010235));
  assert.ok(blizu(MR.izKursora({ vrsta: 'polarno', od }, { x: 10, y: 0 }).b, 270), 'ugao je 0–360, suprotno od kazaljke');
  assert.ok(blizu(MR.izKursora({ vrsta: 'polarno', od }, { x: 0, y: 20 }).b, 180));
  z = MR.izKursora({ vrsta: 'pravougaono', od }, { x: -30, y: 50 });
  assert.deepEqual([z.a, z.b], [40, 30], 'sirina i visina su uvek pozitivne');
  assert.equal(MR.izKursora({ vrsta: 'krug', od }, { x: 10, y: 45 }).a, 25);
  assert.equal(MR.izKursora({ vrsta: 'krug', od, precnik: true }, { x: 10, y: 45 }).a, 50);
  assert.equal(MR.izKursora(null, od), null); assert.equal(MR.izKursora({ vrsta: 'polarno', od }, null), null);
  assert.deepEqual(MR.polja({ vrsta: 'polarno', od }).map((p) => p.natpis), ['Dužina', 'Ugao']);
  assert.deepEqual(MR.polja({ vrsta: 'pravougaono', od }).map((p) => p.natpis), ['Širina', 'Visina']);
  assert.deepEqual(MR.polja({ vrsta: 'krug', od }).map((p) => p.natpis), ['Poluprečnik']);
  assert.deepEqual(MR.polja({ vrsta: 'krug', od, precnik: true }).map((p) => p.natpis), ['Prečnik']);
  assert.deepEqual(MR.SMEROVI.map((s) => [s.znak, s.ugao]), [['←', 180], ['↑', 90], ['↓', 270], ['→', 0]]);
});

test('f46: polarno — duzina + ugao, duzina + smer kursora, ugao + kursor; duzina bez smera nije tacka', () => {
  const o = { vrsta: 'polarno', od: { x: 100, y: 50 } };
  assert.ok(istaTacka(MR.tacka(o, null, { a: 500, b: 0 }), { x: 600, y: 50 }));
  assert.ok(istaTacka(MR.tacka(o, null, { a: 500, b: 90 }), { x: 100, y: 550 }));
  assert.ok(istaTacka(MR.tacka(o, null, { a: 500, b: 180 }), { x: -400, y: 50 }));
  assert.ok(istaTacka(MR.tacka(o, null, { a: 500, b: 270 }), { x: 100, y: -450 }));
  assert.ok(istaTacka(MR.tacka(o, null, { a: 10, b: 30 }), { x: 100 + 10 * Math.cos(Math.PI / 6), y: 55 }));
  // duzina otkucana, smer daje kursor (kursor ne mora biti na toj duzini)
  assert.ok(istaTacka(MR.tacka(o, { x: 103, y: 54 }, { a: 50, b: null }), { x: 130, y: 90 }));
  assert.ok(istaTacka(MR.tacka(o, { x: 100, y: 7 }, { a: 20, b: null }), { x: 100, y: 30 }));
  // ugao otkucan, duzinu daje kursor (projekcija na zrak); iza oslonca nema tacke
  assert.ok(istaTacka(MR.tacka(o, { x: 140, y: 80 }, { a: null, b: 0 }), { x: 140, y: 50 }));
  assert.equal(MR.tacka(o, { x: 60, y: 80 }, { a: null, b: 0 }), null);
  // nista otkucano: tacka je kursor (klik kao i do sada)
  assert.ok(istaTacka(MR.tacka(o, { x: 1, y: 2 }, { a: null, b: null }), { x: 1, y: 2 }));
  // duzina bez smera: posle dodira kursor stoji na samoj tacki (nalaz iz istrazivanja: "40" je na telefonu davalo "Ne razumem")
  assert.equal(MR.tacka(o, { x: 100, y: 50 }, { a: 40, b: null }), null);
  assert.equal(MR.tacka(o, null, { a: 40, b: null }), null);
  // sonda F46: tacka se zaokruzuje na 6 decimala, pa kursor ostaje do 1e-6 daleko od nje; taj sum nije smer
  assert.equal(MR.tacka(o, { x: 100 + 4e-7, y: 50 - 5e-7 }, { a: 40, b: null }), null);
  assert.equal(MR.tacka(o, { x: 100 + 4e-7, y: 50 - 5e-7 }, { a: null, b: 270 }), null);
  assert.ok(istaTacka(MR.tacka({ vrsta: 'pravougaono', od: o.od }, { x: 100 - 4e-7, y: 50 - 5e-7 }, { a: 30, b: 20 }), { x: 130, y: 70 }), 'sum ne okrece pravougaonik levo i dole');
  assert.equal(MR.tacka(o, null, { a: 0, b: 90 }), null);
  assert.match(MR.staFali(o, { a: 40, b: null }, true), /strelicom ili upiši ugao/);
  assert.match(MR.staFali(o, { a: null, b: null }, true), /Upiši dužinu, pa dodirni strelicu/);
  assert.match(MR.staFali(o, { a: 40, b: null }, false), /Pomeri kursor/);
  assert.match(MR.staFali(o, { a: 0, b: 90 }, false), /ne može biti 0/);
});

test('f46: pravougaono i krug — strana kursora, negativna mera, nula i prazno', () => {
  const o = { vrsta: 'pravougaono', od: { x: 10, y: 10 } };
  assert.ok(istaTacka(MR.tacka(o, null, { a: 800, b: 500 }), { x: 810, y: 510 }), 'bez kursora: desno i gore');
  assert.ok(istaTacka(MR.tacka(o, { x: -5, y: -5 }, { a: 800, b: 500 }), { x: -790, y: -490 }), 'na stranu kursora');
  assert.ok(istaTacka(MR.tacka(o, { x: 50, y: 50 }, { a: -800, b: 500 }), { x: -790, y: 510 }), 'negativna sirina ide levo');
  assert.ok(istaTacka(MR.tacka(o, { x: 50, y: 70 }, { a: 800, b: null }), { x: 810, y: 70 }), 'visinu daje kursor');
  assert.equal(MR.tacka(o, null, { a: 800, b: null }), null);
  assert.equal(MR.tacka(o, null, { a: 0, b: 500 }), null);
  assert.equal(MR.tacka(o, { x: 50, y: 10 }, { a: 800, b: null }), null, 'pravougaonik bez visine nije pravougaonik');
  assert.match(MR.staFali(o, { a: 800, b: null }, true), /širinu i visinu/);
  const k = { vrsta: 'krug', od: { x: 5, y: 5 } };
  assert.ok(istaTacka(MR.tacka(k, null, { a: 12.5 }), { x: 17.5, y: 5 }));
  assert.equal(MR.tacka(k, null, { a: 0 }), null); assert.equal(MR.tacka(k, null, { a: -3 }), null); assert.equal(MR.tacka(k, null, { a: null }), null);
  assert.match(MR.staFali(k, { a: null }, true), /poluprečnik veći od 0/);
  assert.match(MR.staFali({ ...k, precnik: true }, { a: null }, true), /prečnik veći od 0/);
});

test('f46: komande kazu koji korak prima meru (LINE, RECTANG, CIRCLE, MOVE, COPY); izbor i prva tacka ne', () => {
  const { S, M } = studio();
  assert.equal(M.mere(), null, 'bez komande');
  M.predaj('L'); assert.equal(M.mere(), null, 'pre prve tacke');
  M.tacka({ x: 0, y: 0 }); assert.deepEqual(M.mere(), { vrsta: 'polarno', od: { x: 0, y: 0 } });
  M.tacka({ x: 30, y: 0 }); assert.deepEqual(M.mere().od, { x: 30, y: 0 }, 'oslonac je poslednja tacka');
  M.predaj(''); assert.equal(M.mere(), null);
  M.predaj('REC'); assert.equal(M.mere(), null); M.tacka({ x: 5, y: 5 }); assert.deepEqual(M.mere(), { vrsta: 'pravougaono', od: { x: 5, y: 5 } }); M.prekini(true);
  M.predaj('C'); assert.equal(M.mere(), null); M.tacka({ x: 1, y: 1 }); assert.deepEqual(M.mere(), { vrsta: 'krug', od: { x: 1, y: 1 }, precnik: false });
  M.predaj('D'); assert.equal(M.mere().precnik, true); M.prekini(true);
  M.predaj('C'); M.predaj('3P'); M.tacka({ x: 0, y: 0 }); assert.equal(M.mere(), null, 'krug kroz tri tacke ne prima poluprecnik'); M.prekini(true);
  // MOVE i COPY: dok se bira nema mera, posle bazne tacke rastojanje i ugao
  for (const kom of ['M', 'CO']) {
    M.predaj(kom); assert.equal(M.mere(), null, kom + ': izbor'); M.tacka({ x: 15, y: 0 }); assert.equal(M.mere(), null); M.predaj('');
    assert.equal(M.mere(), null, kom + ': pre bazne tacke'); M.tacka({ x: 0, y: 0 }); assert.equal(M.mere().vrsta, 'polarno'); M.prekini(true);
  }
  for (const kom of ['O', 'TR', 'E', 'XL', 'A', 'F']) { M.predaj(kom); assert.equal(M.mere(), null, kom); M.prekini(true); }
  assert.ok(S.ent.length >= 1);
});

test('f46: osnova 800 x 500 samo merama (duzina + strelica) — iste duzi kao klikovima, dnevnik pise "mera"', () => {
  const a = studio();
  a.M.predaj('L'); a.M.tacka({ x: 0, y: 0 }, 'dodir');
  a.mera({ a: 800, b: 0 }); a.mera({ a: 500, b: 90 }); a.mera({ a: 800, b: 180 }); a.M.predaj('C');
  assert.equal(a.S.kom, null);
  const b = studio();
  b.M.predaj('L'); for (const p of [[0, 0], [800, 0], [800, 500], [0, 500]]) b.M.tacka({ x: p[0], y: p[1] }, 'mis'); b.M.predaj('C');
  assert.deepEqual(duzi(a.S), duzi(b.S));
  assert.deepEqual(duzi(a.S), [[0, 0, 800, 0], [800, 0, 800, 500], [800, 500, 0, 500], [0, 500, 0, 0]], 'tacne mere, bez 799.9999');
  const linije = a.trag.dnevnik.filter((d) => d.ev === 'linija');
  assert.deepEqual(linije.map((d) => d.izvor), ['mera', 'mera', 'mera', 'unos'], 'dnevnik razlikuje upisanu meru od klika');
  assert.deepEqual(b.trag.dnevnik.filter((d) => d.ev === 'linija').map((d) => d.izvor), ['mis', 'mis', 'mis', 'unos']);
  // U (Ponisti) posle mere vraca oslonac na prethodnu tacku
  const c = studio();
  c.M.predaj('L'); c.M.tacka({ x: 0, y: 0 }); c.mera({ a: 800, b: 0 }); c.mera({ a: 500, b: 90 }); c.M.predaj('U');
  assert.deepEqual(c.M.mere().od, { x: 800, y: 0 }); assert.equal(c.S.ent.length, 1);
});

test('f46: pravougaonik, krug (R i Ø) i pomeranje merama', () => {
  const { S, M, mera, trag } = studio();
  M.predaj('REC'); M.tacka({ x: 0, y: 0 }); mera({ a: 800, b: 500 });
  assert.equal(S.kom, null); assert.equal(S.ent.length, 4);
  assert.deepEqual([Math.max(...S.ent.flatMap((e) => [e.p1.x, e.p2.x])), Math.max(...S.ent.flatMap((e) => [e.p1.y, e.p2.y]))], [800, 500]);
  assert.equal(trag.dnevnik.find((d) => d.ev === 'pravougaonik').izvor, 'mera');
  M.predaj('C'); M.tacka({ x: 100, y: 100 }); mera({ a: 25 });
  M.predaj('C'); M.tacka({ x: 300, y: 100 }); M.predaj('D'); mera({ a: 25 });
  const krugovi = S.ent.filter((e) => e.type === 'CIRCLE');
  assert.deepEqual(krugovi.map((k) => k.r), [25, 12.5], 'precnik 25 je poluprecnik 12,5');
  // MOVE: krug za 40 nadesno
  M.predaj('M'); M.tacka({ x: 125, y: 100 }); M.predaj(''); M.tacka({ x: 100, y: 100 }); mera({ a: 40, b: 0 });
  assert.deepEqual(S.ent.find((e) => e.id === krugovi[0].id).center, { x: 140, y: 100 });
});

test('f46: V00 nacrtana merama (duzi: duzina + ugao, krugovi: poluprecnik) dobija 100, kao i resenje', () => {
  const v = RV.nadjiRavnu('V00');
  assert.ok(v, 'ravna vezba V00 postoji');
  const O = RV.ocekivanoRavne(v);
  const { S, M, mera } = studio();
  for (const d of v.crtez.vidljive) {   // svaka duz: prva tacka dodirom, druga merom
    M.predaj('L'); M.tacka({ x: d.x1, y: d.y1 }, 'dodir');
    mera({ a: Math.hypot(d.x2 - d.x1, d.y2 - d.y1), b: MR.ugao({ x: d.x1, y: d.y1 }, { x: d.x2, y: d.y2 }) });
    M.predaj('');
  }
  for (const l of v.crtez.lukovi.filter((x) => x.a == null)) { M.predaj('C'); M.tacka({ x: l.cx, y: l.cy }, 'dodir'); mera({ a: l.r }); }
  const linije = S.ent.filter((e) => e.type === 'LINE');
  assert.equal(linije.length, v.crtez.vidljive.length);
  linije.forEach((e, i) => assert.ok(istaTacka(e.p2, { x: v.crtez.vidljive[i].x2, y: v.crtez.vidljive[i].y2 }), 'duz ' + i + ': ' + JSON.stringify(e.p2)));
  assert.deepEqual(S.ent.filter((e) => e.type === 'CIRCLE').map((e) => e.r), [15, 5, 5]);
  // rucka je luk (komanda Luk nema mere u poljima): preuzima se iz resenja, da ocena pokrije ceo crtez
  for (const l of v.crtez.lukovi.filter((x) => x.a != null)) S.ent.push({ id: 'luk', type: 'ARC', center: { x: l.cx, y: l.cy }, r: l.r, startAngle: l.a, endAngle: l.b, layer: 'VIDLJIVE', pogled: 'nacrt' });
  const ocena = G.oceni(O.pogledi, PK.predatoIzEntiteta(S.ent));
  assert.equal(ocena.poeni, 100, JSON.stringify(ocena.pogledi.nacrt));
  assert.equal(ocena.tacno, true);
});

test('f46: zicanje — tabla na platnu, prekidac DYN (F12), tacka iz mera ide kao "mera", bundle nosi modul', () => {
  const html = procitaj('studio/index.html'), app = procitaj('studio/app.js'), css = procitaj('studio/studio.css');
  const okvir = html.slice(html.indexOf('<div class="platno-okvir">'), html.indexOf('<aside id="zadatak"'));
  assert.match(okvir, /<form id="dyn" class="dyn" hidden autocomplete="off" aria-label="Unos mera">/);
  for (const id of ['dynA', 'dynB', 'dynOk', 'dynSmer', 'dynNatpisA', 'dynNatpisB', 'dynPoljeB']) assert.ok(okvir.includes(`id="${id}"`), '#' + id);
  assert.equal((okvir.match(/inputmode="decimal"/g) || []).length, 2, 'brojcana tastatura na telefonu');
  for (const s of MR.SMEROVI) assert.ok(okvir.includes(`data-ugao="${s.ugao}"`) && okvir.includes(`>${s.znak}</button>`), 'strelica ' + s.ime);
  assert.match(html, /<button class="prek" data-prek="dyn" aria-pressed="true" title="DYN \(F12\)[^"]*">DYN<\/button>/);
  assert.ok(app.includes("dyn: true,"), 'DYN je ukljucen od pocetka');
  assert.ok(app.includes('MR.tacka(o, S.imaKursor && !S.dodir ? sirovaTacka() : null, z)'), 'na dodir smer ne dolazi od kursora koji stoji na mestu poslednjeg dodira');
  assert.ok(app.includes("tacka(p, 'mera');"), 'tacka iz polja ide istim putem kao klik, sa izvorom "mera"');
  assert.ok(app.includes("if (ev.key === 'F12') { ev.preventDefault(); prekidac('dyn'); return; }"));
  assert.ok(app.includes("if (/^[0-9.-]$/.test(ev.key) && !ev.ctrlKey && !ev.metaKey && dynOpis()) { dynEl.hidden = false; dA.focus(); return; }"), 'broj otkucan nad platnom ide u polje mere');
  assert.ok(app.includes('if (o && (brava.a != null || brava.b != null)) return MR.tacka(o, p, brava) || p;'), 'gumena linija i klik postuju otkucanu meru');
  assert.ok(app.includes("b.addEventListener('pointerdown', (ev) => ev.preventDefault());"), 'dugmad table ne uzimaju fokus (tastatura telefona ostaje)');
  assert.ok(app.includes("S.dodir = ev.pointerType === 'touch';"));
  assert.ok(app.includes('function dynOpis() { return S.dyn && S.kom ? M.mere() : null; }'), 'iskljucen DYN gasi tablu');
  assert.ok(css.includes('.dyn.uz-kursor { pointer-events: none;'), 'polja uz kursor ne smetaju kliku na platno');
  assert.ok(css.includes('.dyn.usidrena input { width: 84px; min-height: 40px; font-size: 16px;'), 'na telefonu polje je visoko 40 px i ne izaziva zum (16 px)');
  assert.ok(B.MODULI.indexOf('studio/mere.js') >= 0 && B.MODULI.indexOf('studio/mere.js') < B.MODULI.indexOf('studio/komande.js'));
  const bundle = procitaj('studio/cadlab.bundle.js');
  assert.ok(bundle.includes('defs["studio/mere.js"]') && bundle.includes('function staFali(o, z, naDodir)') && bundle.includes("mere: (k) => (k.poslednja ? { vrsta: 'polarno', od: k.poslednja } : null),"));
  // uputstvo zna za novi nacin
  const u = procitaj('studio/uputstvo.html');
  assert.match(u, /<h3 id="mere">/); assert.match(u, /<b>DYN<\/b>/); assert.match(u, /<kbd>Tab<\/kbd>/); assert.match(u, /strelicu smera/);
});
