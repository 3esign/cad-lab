'use strict';
/**
 * cad-lab / tests / kota-radijalna.test.js
 * F13: kota precnika (DIMDIAMETER, vrsta 3) i poluprecnika (DIMRADIUS, vrsta 4) u studiju:
 * geometrija (core/kota.js), komanda (studio/komande.js), preslikavanje (core/doc.js), DXF (core/dxf.js, oblik kao
 * AutoCAD 2025 v16_kote_R12.dxf: 70 = vrsta + 128, 15, 40 = 0), ocena u .cadpack i kao AutoCAD predaja.
 * V16 za indeks IND: ploca 80 x 70 x 10, rupe Ø10 u (8,8) (72,8) (8,62) (72,62), uglovi R8; tlocrt na (0,-90).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const KOTA = require('../core/kota');
const DOC = require('../core/doc');
const DXF = require('../core/dxf');
const { Afino } = require('../core/geom');
const KOM = require('../studio/komande');
const C = require('../predaja/cadpack');
const A = require('../predaja/acad');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

const IND = 'primer', KRE = '2026-12-04T10:00:00.000Z';
const blizu = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const rast = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Resenje vezbe kao objekti studija: linije, krugovi i lukovi (zaobljenja) iz tri projekcije. */
function resenje(vezbaId, indeks) {
  const v = VEZBE.find((x) => x.id === vezbaId);
  const T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, indeks)));
  const ent = [];
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) {
    const o = T.raspored[p];
    for (const tip of ['vidljive', 'nevidljive']) {
      const sloj = tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE';
      for (const s of T.pogledi[p][tip]) ent.push({ id: 'E' + ent.length, type: 'LINE', p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y }, layer: sloj, pogled: p });
      for (const l of (T.pogledi[p].lukovi || {})[tip] || []) {
        const c = { id: 'E' + ent.length, center: { x: l.cx + o.x, y: l.cy + o.y }, r: l.r, layer: sloj, pogled: p };
        ent.push(l.a == null ? { ...c, type: 'CIRCLE' } : { ...c, type: 'ARC', startAngle: l.a, endAngle: l.b });
      }
    }
  }
  return ent;
}

function studio(ent) {
  const S = { ent: ent.slice(), undo: [], nextId: 1000, sloj: 'VIDLJIVE', pogled: 'tlocrt', kursor: { x: 0, y: 0 }, ortho: false, kom: null };
  const trag = { dnevnik: [], poruke: [] };
  const M = KOM.motor(S, { zapisi: (ev, d) => trag.dnevnik.push({ ev, ...d }), poruka: (t) => trag.poruke.push(t), sacuvaj: () => {}, zum: () => {}, tolerancija: () => 1 });
  return { S, trag, kucaj: (...r) => r.forEach((x) => M.predaj(x)) };
}
const kote = (S) => S.ent.filter((e) => e.type === 'DIMENSION');

/** V16: tri gabarita (DIMLINEAR), Ø rupe dole levo (DIMDIAMETER) i R ugla dole levo (DIMRADIUS). */
function v16SaKotama(bezRadijalnih) {
  const oc = C.ocekivanoZa('V16', IND), E = P.opseg(oc.telo), t = oc.raspored.tlocrt;
  const s = studio(resenje('V16', IND));
  s.kucaj('DLI', `0,${E.z}`, `${E.x},${E.z}`, `${E.x / 2},${E.z + 10}`);
  s.kucaj('DLI', `${E.x},0`, `${E.x},${E.z}`, `${E.x + 10},${E.z / 2}`);
  s.kucaj('DLI', `8,${t.y}`, `8,${t.y + E.y}`, `-10,${t.y + 35}`);   // dubina 70: krajevi lukova R8 dole i gore
  if (!bezRadijalnih) {
    s.kucaj('DDI', `13,${t.y + 8}`, `30,${t.y + 25}`);       // klik na desni kvadrant rupe (8,8) r5, tekst gore desno van kruga
    s.kucaj('DRA', `${8 - 4 * Math.SQRT2},${t.y + 8 - 4 * Math.SQRT2}`, `-10,${t.y - 10}`);   // klik na sredinu luka R8 (centar 8,8), tekst dole levo
  }
  return { ...s, oc, t };
}

test('F13 geometrija: Ø kroz centar (10 i 15 suprotno na krugu), R od centra; mera, tekst Ø/R, luk drzi tacku 15 na luku', () => {
  const krug = { type: 'CIRCLE', center: { x: 50, y: 40 }, r: 5 };
  const d = KOTA.radijalna(krug, { x: 60, y: 50 }, 3);
  assert.equal(d.kota.vrsta, 3);
  assert.ok(blizu(rast(d.p1, krug.center), 5) && blizu(rast(d.kota.d15, krug.center), 5), 'obe tacke na krugu');
  assert.ok(blizu(rast(d.p1, d.kota.d15), 10), 'suprotne tacke');
  assert.ok(rast(d.kota.d15, { x: 60, y: 50 }) < rast(d.p1, { x: 60, y: 50 }), '15 je na strani teksta (kao AutoCAD)');
  assert.ok(blizu(KOTA.mera(d), 10));
  assert.equal(KOTA.tekstKote(d), 'Ø10');
  assert.equal(KOTA.tekstKote({ ...d, text: '4x<>' }), '4xØ10', '<> nosi i znak');
  const r = KOTA.radijalna(krug, { x: 50, y: 30 }, 4);
  assert.deepEqual(r.p1, krug.center);
  assert.equal(KOTA.tekstKote(r), 'R5');
  // luk od 180 do 270 stepeni: pravac van luka ide na blizi kraj
  const luk = { type: 'ARC', center: { x: 8, y: 8 }, r: 8, startAngle: Math.PI, endAngle: 1.5 * Math.PI };
  const rl = KOTA.radijalna(luk, { x: 30, y: -2 }, 4);
  assert.ok(blizu(rl.kota.d15.x, 8) && blizu(rl.kota.d15.y, 0), 'kraj luka (8,0)');
  const ru = KOTA.radijalna(luk, { x: -10, y: -10 }, 4);
  assert.ok(blizu(ru.kota.d15.x, 8 - 8 / Math.SQRT2) && blizu(ru.kota.d15.y, 8 - 8 / Math.SQRT2), 'unutar luka ostaje pravac');
  assert.ok(KOTA.ispravna(d) && KOTA.ispravna(r));
  assert.ok(!KOTA.ispravna({ ...r, kota: { vrsta: 4 } }), 'bez tacke 15 nije kota');
});

test('F13 crtez ISO-25: Ø dve strelice vrhom na krugu, R jedna; linija kroz/ od centra; tekst van kruga produzava liniju, tekst iznad', () => {
  const krug = { type: 'CIRCLE', center: { x: 0, y: 0 }, r: 5 };
  const d = KOTA.radijalna(krug, { x: 20, y: 0 }, 3), c = KOTA.crtez(d);
  assert.equal(c.strelice.length, 2);
  assert.deepEqual(c.strelice.map((s) => s[0]), [d.kota.d15, d.p1], 'vrhovi na krugu');
  for (const s of c.strelice) assert.ok(rast(s[1], krug.center) < 5 && rast(s[2], krug.center) < 5, 'strelice iznutra');
  assert.equal(c.duzi.length, 1);
  const [a, b] = c.duzi[0];
  assert.ok(blizu(a.x, -5) && blizu(a.y, 0), 'od suprotne tacke');
  assert.ok(b.x > 20, 'linija prolazi ispod teksta van kruga');
  assert.ok(blizu(c.tekst.p.x, 20) && blizu(c.tekst.p.y, KOTA.STIL.razmak) && c.tekst.ugao === 0, 'tekst iznad linije');
  assert.equal(c.tekst.s, 'Ø10');
  const r = KOTA.radijalna(krug, { x: 0, y: -3 }, 4), cr = KOTA.crtez(r);
  assert.equal(cr.strelice.length, 1);
  assert.deepEqual(cr.duzi[0][0], { x: 0, y: 0 }, 'R od centra');
  assert.ok(blizu(cr.duzi[0][1].y, -5), 'tekst unutra: linija do kruga');
  assert.ok(blizu(cr.tekst.ugao, Math.PI / 2), 'uspravna linija: tekst citljiv zdesna');
  // sredina teksta (p2, DXF kod 11) = tekst.p + polovina visine u pravcu "gore"
  for (const e of [d, r]) {
    const t = KOTA.crtez(e).tekst;
    assert.ok(blizu(t.p.x - Math.sin(t.ugao) * t.visina / 2, e.p2.x) && blizu(t.p.y + Math.cos(t.ugao) * t.visina / 2, e.p2.y));
  }
});

test('F13 preslikavanje: MOVE, ROTATE i MIRROR drze tacke na krugu, meru i tekst iznad linije', () => {
  const krug = { type: 'CIRCLE', center: { x: 10, y: 10 }, r: 4 };
  for (const v of [3, 4]) {
    const e = KOTA.radijalna(krug, { x: 25, y: 18 }, v);
    for (const T of [Afino.pomeraj(5, -3), Afino.rotacija(0.7, { x: 3, y: 1 }), Afino.ogledalo({ x: 0, y: 0 }, { x: 0, y: 1 }), Afino.ogledalo({ x: 0, y: 0 }, { x: 1, y: 0 })]) {
      const k = DOC.preslikaj({ ...e, id: 'K' }, T);
      const kc = { ...krug, center: Afino.primeni(T, krug.center) };
      assert.ok(blizu(rast(k.kota.d15, kc.center), 4), 'tacka 15 na preslikanom krugu');
      assert.ok(blizu(KOTA.mera(k), KOTA.mera(e)), 'mera ista');
      const c = KOTA.crtez(k), [a, b] = c.duzi[0];
      const ux = b.x - a.x, uy = b.y - a.y, L = Math.hypot(ux, uy);
      const gore = { x: -Math.sin(c.tekst.ugao), y: Math.cos(c.tekst.ugao) };
      // tekst iznad linije: tacka teksta je na +razmak od linije u pravcu "gore"
      const od = ((c.tekst.p.x - a.x) * -uy + (c.tekst.p.y - a.y) * ux) / L;
      assert.ok(blizu(Math.abs(od), KOTA.STIL.razmak), 'razmak teksta od linije');
      assert.ok((c.tekst.p.x - a.x) * gore.x + (c.tekst.p.y - a.y) * gore.y > 0 || blizu(od, KOTA.STIL.razmak), 'tekst iznad');
    }
  }
});

test('F13 studio: DDI i DRA (DIMDIA, DIMRAD) biraju krug ili luk, kota na sloju KOTE; linija nije krug -> poruka', () => {
  const { S, trag, kucaj, t } = v16SaKotama();
  const k = kote(S);
  assert.equal(k.length, 5);
  const [dd, dr] = k.slice(3);
  assert.equal(dd.kota.vrsta, 3); assert.equal(dr.kota.vrsta, 4);
  assert.equal(dd.layer, 'KOTE'); assert.equal(dr.layer, 'KOTE');
  assert.equal(KOTA.tekstKote(dd), 'Ø10'); assert.equal(KOTA.tekstKote(dr), 'R8');
  assert.ok(blizu(rast(dr.p1, { x: 8, y: t.y + 8 }), 0), 'R: 10 = centar luka');
  assert.ok(trag.poruke.includes('Kota = Ø10') && trag.poruke.includes('Kota = R8'), trag.poruke.join(' | '));
  assert.ok(trag.dnevnik.some((d) => d.ev === 'kota' && d.vrsta === 3 && d.mera === 10));
  const n = S.ent.length;
  kucaj('DIMDIA', `40,${t.y}`);   // donja ivica tlocrta je linija
  assert.equal(S.ent.length, n);
  assert.ok(trag.poruke.includes('Izaberi krug ili luk.'));
  kucaj('', 'DIMRAD', `${8 - 4 * Math.SQRT2},${t.y + 62 + 4 * Math.SQRT2}`, 'T', 'R<>', `30,${t.y + 75}`);
  assert.equal(kote(S).length, 6);
  assert.equal(KOTA.tekstKote(kote(S)[5]), 'RR8', 'zamenjen tekst ide kako je otkucan (kao u AutoCAD-u, <> vec nosi R)');
});

test('F13 ocena: Ø i R kota iz studija ispunjavaju potrebe 4xØ10 i 4xR8 i vezane su za krug i luk', () => {
  const bez = C.oceniKoteStudija(v16SaKotama(true).S.ent, 'V16', IND);
  const sa = C.oceniKoteStudija(v16SaKotama().S.ent, 'V16', IND);
  assert.ok(bez.greske.some((g) => /nedostaje kota: 4xØ10/.test(g)) && bez.greske.some((g) => /nedostaje kota:.*4xR8/.test(g)), bez.greske.join('; '));
  assert.ok(!sa.greske.some((g) => /Ø10|R8|nije vezana/.test(g)), sa.greske.join('; '));
  assert.ok(sa.poeni > bez.poeni, `${sa.poeni} > ${bez.poeni}`);
  assert.equal(sa.kota, 5);
});

/** Parovi DXF-a jednog entiteta DIMENSION (od 0/DIMENSION do sledeceg 0). */
function dimenzije(dxf) {
  const r = dxf.split('\n'), o = [];
  for (let i = 0; i + 1 < r.length; i += 2) {
    if (+r[i] === 0 && r[i + 1] === 'DIMENSION') o.push([]);
    else if (+r[i] === 0) { if (o.length && !o[o.length - 1].kraj) o[o.length - 1].kraj = true; }
    else if (o.length && !o[o.length - 1].kraj) o[o.length - 1].push([+r[i], r[i + 1]]);
  }
  return o;
}

test('F13 DXF: Ø/R kao AutoCAD 2025 R12 (70 = 131/132, 15, 40 = 0), blok *Dn pise %%c10 i R8; proveri: DXF = crtez.json, ista ocena', () => {
  const { S } = v16SaKotama();
  const sa = C.sastavi({ indeks: IND, vezba: 'V16', ent: S.ent, dnevnik: '', kreirano: KRE });
  const dxf = sa.paket.delovi['crtez.dxf'];
  assert.ok(/^[\x00-\x7F]*$/.test(dxf), 'R12 DXF je ASCII');
  const dims = dimenzije(dxf);
  assert.equal(dims.length, 5);
  const g = (d, kod) => (d.find(([c]) => c === kod) || [])[1];
  assert.deepEqual(dims.map((d) => +g(d, 70)), [0, 0, 0, 131, 132]);
  for (const d of dims.slice(3)) {
    assert.ok(g(d, 15) && g(d, 25) && g(d, 40) === '0', '15/25 i 40 = 0');
    assert.equal(g(d, 13), undefined, 'radijalna kota nema 13/14');
  }
  assert.ok(/1\n%%c10\n/.test(dxf) && /1\nR8\n/.test(dxf), 'tekst u bloku');
  const kd = DXF.parseDxfDoc(dxf).entities.filter(C.jeKota);
  assert.deepEqual(kd.map((e) => e.kota.vrsta), [0, 0, 0, 3, 4]);
  for (const [j, d] of [[kote(S)[3], kd[3]], [kote(S)[4], kd[4]]]) {
    assert.ok(blizu(rast(j.kota.d15, d.kota.d15), 0, 1e-5) && blizu(rast(j.p1, d.p1), 0, 1e-5) && blizu(rast(j.p2, d.p2), 0, 1e-5), '10, 11 i 15 isti');
  }
  const r = C.proveri(sa.tekst);
  assert.ok(r.ispravan, r.greske.join('; '));
  assert.equal(r.koteDxf, 5);
  const od = C.oceniKoteStudija([...S.ent.filter((e) => e.type !== 'DIMENSION'), ...kd], 'V16', IND);
  assert.deepEqual(od, r.kote, 'ista ocena iz DXF-a');
  const a = A.proveriDxf(dxf, { indeks: IND, vezba: 'V16' });
  assert.ok(a.kote, 'AutoCAD put vidi kote');
  assert.ok(!a.kote.greske.some((g2) => /Ø10|R8|nije vezana/.test(g2)), a.kote.greske.join('; '));
});

test('F13 prepravljen crtez.dxf: pomerena tacka 15 kote precnika je greska u proveri', () => {
  const { S } = v16SaKotama();
  const sa = C.sastavi({ indeks: IND, vezba: 'V16', ent: S.ent, dnevnik: '', kreirano: KRE });
  const pk = JSON.parse(sa.tekst), dxf = pk.delovi['crtez.dxf'];
  const d15 = kote(S)[3].kota.d15;
  const lose = dxf.replace(`\n15\n${+d15.x.toFixed(6)}\n`, `\n15\n${+(d15.x + 1).toFixed(6)}\n`);
  assert.notEqual(lose, dxf, 'tacka 15 nadjena u DXF-u');
  pk.delovi['crtez.dxf'] = lose;
  const m = pk.manifest.delovi.find((x) => x.ime === 'crtez.dxf');
  m.sha256 = C.sha256(lose); m.bajtova = C.utf8(lose).length;
  pk.manifest_sha256 = C.sha256(C.kanonski(pk.manifest));
  const r = C.proveri(JSON.stringify(pk));
  assert.ok(!r.ispravan);
  assert.ok(r.greske.some((g) => /kota 4 u DXF-u se razlikuje/.test(g)), r.greske.join('; '));
});

test('F13 AutoCAD 2025 (accoreconsole, radijalne.scr): otvara Ø/R iz studija, ponovo ih crta (∅10, R8) i dodaje svoje; ocena kota 100', () => {
  // tests/acad2025/radijalne.scr (sesija 58_F13_radijalne, 04.12.2026): uvoz crtez.dxf iz studija (V16), entmod sredine teksta 11
  // (AutoCAD iznova pravi blok *Dn), nove DIMDIAMETER i DIMRADIUS iz samog AutoCAD-a, DXFOUT R12
  const fs = require('node:fs'), path = require('node:path');
  const t = fs.readFileSync(path.join(__dirname, 'acad2025', 'v16_studio_radijalne_posle_R12.dxf'), 'latin1');
  const k = DXF.parseDxfDoc(t).entities.filter((e) => e.type === 'DIMENSION');
  assert.deepEqual(k.map((e) => e.kota.vrsta), [0, 0, 0, 3, 4, 3, 4]);
  assert.deepEqual(k.slice(3).map((e) => +KOTA.mera(e).toFixed(4)), [10, 8, 10, 8]);
  const red = t.replace(/\r/g, '');
  assert.ok(red.includes('\n  1\n\\U+220510\n') && red.includes('\n  1\nR8\n'), 'AutoCAD tekst ∅10 (\\U+2205) i R8 u blokovima');
  const a = A.proveriDxf(t, { indeks: IND, vezba: 'V16' });
  assert.equal(a.kote.poeni, 100, a.kote.greske.join('; '));
  assert.equal(a.kote.kota, 7);
});
