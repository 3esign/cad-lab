'use strict';
// F70 (Semir, 11.12.2026): "stavi isto da ima opcija A3 papir i sve da je regulisano ... treba nam i hatch"
//  - HATCH (H, BH): klik unutar zatvorene oblasti (linije se seku, viseci krajevi se ne racunaju, ostrva ostaju prazna)
//    ili izbor zatvorenog objekta; SOLID / ANSI31 / ANSI37, skala i ugao; sloj SRAFURA; ispisuje povrsinu u m²
//  - srafura se bira, pomera, kopira, brise; OFFSET i TRIM je ne diraju; ide na list (SOLID crno, uzorak 0,18 mm)
//    i u DXF R12 razlozena (SOLID + LINE na sloju SRAFURA)
//  - Štampa: A3 (297 × 420) pored A4, isti okvir (ISO 5457), zaglavlje i kontrolna duz; @page A3
const test = require('node:test');
const assert = require('node:assert/strict');
const SR = require('../core/srafura');
const DOC = require('../core/doc');
const DXF = require('../core/dxf');
const KOM = require('../studio/komande');
const ST = require('../studio/stampa');
const C = require('../predaja/cadpack');
const J = require('../studio/jezik');

const L = (x1, y1, x2, y2) => ({ type: 'LINE', p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 }, layer: 'VIDLJIVE' });
const pravougaonik = (x0, y0, x1, y1) => [L(x0, y0, x1, y0), L(x1, y0, x1, y1), L(x1, y1, x0, y1), L(x0, y1, x0, y0)];
let id = 1;
const saId = (niz) => niz.map((e) => ({ id: 'E' + id++, ...e }));

function studio(ent = [], jedinica = 'cm') {
  const S = { ent: saId(ent), undo: [], nextId: 1000, sloj: 'VIDLJIVE', pogled: 'tlocrt', kursor: { x: 0, y: 0 }, ortho: false, kom: null, izbor: [], v: { jedinica } };
  const poruke = [];
  const M = KOM.motor(S, { zapisi: () => {}, poruka: (t) => poruke.push(t), sacuvaj: () => {}, zum: () => {}, tolerancija: () => 2 });
  const radi = (...koraci) => { for (const k of koraci) { if (Array.isArray(k)) M.tacka({ x: k[0], y: k[1] }); else M.predaj(k); } };
  return { S, M, radi, poruke };
}
const srafure = (S) => S.ent.filter((e) => e.type === 'HATCH');

// osnova 8 × 5 m u cm, zidovi 25 cm: spoljna i unutrasnja kontura (kao V20 i zadatak vikendice)
const OSNOVA = [...pravougaonik(0, 0, 800, 500), ...pravougaonik(25, 25, 775, 475)];

test('jezgro: zid izmedju dve konture, soba, ostrvo, T spoj, prepusti, deljena stranica, otvorena oblast', () => {
  let g = SR.granicaOdTacke(OSNOVA, { x: 10, y: 250 });
  assert.equal(g.petlje.length, 2);
  assert.equal(Math.round(g.povrsina), 800 * 500 - 750 * 450);
  g = SR.granicaOdTacke(OSNOVA, { x: 400, y: 250 });
  assert.equal(g.petlje.length, 1);
  assert.equal(Math.round(g.povrsina), 750 * 450);
  const stub = [...OSNOVA, { type: 'CIRCLE', center: { x: 400, y: 250 }, r: 30 }];
  g = SR.granicaOdTacke(stub, { x: 100, y: 250 });
  assert.equal(g.petlje.length, 2, 'stub je ostrvo');
  assert.ok(Math.abs(g.povrsina - (750 * 450 - Math.PI * 900)) / (Math.PI * 900) < 0.002);
  g = SR.granicaOdTacke([...pravougaonik(0, 0, 800, 500), L(300, 0, 300, 500)], { x: 600, y: 200 });
  assert.equal(Math.round(g.povrsina), 500 * 500, 'pregrada deli sobu');
  g = SR.granicaOdTacke([L(-10, 0, 110, 0), L(100, -10, 100, 110), L(110, 100, -10, 100), L(0, 110, 0, -10)], { x: 50, y: 50 });
  assert.equal(Math.round(g.povrsina), 10000, 'linije sa prepustima preko uglova');
  g = SR.granicaOdTacke([...pravougaonik(0, 0, 100, 100), ...pravougaonik(100, 0, 250, 100)], { x: 200, y: 50 });
  assert.equal(Math.round(g.povrsina), 15000, 'deljena stranica');
  g = SR.granicaOdTacke([L(0, 0, 100, 0), L(100, 0, 100, 100), L(100, 100, 0, 100), L(0, 100, 0, 5)], { x: 50, y: 50 });
  assert.ok(g.greska && /nije zatvorena/.test(g.greska), 'procep od 5 nije zatvorena oblast');
  g = SR.granicaOdTacke(OSNOVA, { x: -50, y: 250 });
  assert.ok(g.greska, 'tacka van crteza');
});

test('jezgro: uzorak ANSI31 na 3,175 × skala, ANSI37 dvostruko, pregust uzorak se odbija, trapezi pokrivaju povrsinu', () => {
  const kv = [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]];
  const a31 = SR.linijeUzorka({ obrazac: 'ANSI31', skala: 1, ugao: 0, petlje: kv }).duzi;
  // linije pod 45° na razmaku 3,175: dijagonala kvadrata 100√2 / 3,175 ≈ 44,5 linija
  assert.ok(a31.length >= 44 && a31.length <= 46, String(a31.length));
  for (const [a, b] of a31) assert.ok(Math.abs(Math.atan2(b.y - a.y, b.x - a.x) - Math.PI / 4) < 1e-9 || Math.abs(Math.atan2(a.y - b.y, a.x - b.x) - Math.PI / 4) < 1e-9);
  const a37 = SR.linijeUzorka({ obrazac: 'ANSI37', skala: 1, ugao: 0, petlje: kv }).duzi;
  assert.ok(Math.abs(a37.length - 2 * a31.length) <= 2);
  const s10 = SR.linijeUzorka({ obrazac: 'ANSI31', skala: 10, ugao: 0, petlje: kv }).duzi;
  assert.ok(s10.length >= 4 && s10.length <= 5);
  assert.ok(SR.linijeUzorka({ obrazac: 'ANSI31', skala: 1e-4, ugao: 0, petlje: kv }).greska);
  const g = SR.granicaOdTacke([...OSNOVA, { type: 'CIRCLE', center: { x: 400, y: 250 }, r: 30 }], { x: 100, y: 250 });
  const A = SR.trapezi(g.petlje).reduce((s, q) => s + (((q[1].x - q[0].x) + (q[2].x - q[3].x)) / 2) * (q[3].y - q[0].y), 0);
  assert.ok(Math.abs(A - g.povrsina) < 1e-6 * g.povrsina, `${A} ${g.povrsina}`);
});

test('HATCH u studiju: klik u zid, povrsina u m², sloj SRAFURA, opcije Puna/Skala/Ugao, jedan UNDO', () => {
  const { S, M, radi, poruke } = studio(OSNOVA);
  radi('H');
  assert.equal(S.kom.ime, 'HATCH');
  assert.match(M.upit()[0] || S.kom && KOM.KOMANDE.HATCH.upit(S.kom)[0], /Klikni unutar zatvorene oblasti \(ANSI31, skala 10/);
  radi('SOLID', [10, 250]);
  let h = srafure(S);
  assert.equal(h.length, 1);
  assert.equal(h[0].layer, 'SRAFURA');
  assert.equal(h[0].obrazac, 'SOLID');
  assert.equal(Math.round(h[0].povrsina), 62500);
  assert.ok(poruke.some((t) => /površina 6,25 m²; spoljna kontura 40,00 m² \(bez 1 ostrva\)/.test(t)), poruke.join(' | '));
  radi('ANSI31', 'S', '20', 'A', '90', [400, 250]);
  h = srafure(S);
  assert.equal(h.length, 2);
  assert.equal(h[1].skala, 20);
  assert.ok(Math.abs(h[1].ugao - Math.PI / 2) < 1e-9);
  assert.ok(poruke.some((t) => /površina 33,75 m²/.test(t)));
  radi([-100, 250]);
  assert.ok(poruke.some((t) => /nije zatvorena/.test(t)));
  assert.equal(srafure(S).length, 2);
  radi('');
  assert.equal(S.kom, null);
  assert.deepEqual(S.poslednjaSrafura, { obrazac: 'ANSI31', skala: 20, ugao: 90 });
  radi('U');
  assert.equal(srafure(S).length, 1, 'UNDO vraca jednu srafuru');
});

test('HATCH Objekat: krug i zatvorena polilinija; otvoren objekat se odbija', () => {
  const { S, radi, poruke } = studio([{ type: 'CIRCLE', center: { x: 0, y: 0 }, r: 100, layer: 'VIDLJIVE' },
    { type: 'LWPOLYLINE', closed: true, vertices: [{ x: 300, y: 0 }, { x: 500, y: 0 }, { x: 500, y: 100 }, { x: 300, y: 100 }], layer: 'VIDLJIVE' },
    L(600, 0, 700, 0)], 'mm');
  radi('HATCH', 'O', [100, 0], [500, 50], [650, 0]);
  const h = srafure(S);
  assert.equal(h.length, 2);
  assert.ok(Math.abs(h[0].povrsina - Math.PI * 1e4) / (Math.PI * 1e4) < 0.002);
  assert.equal(h[1].povrsina, 20000);
  assert.ok(poruke.some((t) => /nije zatvoren/.test(t)));
});

test('srafura kao objekat: izbor klikom, MOVE i ROTATE preko preslikaj, ERASE; OFFSET i TRIM je ne biraju', () => {
  const { S, M, radi, poruke } = studio(OSNOVA);
  radi('H', 'SOLID', [400, 250], '');
  const h = srafure(S)[0];
  // klik unutar sobe daleko od linija bira srafuru; klik na zid (u toleranciji) bira liniju
  assert.equal(M.najblizi ? M.najblizi({ x: 400, y: 250 }).id : null, h.id);
  assert.notEqual(M.najblizi({ x: 25.5, y: 250 }).type, 'HATCH');
  const pom = DOC.preslikaj(h, [1, 0, 0, 1, 100, 50]);
  assert.equal(pom.petlje[0][0].x, h.petlje[0][0].x + 100);
  assert.equal(Math.round(pom.povrsina), Math.round(h.povrsina));
  // prozor: cela srafura u prozoru
  assert.ok(DOC.uProzoru(h, { x: -1, y: -1 }, { x: 801, y: 501 }, false));
  assert.ok(!DOC.uProzoru(h, { x: -1, y: -1 }, { x: 300, y: 501 }, false));
  assert.ok(DOC.uProzoru(h, { x: 300, y: 501 }, { x: -1, y: -1 }, true));
  radi('O', '10', [400, 250]);
  assert.ok(poruke.some((t) => /OFFSET radi sa linijama/.test(t)));
  M.prekini();
  const pre = S.ent.length;
  radi('TR', [400, 250]); M.prekini();
  assert.equal(srafure(S).length, 1, 'TRIM ne odseca srafuru');
  assert.ok(S.ent.length >= pre - 1);
  radi('E', [400, 250], '');
  assert.equal(srafure(S).length, 0, 'ERASE brise srafuru');
});

test('Štampa: A3 297 × 420, isti okvir i zaglavlje, @page A3; srafura na listu (SOLID crno, uzorak 0,18)', () => {
  assert.deepEqual(ST.papirZa('uspravno', 'A3'), { sirina: 297, visina: 420 });
  assert.deepEqual(ST.papirZa('polozeno', 'A3'), { sirina: 420, visina: 297 });
  assert.deepEqual(ST.papirZa('uspravno', 'nepoznat'), { sirina: 210, visina: 297 });
  assert.match(ST.stilStrane('polozeno', 'A3'), /size: A3 landscape/);
  assert.match(ST.stilStrane('uspravno'), /size: A4 portrait/);
  const z4 = ST.mestoZaglavlja('polozeno', 4, 'A4'), z3 = ST.mestoZaglavlja('polozeno', 4, 'A3');
  assert.equal(z3.sirina, z4.sirina);
  assert.equal(z3.x1, 420 - ST.OKVIR.desno);
  assert.equal(z3.y1, 297 - ST.OKVIR.dole - ST.TRAKA);
  // tri varijante osnove oko 40 m² (7 × 5,7 m) jedna do druge sa 1 m razmaka: 23 m → na A4 i A3 polozeno 1:100
  const tri = [0, 1, 2].flatMap((i) => pravougaonik(i * 800, 0, i * 800 + 700, 570));
  const ob = ST.obuhvat(tri);
  assert.deepEqual(ST.predlog(ob, 'cm', true, 'A4'), { orijentacija: 'polozeno', n: 100 });
  assert.deepEqual(ST.predlog(ob, 'cm', true, 'A3'), { orijentacija: 'polozeno', n: 100 });
  assert.ok(ST.staje(ST.obuhvat(pravougaonik(0, 0, 1400, 500)), 'cm', 50, 'polozeno', true, 'A3'));
  assert.ok(!ST.staje(ST.obuhvat(pravougaonik(0, 0, 1400, 500)), 'cm', 50, 'polozeno', true, 'A4'));
  const ent = [...OSNOVA];
  const g = SR.granicaOdTacke(OSNOVA, { x: 10, y: 250 });
  ent.push({ type: 'HATCH', obrazac: 'SOLID', skala: 10, ugao: 0, petlje: g.petlje, layer: 'SRAFURA' });
  const g2 = SR.granicaOdTacke(OSNOVA, { x: 400, y: 250 });
  ent.push({ type: 'HATCH', obrazac: 'ANSI31', skala: 10, ugao: 0, petlje: g2.petlje, layer: 'SRAFURA' });
  const l = ST.list({ ent, zaglavlje: true, jedinica: 'cm', n: 50, orijentacija: 'polozeno', format: 'A3' });
  assert.equal(l.format, 'A3');
  assert.match(l.svg, /width="420mm" height="297mm" viewBox="0 0 420 297"/);
  assert.match(l.svg, /data-format="A3"/);
  assert.match(l.svg, />A3 · Razmera 1:50/);
  assert.match(l.svg, /<g class="sloj-srafura" stroke-width="0.18">/);
  assert.match(l.svg, /fill="#000" fill-rule="evenodd"/);
  assert.equal(l.mera.sirina, 160);
  // A4 bez formata ostaje kao pre
  const a4 = ST.list({ ent: OSNOVA, zaglavlje: true, jedinica: 'cm', n: 50, orijentacija: 'polozeno' });
  assert.match(a4.svg, /width="297mm" height="210mm"/);
  assert.match(a4.svg, />A4 · Razmera 1:50/);
});

test('DXF: srafura razlozena na sloju SRAFURA (SOLID trapezi, ANSI31 linije); crtez bez srafure bajt-isti', () => {
  const g = SR.granicaOdTacke(OSNOVA, { x: 10, y: 250 }), g2 = SR.granicaOdTacke(OSNOVA, { x: 400, y: 250 });
  const sa = [...saId(OSNOVA), { id: 'H1', type: 'HATCH', obrazac: 'SOLID', skala: 10, ugao: 0, petlje: g.petlje, layer: 'SRAFURA' },
    { id: 'H2', type: 'HATCH', obrazac: 'ANSI31', skala: 10, ugao: 0, petlje: g2.petlje, layer: 'SRAFURA' }];
  const bez = C.dxfCrteza({ ent: saId(OSNOVA), indeks: 'primer', vezba: 'SLOBODNO-CM', jedinice: 'cm', razmeraZaglavlja: 10 });
  const t = C.dxfCrteza({ ent: sa, indeks: 'primer', vezba: 'SLOBODNO-CM', jedinice: 'cm', razmeraZaglavlja: 10 });
  const d = DXF.parseDxfDoc ? DXF.parseDxfDoc(t) : null;
  assert.match(t, /\n0\nSOLID\n8\nSRAFURA\n/);
  assert.match(t, /\n2\nSRAFURA\n/);
  const linijeSrafure = (t.match(/\n0\nLINE\n8\nSRAFURA\n/g) || []).length;
  assert.equal(linijeSrafure, SR.linijeUzorka(sa[sa.length - 1]).duzi.length);
  const solidi = (t.match(/\n0\nSOLID\n/g) || []).length;
  assert.equal(solidi, SR.trapezi(g.petlje).length);
  assert.ok(!/SRAFURA/.test(bez));
  assert.equal(C.dxfCrteza({ ent: saId(OSNOVA), indeks: 'primer', vezba: 'SLOBODNO-CM', jedinice: 'cm', razmeraZaglavlja: 10 }).length, bez.length);
  if (d) assert.ok(d);
  assert.equal(C.zaIzlaz(sa).filter((e) => e.type === 'HATCH').length, 2);
});

test('jezik: HATCH ima AutoCAD naziv (Hatch) i engleske upite', () => {
  assert.deepEqual(J.ALATI.HATCH, ['Hatch', 'HATCH']);
  assert.equal(J.upitEn('HATCH', 'Klikni unutar zatvorene oblasti (ANSI31, skala 10, ugao 0°) ↵ kraj', [['Puna', 'SOLID'], ['Skala', 'S'], ['Objekat', 'O']]), 'Pick internal point or [Solid/Scale/Select objects]');
  assert.equal(J.upitEn('HATCH', 'Skala uzorka <10>', []), 'Specify a scale for the pattern <10>');
  assert.equal(J.upitEn('HATCH', 'Ugao uzorka <0>', []), 'Specify an angle for the pattern <0>');
});

// ------------------------------------------------------------ V21: zadatak bez automatske ocene, predaja crteza ili fajla iz svog CAD-a
const SLB = require('../katalog/slobodno');
const fs = require('fs'), path = require('path');
const procitaj = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n');

test('V21: Semirov zadatak (mejl 11.12, ispravka 12.12: A3, tri varijante, 40 m² unutrašnjeg prostora, trem i terasa po izboru, rok 14.12. u ponoć), cm, predaje se bez ocene', () => {
  const v = SLB.nadjiSlobodan('v21');
  assert.ok(v && v.predaja && v.slobodan && v.jedinica === 'cm');
  assert.ok(SLB.jeZadatakBezOcene('V21') && !SLB.jeZadatakBezOcene('SLOBODNO-CM') && !SLB.jeZadatakBezOcene('V20'));
  assert.equal(v.list, 'A3'); assert.ok(!v.cilj.includes('A4'), 'cilj ne sme da pominje A4');
  for (const deo of ['A3', 'tri varijante osnove vikendice', 'tri idejna rešenja pre razrade', '40 m² unutrašnjeg prostora', 'trem, terasa i slično mogu se dodati po slobodnom izboru', 'Lokaciju biraš sam', 'do ponedeljka 14.12.2026. u ponoć', 'koristi što više alata', '1:100']) assert.ok(v.cilj.includes(deo), deo);
  // F74: stari tekst (bez terasa i tremova) je zamenjen Semirovim mejlom i ne sme da se vrati
  assert.ok(!/bez terasa/.test(v.cilj), 'stari tekst: bez terasa');
  assert.ok(v.naziv.startsWith('Zadatak 1 · Vikendica'), v.naziv);
  assert.ok(v.komande.includes('HATCH') && v.komande.includes('TEXT'));
});

test('V21 crtez iz Studija: .cadpack bez ocene, srafura u DXF-u (ne kvari brojanje linija), povrsine u manifestu, proveri prolazi', () => {
  const ent = saId(OSNOVA);
  const g = SR.granicaOdTacke(OSNOVA, { x: 10, y: 250 });
  ent.push({ id: 'H1', type: 'HATCH', obrazac: 'ANSI31', skala: 10, ugao: 0, petlje: g.petlje, layer: 'SRAFURA' });
  const p = C.sastavi({ indeks: '125/26', vezba: 'V21', ime: 'Ana Anić', ent, dnevnik: '' });
  const m = p.paket.manifest;
  assert.equal(p.ime, 'cadlab-125_26-V21.cadpack');
  assert.equal(m.vezba, 'V21'); assert.equal(m.ocena_studija, null); assert.equal(m.bez_ocene, true);
  assert.deepEqual(m.sadrzaj, { linija: 8, srafura: 1, srafure_m2: [6.25], spoljne_konture_m2: [40] });
  assert.match(p.paket.delovi['crtez.dxf'], /\n8\nSRAFURA\n/);
  const r = C.proveri(p.tekst);
  assert.ok(r.ispravan, r.greske.join('; '));
  assert.equal(r.bez_ocene, true); assert.equal(r.ocena, null);
  // ista srafura u ocenjenoj vezbi ne sme da pokvari poredjenje DXF i crtez.json (linije srafure nisu crtez)
  const v20 = C.sastavi({ indeks: '125/26', vezba: 'V20', ent, dnevnik: '' });
  assert.match(v20.paket.delovi['crtez.dxf'], /\n8\nSRAFURA\n/);
  assert.ok(!C.proveri(v20.tekst).greske.some((x) => /DXF ima/.test(x)), C.proveri(v20.tekst).greske.join('; '));
});

test('V21 prilog: PDF/DWG/DXF prepoznat po sadrzaju, otisak fajla, granica velicine, izmena posle pakovanja pada', () => {
  const pdf = new Uint8Array(Buffer.from('%PDF-1.7\n' + 'x'.repeat(3000)));
  const p = C.sastavi({ indeks: '126/26', vezba: 'V21', prilog: { ime: 'C:\\fakepath\\Vikendica 3 varijante.pdf', bajtovi: pdf } });
  const m = p.paket.manifest;
  assert.equal(p.ime, 'cadlab-126_26-V21-pdf.cadpack');
  assert.deepEqual(Object.keys(p.paket.delovi), ['prilog.b64']);
  assert.equal(m.prilog.ime, 'Vikendica 3 varijante.pdf');
  assert.equal(m.prilog.sha256, require('crypto').createHash('sha256').update(pdf).digest('hex'));
  const r = C.proveri(p.tekst);
  assert.ok(r.ispravan, r.greske.join('; '));
  assert.ok(Buffer.from(r.bajtoviPriloga).equals(Buffer.from(pdf)));
  assert.ok(C.proveriPrilog('a.dwg', new Uint8Array(Buffer.from('AC1032\0\0\0'))).ok);
  assert.ok(C.proveriPrilog('a.dxf', new Uint8Array(Buffer.from('  0\nSECTION\n  2\nHEADER\n'))).ok);
  assert.ok(!C.proveriPrilog('a.png', pdf).ok);
  assert.match(C.proveriPrilog('a.pdf', new Uint8Array(Buffer.from('nije pdf'))).poruka, /nema sadržaj PDF/);
  assert.match(C.proveriPrilog('a.pdf', new Uint8Array(C.MAKS_PRILOG + 1)).poruka, /prima se do/);
  assert.throws(() => C.sastavi({ indeks: '1/26', vezba: 'V21', prilog: { ime: 'a.dwg', bajtovi: new Uint8Array(Buffer.from('%PDF-1.4')) } }), /DWG/);
  const pk = JSON.parse(p.tekst); pk.delovi['prilog.b64'] = Buffer.from('%PDF-1.7\nizmenjeno').toString('base64');
  const lose = C.proveri(pk);
  assert.ok(!lose.ispravan && lose.greske.some((x) => /SHA-256 fajla/.test(x)));
  // najveci prilog staje u granicu servera Urbanog zurnala (MAKS_CADPACK = 4 MB), sa rezervom za manifest
  const velik = new Uint8Array(C.MAKS_PRILOG); velik.set(Buffer.from('%PDF-1.4\n'));
  assert.ok(Buffer.byteLength(C.sastavi({ indeks: '126/26', vezba: 'V21', prilog: { ime: 'max.pdf', bajtovi: velik } }).tekst) < 4 * 1024 * 1024 - 4096);
});

test('V21 u Studiju: izbor zadatka, blok za fajl iz svog CAD-a u Predaji, slanje istim putem (bez promene servera)', () => {
  const html = procitaj('studio/index.html'), app = procitaj('studio/app.js');
  assert.match(html, /<div id="prilogBlok" class="prilog-blok" hidden>/);
  // F84: bez accept (iPhone je skrivao, Mac posivio .bmp bez objasnjenja); vrstu proverava proveriIzborPriloga pri izboru
  assert.match(html, /<input type="file" id="prilogFajl">/);
  assert.match(html, /<button id="posaljiPrilog" class="dugme">Pošalji fajl profesoru<\/button>/);
  assert.match(html, /data-format="A3"/);
  assert.match(app, /const SVE = \[\.\.\.VEZBE, \.\.\.SLB\.SLOBODNI, \.\.\.SLB\.ZADACI\];/);
  assert.match(app, /SL\.posalji\(fetchStudija, await adresaPredaje\(\), pr\.token, p\.tekst\)[\s\S]*prilog: pm\.ime/);
});
