'use strict';
/**
 * cad-lab / tests / kota-studio.test.js
 * F10: linearna kota (DIMLINEAR) u studiju: geometrija (core/kota.js), komanda (studio/komande.js),
 * izbor i preslikavanje (core/doc.js), ocena kota u studiju i u .cadpack (predaja/cadpack.js -> predaja/kote.js).
 * V01 za indeks "primer": a=50, b=35, c=40; nacrt (0,0) 50x40, tlocrt (0,-55) 50x35, bokocrt (70,0) 35x40.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const KOTA = require('../core/kota');
const DOC = require('../core/doc');
const { Afino } = require('../core/geom');
const KOM = require('../studio/komande');
const C = require('../predaja/cadpack');
const A = require('../predaja/acad');
const KUR = require('../katalog/kurikulum');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

function resenje(vezbaId, indeks) {
  const v = VEZBE.find((x) => x.id === vezbaId);
  const T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, indeks)));
  const ent = [];
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) {
    const o = T.raspored[p];
    for (const tip of ['vidljive', 'nevidljive']) for (const s of T.pogledi[p][tip]) {
      ent.push({ id: 'E' + ent.length, type: 'LINE', p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y }, layer: tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE', pogled: p });
    }
  }
  return ent;
}

function studio(ent = []) {
  const S = { ent: ent.slice(), undo: [], nextId: 1000, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: { x: 0, y: 0 }, ortho: false, kom: null };
  const trag = { dnevnik: [], poruke: [] };
  const M = KOM.motor(S, {
    zapisi: (ev, d) => trag.dnevnik.push({ ev, ...d }), poruka: (t) => trag.poruke.push(t),
    sacuvaj: () => {}, zum: () => {}, tolerancija: () => 1,
  });
  const kucaj = (...redovi) => redovi.forEach((r) => M.predaj(r));
  return { S, M, trag, kucaj };
}
const kote = (S) => S.ent.filter((e) => e.type === 'DIMENSION');

test('kota: pravac kao u AutoCAD-u (iznad/ispod = horizontalna, levo/desno = vertikalna) i mera iz tacaka', () => {
  const a = { x: 0, y: 0 }, b = { x: 50, y: 40 };
  const h = KOTA.linearna(a, b, { x: 25, y: 60 });
  assert.equal(h.kota.ugao, KOTA.HOR); assert.equal(KOTA.mera(h), 50); assert.deepEqual(h.p1, { x: 50, y: 60 });
  const v = KOTA.linearna(a, b, { x: 70, y: 20 });
  assert.equal(v.kota.ugao, KOTA.VER); assert.equal(KOTA.mera(v), 40); assert.deepEqual(v.p1, { x: 70, y: 40 });
  assert.equal(KOTA.mera(KOTA.linearna(a, b, { x: 70, y: 20 }, 'H')), 50, 'Hor nadjacava polozaj');
  assert.equal(KOTA.mera(KOTA.linearna(a, b, { x: 25, y: 60 }, 'V')), 40, 'Ver nadjacava polozaj');
  assert.equal(KOTA.format(12.5), '12,5'); assert.equal(KOTA.format(40), '40'); assert.equal(KOTA.format(1 / 3), '0,33');
});

test('kota: crtez ISO-25 (pomocne linije sa odmakom i prepustom, dve strelice, tekst iznad linije, vertikalan tekst citljiv zdesna)', () => {
  const e = KOTA.linearna({ x: 0, y: 40 }, { x: 50, y: 40 }, { x: 25, y: 50 });
  const c = KOTA.crtez(e);
  assert.equal(c.duzi.length, 3);
  assert.deepEqual(c.duzi[0], [{ x: 0, y: 40.625 }, { x: 0, y: 51.25 }]);
  assert.deepEqual(c.duzi[2], [{ x: 0, y: 50 }, { x: 50, y: 50 }]);
  assert.equal(c.strelice.length, 2);
  assert.deepEqual(c.strelice[0][0], { x: 0, y: 50 }); assert.equal(c.strelice[0][1].x, 2.5);
  assert.equal(c.tekst.s, '50'); assert.equal(c.tekst.p.y, 50.625); assert.equal(c.tekst.ugao, 0);
  const v = KOTA.crtez(KOTA.linearna({ x: 50, y: 0 }, { x: 50, y: 40 }, { x: 60, y: 20 }));
  assert.ok(Math.abs(v.tekst.ugao - Math.PI / 2) < 1e-12); assert.ok(v.tekst.p.x < 60, 'tekst vertikalne kote je levo od linije (iznad kad se cita zdesna)');
  assert.equal(KOTA.tekstKote({ ...e, text: '(<>)' }), '(50)');
  assert.equal(KOTA.tekstKote({ ...e, text: '45' }), '45');
});

test('DIMLINEAR: tri tacke daju kotu na sloju KOTE; Hor/Ver i Tekst; nulta kota se odbija; Enter u tekstu vraca meru', () => {
  const { S, kucaj, trag } = studio(resenje('V01', 'primer'));
  kucaj('DLI', '0,40', '50,40', '25,50');
  assert.equal(S.kom, null, 'komanda se zavrsava posle jedne kote');
  const [k] = kote(S);
  assert.equal(k.layer, KOM.SLOJ_KOTA); assert.equal(k.pogled, 'nacrt'); assert.equal(KOTA.mera(k), 50);
  assert.ok(trag.poruke.includes('Kota = 50'));
  assert.ok(trag.dnevnik.some((d) => d.ev === 'kota' && d.mera === 50 && d.ugao === 0));
  kucaj('DIMLINEAR', '50,0', '50,40', 'H', '60,20');
  assert.ok(trag.poruke.some((p) => /kota bi bila 0/.test(p)), 'Hor za vertikalnu ivicu je 0 i odbija se');
  assert.equal(kote(S).length, 1); assert.equal(S.kom.ime, 'DIMLINEAR', 'komanda ceka drugi polozaj');
  kucaj('V', '60,20');
  assert.equal(kote(S).length, 2); assert.equal(KOTA.mera(kote(S)[1]), 40);
  kucaj('DLI', '0,0', '0,40', 'T', '45', '-10,20');
  assert.equal(kote(S)[2].text, '45');
  kucaj('DLI', '0,0', '0,40', 'T', '', '-20,20');
  assert.equal(kote(S)[3].text, '', 'Enter na upitu teksta zadrzava izmerenu meru');
  kucaj('U');
  assert.equal(kote(S).length, 3, 'UNDO uklanja kotu');
});

test('kota u crtezu: bira se klikom i prozorom, MOVE i ROTATE zadrzavaju meru, OSNAP je ne hvata', () => {
  const { S, M, kucaj } = studio();
  kucaj('DLI', '0,0', '40,0', '20,-10');
  const id = kote(S)[0].id;
  const r = DOC.preslikaj(kote(S)[0], Afino.rotacija(Math.PI / 2, { x: 0, y: 0 }));
  assert.equal(r.kota.ugao, KOTA.VER); assert.ok(Math.abs(KOTA.mera(r) - 40) < 1e-9);
  const r2 = DOC.preslikaj(kote(S)[0], Afino.rotacija(-Math.PI / 2, { x: 0, y: 0 }));
  assert.equal(r2.kota.ugao, KOTA.VER, 'pravac kote nema smer: -90 stepeni se upisuje kao 90 (kao u AutoCAD DXF-u)');
  assert.equal(DOC.preslikaj(r2, Afino.rotacija(Math.PI / 2, { x: 0, y: 0 })).kota.ugao, KOTA.HOR, '180 stepeni se upisuje kao 0');
  kucaj('M'); M.tacka({ x: 20, y: -10 }); kucaj(''); kucaj('0,0', '5,5');
  const k = S.ent.find((e) => e.id === id);
  assert.deepEqual(k.kota.d13, { x: 5, y: 5 }); assert.equal(KOTA.mera(k), 40);
  assert.equal(DOC.uProzoru(k, { x: -10, y: -20 }, { x: 60, y: 10 }, false), true);
  assert.equal(DOC.uProzoru(k, { x: 20, y: -20 }, { x: 30, y: -2 }, true), true, 'prozor presecanja hvata kotnu liniju');
  const SN = require('../core/snaps');
  assert.deepEqual(SN.snapCandidates([k], { p: { x: 25, y: -5 }, grid: false }).map((c) => c.kind), [], 'kota nije OSNAP cilj (kotira se kontura, ne kota)');
  kucaj('E'); M.tacka({ x: 25, y: -5 }); kucaj('');
  assert.equal(kote(S).length, 0, 'ERASE klikom na kotnu liniju');
});

test('ocena kota u studiju: vezane gabaritne kote = 100; kota u vazduhu i prepisan tekst obaraju ocenu', () => {
  const { S, kucaj } = studio(resenje('V01', 'primer'));
  kucaj('DLI', '0,40', '50,40', '25,50');           // sirina 50 (nacrt)
  kucaj('DLI', '50,0', '50,40', '60,20');           // visina 40 (nacrt)
  kucaj('DLI', '0,-55', '0,-20', '-10,-40');        // dubina 35 (tlocrt)
  let o = C.oceniKoteStudija(S.ent, 'V01', 'primer');
  assert.equal(o.poeni, 100); assert.equal(o.kota, 3); assert.deepEqual(o.greske, []);
  kucaj('DLI', '100,100', '130,100', '115,110');    // u vazduhu
  kucaj('DLI', '0,0', '50,0', 'T', '45', '25,-8'); // 50 prepisano u 45
  o = C.oceniKoteStudija(S.ent, 'V01', 'primer');
  assert.equal(o.poeni, 60);   // 3 / (3 + 1 + 1)
  assert.ok(o.greske.some((g) => /kota 30 .*nije vezana/.test(g)));
  assert.ok(o.greske.some((g) => /prepisan tekst "45"/.test(g)));
  assert.equal(C.oceniKoteStudija(resenje('V01', 'primer'), 'V01', 'primer'), null, 'bez kota: nema ocene kota (studio jos nema R i Ø kotu, pa kote u studiju nisu obavezne)');
});

test('.cadpack: kote idu u crtez.json i manifest; proveri ih ponovo ocenjuje; paket bez kota je isti kao pre', () => {
  const lin = resenje('V01', 'primer');
  const bez = C.sastavi({ indeks: '2024/0123', vezba: 'V01', ent: lin, dnevnik: '', kreirano: '2026-12-03T10:00:00.000Z' });
  assert.equal('kote' in bez.paket.manifest.ocena_studija, false);
  assert.ok(!/DIMENSION/.test(bez.paket.delovi['crtez.json']));
  const r2 = C.proveri(bez.tekst);
  assert.equal(r2.kote, null); assert.ok(r2.ispravan, r2.greske.join('; '));

  const ind = '2024/0123', oc = C.ocekivanoZa('V01', ind), E = P.opseg(oc.telo), t = oc.raspored.tlocrt;
  const { S, kucaj } = studio(resenje('V01', ind));
  kucaj('DLI', `0,${E.z}`, `${E.x},${E.z}`, `${E.x / 2},${E.z + 10}`);
  kucaj('DLI', `${E.x},0`, `${E.x},${E.z}`, `${E.x + 10},${E.z / 2}`);
  kucaj('DLI', `0,${t.y}`, `0,${t.y + E.y}`, `-10,${t.y + E.y / 2}`);
  const sa = C.sastavi({ indeks: ind, vezba: 'V01', ent: S.ent, dnevnik: '', kreirano: '2026-12-03T10:00:00.000Z' });
  assert.deepEqual(sa.paket.manifest.ocena_studija.kote, { poeni: 100, kota: 3 });
  assert.equal(sa.paket.manifest.ocena_studija.poeni, 100, 'kote ne menjaju ocenu crteza');
  const r = C.proveri(sa.tekst);
  assert.ok(r.ispravan, r.greske.join('; '));
  assert.equal(r.kote.poeni, 100);
  assert.equal(r.koteDxf, 3, 'od F11 crtez.dxf nosi iste kote (tests/kota-dxf.test.js)');
  assert.ok(!r.upozorenja.some((u) => /ne nosi kote/.test(u)), r.upozorenja.join('; '));
  // prepravljen paket: kota pomerena u vazduh, manifest i hesevi ponovo sracunati -> ponovna ocena hvata razliku
  const pk = JSON.parse(sa.tekst);
  const cj = JSON.parse(pk.delovi['crtez.json']);
  cj.entiteti.find((e) => e.type === 'DIMENSION').kota.d13.y += 3;
  pk.delovi['crtez.json'] = JSON.stringify(cj);
  const d = pk.manifest.delovi.find((x) => x.ime === 'crtez.json');
  d.sha256 = C.sha256(pk.delovi['crtez.json']); d.bajtova = C.utf8(pk.delovi['crtez.json']).length;
  pk.manifest_sha256 = C.sha256(C.kanonski(pk.manifest));
  const r3 = C.proveri(JSON.stringify(pk));
  assert.equal(r3.ispravan, false);
  assert.ok(r3.greske.some((g) => /upisane kote 100 poena \(3 kota\) != ponovo izracunato/.test(g)), r3.greske.join('; '));
});

test('kurikulum: DIMLINEAR se uvodi u studiju u 4. nedelji; .dxf iz AutoCAD-a i dalje trazi kote od te nedelje', () => {
  assert.equal(KUR.nedeljaKomande('DIMLINEAR'), 4);
  assert.equal(C.NEDELJA_KOTA, 4);
  assert.equal(A.NEDELJA_KOTA, 4, 'premestanje DIMLINEAR iz "samo AutoCAD" ne sme da ugasi obavezne kote u DXF predaji');
});

test('Ø linearnom kotom: "%%c<>" (izmerena mera sa znakom precnika) ispunjava Ø rupe; prikazuje se kao Ø15', () => {
  const ind = '2024/0123', oc = C.ocekivanoZa('V13', ind), E = P.opseg(oc.telo), t = oc.raspored.tlocrt;
  const ent = resenje('V13', ind);
  for (const l of oc.pogledi.tlocrt.lukovi.vidljive) ent.push({ type: 'CIRCLE', center: { x: l.cx + t.x, y: l.cy + t.y }, r: l.r, layer: 'VIDLJIVE', pogled: 'tlocrt' });
  const [x1, x2] = oc.pogledi.nacrt.nevidljive.map((s) => s.x1).sort((a, b) => a - b);
  const { S, kucaj } = studio(ent);
  kucaj('DLI', `0,${E.z}`, `${E.x},${E.z}`, `10,${E.z + 10}`);
  kucaj('DLI', `${E.x},0`, `${E.x},${E.z}`, `${E.x + 10},5`);
  kucaj('DLI', `0,${t.y}`, `0,${t.y + E.y}`, `-10,${t.y + 5}`);
  kucaj('DLI', `${x1},0`, `${x2},0`, 'T', '%%c<>', `${(x1 + x2) / 2},-8`);
  const fi = kote(S)[3];
  assert.equal(KOTA.tekstKote(fi), 'Ø' + KOTA.format(x2 - x1));
  const o = C.oceniKoteStudija(S.ent, 'V13', ind);
  assert.equal(o.poeni, 100, o.greske.join('; '));
  fi.text = '';
  assert.ok(C.oceniKoteStudija(S.ent, 'V13', ind).greske.some((g) => /nedostaje kota: Ø/.test(g)), 'bez znaka precnika to je samo linearna mera');
});
