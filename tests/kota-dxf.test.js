'use strict';
/**
 * cad-lab / tests / kota-dxf.test.js
 * F11: kote iz studija idu i u crtez.dxf, kao u R12 DXF-u koji pise AutoCAD 2025 (tests/acad2025/v01_kote_R12.dxf):
 * DIMENSION sa tackama definicije i blokom *Dn, izgled kote u anonimnom bloku (LINE, SOLID, TEXT) u sekciji BLOCKS.
 * Ocena kota je ista iz crtez.json, iz kota procitanih iz crtez.dxf i iz crtez.dxf ocenjenog kao AutoCAD predaja.
 * V01 za indeks "2024/0123"; V13 (rupe) za Ø linearnom kotom "%%c<>".
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const DXF = require('../core/dxf');
const KOTA = require('../core/kota');
const KOM = require('../studio/komande');
const C = require('../predaja/cadpack');
const A = require('../predaja/acad');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

const IND = '2024/0123', KRE = '2026-12-04T10:00:00.000Z';

function resenje(vezbaId, indeks) {
  const v = VEZBE.find((x) => x.id === vezbaId);
  const T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, indeks)));
  const ent = [];
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) {
    const o = T.raspored[p];
    for (const tip of ['vidljive', 'nevidljive']) for (const s of T.pogledi[p][tip]) {
      ent.push({ id: 'E' + ent.length, type: 'LINE', p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y }, layer: tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE', pogled: p });
    }
    for (const tip of ['vidljive', 'nevidljive']) for (const l of (T.pogledi[p].lukovi || {})[tip] || []) {
      ent.push({ id: 'E' + ent.length, type: 'CIRCLE', center: { x: l.cx + o.x, y: l.cy + o.y }, r: l.r, layer: tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE', pogled: p });
    }
  }
  return ent;
}

function studio(ent) {
  const S = { ent: ent.slice(), undo: [], nextId: 1000, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: { x: 0, y: 0 }, ortho: false, kom: null };
  const M = KOM.motor(S, { zapisi: () => {}, poruka: () => {}, sacuvaj: () => {}, zum: () => {}, tolerancija: () => 1 });
  return { S, kucaj: (...r) => r.forEach((x) => M.predaj(x)) };
}

/** V01 sa tri kote: sirina i visina nacrta, dubina tlocrta (vertikalna). */
function v01SaKotama() {
  const oc = C.ocekivanoZa('V01', IND), E = P.opseg(oc.telo), t = oc.raspored.tlocrt;
  const { S, kucaj } = studio(resenje('V01', IND));
  kucaj('DLI', `0,${E.z}`, `${E.x},${E.z}`, `${E.x / 2},${E.z + 10}`);
  kucaj('DLI', `${E.x},0`, `${E.x},${E.z}`, `${E.x + 10},${E.z / 2}`);
  kucaj('DLI', `0,${t.y}`, `0,${t.y + E.y}`, `-10,${t.y + E.y / 2}`);
  return C.sastavi({ indeks: IND, vezba: 'V01', ent: S.ent, dnevnik: '', kreirano: KRE });
}

/** Parovi [kod, vrednost] DXF-a. */
function parovi(tekst) {
  const r = tekst.split('\n'), o = [];
  for (let i = 0; i + 1 < r.length; i += 2) o.push([+r[i], r[i + 1]]);
  return o;
}
/** Parovi jedne sekcije (bez SECTION/ime i ENDSEC); null kad je nema. */
function sekcija(tekst, ime) {
  const p = parovi(tekst);
  const i = p.findIndex(([c, v], j) => c === 2 && v === ime && j > 0 && p[j - 1][1] === 'SECTION');
  if (i < 0) return null;
  const k = p.findIndex(([c, v], j) => j > i && c === 0 && v === 'ENDSEC');
  return p.slice(i + 1, k);
}
/** Blokovi: ime -> { n: broj entiteta po tipu, tekst: tekstovi TEXT-a }. */
function blokovi(tekst) {
  const b = {};
  let cur = null, tip = null;
  for (const [c, v] of sekcija(tekst, 'BLOCKS') || []) {
    if (c === 0) {
      tip = v;
      if (v === 'BLOCK') cur = null;
      else if (cur && v !== 'ENDBLK') cur.n[v] = (cur.n[v] || 0) + 1;
      continue;
    }
    if (tip === 'BLOCK' && c === 2) cur = b[v] = { n: {}, tekst: [] };
    if (tip === 'TEXT' && c === 1 && cur) cur.tekst.push(v);
  }
  return b;
}
/** Imena blokova na koja upucuju DIMENSION entiteti u ENTITIES, redom. */
function blokoviKota(tekst) {
  const o = [];
  let tip = null;
  for (const [c, v] of sekcija(tekst, 'ENTITIES')) {
    if (c === 0) tip = v;
    else if (tip === 'DIMENSION' && c === 2) o.push(v);
  }
  return o;
}
/** Paket sa zamenjenim crtez.dxf; hesevi i manifest ponovo sracunati (kao da je prepravljen alatom). */
function saDxf(paketTekst, dxf) {
  const pk = JSON.parse(paketTekst);
  pk.delovi['crtez.dxf'] = dxf;
  const d = pk.manifest.delovi.find((x) => x.ime === 'crtez.dxf');
  d.sha256 = C.sha256(dxf); d.bajtova = C.utf8(dxf).length;
  pk.manifest_sha256 = C.sha256(C.kanonski(pk.manifest));
  return JSON.stringify(pk);
}
const SLOJ = { '0': { name: '0', color: 7 }, VIDLJIVE: { name: 'VIDLJIVE', color: 7 }, NEVIDLJIVE: { name: 'NEVIDLJIVE', color: 8 } };

test('crtez.dxf nosi kote: DIMENSION sa blokom *Dn, iste tacke kao crtez.json, blok = pomocne + kotna linija, 2 strelice, tekst', () => {
  const sa = v01SaKotama(), dxf = sa.paket.delovi['crtez.dxf'];
  const kj = JSON.parse(sa.paket.delovi['crtez.json']).entiteti.filter(C.jeKota);
  assert.equal(kj.length, 3);
  const doc = DXF.parseDxfDoc(dxf), kd = doc.entities.filter(C.jeKota);
  assert.equal(kd.length, 3, 'citac nalazi tri kote u ENTITIES');
  assert.equal(doc.entities.filter((e) => e.type === 'SOLID' || e.type === 'TEXT').length, 0, 'izgled kote (blok) ne curi u ENTITIES');
  kj.forEach((j, i) => {
    const d = kd[i];
    assert.equal(d.layer, 'KOTE');
    assert.deepEqual(d.kota.d13, j.kota.d13);
    assert.deepEqual(d.kota.d14, j.kota.d14);
    assert.deepEqual(d.p1, j.p1);
    assert.equal(d.kota.vrsta, j.kota.vrsta);
    assert.ok(Math.abs(d.kota.ugao - j.kota.ugao) < 1e-12, `ugao kote ${i + 1}`);
    assert.equal(KOTA.mera(d), KOTA.mera(j));
  });
  assert.ok(kd.some((d) => d.kota.ugao === KOTA.VER) && kd.some((d) => d.kota.ugao === KOTA.HOR), 'i horizontalna i vertikalna');
  assert.deepEqual(blokoviKota(dxf), ['*D1', '*D2', '*D3']);
  const b = blokovi(dxf);
  assert.deepEqual(Object.keys(b), ['*D1', '*D2', '*D3', 'ZAGLAVLJE'], 'F20: pored blokova kota ide i blok zaglavlja');
  assert.equal(b.ZAGLAVLJE.n.ATTDEF, 3, 'zaglavlje ima tri ATTDEF polja (IME/INDEKS/VEZBA)');
  kj.forEach((j, i) => {
    const x = b[`*D${i + 1}`];
    assert.deepEqual(x.n, { LINE: 3, SOLID: 2, TEXT: 1 }, `blok *D${i + 1}`);
    assert.deepEqual(x.tekst, [KOTA.tekstKote(j)]);
  });
  const h = sekcija(dxf, 'HEADER').map(([, v]) => v);
  for (const v of ['$DIMASZ', '$DIMTXT', '$DIMEXO', '$DIMEXE', '$DIMGAP', '$DIMTAD']) assert.ok(h.includes(v), v);
  assert.ok(doc.layers.KOTE, 'sloj KOTE u tabeli');
});

test('ocena kota ista iz crtez.json, iz kota procitanih iz crtez.dxf i iz crtez.dxf ocenjenog kao AutoCAD predaja', () => {
  const sa = v01SaKotama(), r = C.proveri(sa.tekst);
  assert.ok(r.ispravan, r.greske.join('; '));
  assert.equal(r.koteDxf, 3);
  const dxf = sa.paket.delovi['crtez.dxf'];
  const od = C.oceniKoteStudija(DXF.parseDxfDoc(dxf).entities, 'V01', IND);
  assert.deepEqual({ poeni: od.poeni, kota: od.kota }, sa.paket.manifest.ocena_studija.kote);
  assert.deepEqual(od, r.kote, 'ista ocena, iste greske i preporuke');
  const a = A.proveriDxf(dxf, { indeks: IND, vezba: 'V01' });
  assert.equal(a.ocena.poeni, 100, a.greske.join('; '));
  assert.ok(a.kote, 'AutoCAD put vidi kote');
  assert.deepEqual({ poeni: a.kote.poeni, kota: a.kote.kota }, sa.paket.manifest.ocena_studija.kote);
  assert.ok(!a.upozorenja.some((u) => /INSERT|ATTRIB|SEQEND/.test(u)), a.upozorenja.join('; '));
  assert.ok(!a.upozorenja.some((u) => /ne ocenjuje se kao crtez/.test(u) && !/ZAGLAVLJE je zaglavlje/.test(u)), a.upozorenja.join('; '));
});

test('Ø linearnom kotom: tekst "%%c<>" ide u DXF kao ASCII; blok pise %%c i meru; ocena Ø ista iz DXF-a', () => {
  const oc = C.ocekivanoZa('V13', IND), E = P.opseg(oc.telo), t = oc.raspored.tlocrt;
  const [x1, x2] = oc.pogledi.nacrt.nevidljive.map((s) => s.x1).sort((a, b) => a - b);
  const { S, kucaj } = studio(resenje('V13', IND));
  kucaj('DLI', `0,${E.z}`, `${E.x},${E.z}`, `10,${E.z + 10}`);
  kucaj('DLI', `${E.x},0`, `${E.x},${E.z}`, `${E.x + 10},5`);
  kucaj('DLI', `0,${t.y}`, `0,${t.y + E.y}`, `-10,${t.y + 5}`);
  kucaj('DLI', `${x1},0`, `${x2},0`, 'T', 'Ø<>', `${(x1 + x2) / 2},-8`);
  const sa = C.sastavi({ indeks: IND, vezba: 'V13', ent: S.ent, dnevnik: '', kreirano: KRE });
  const dxf = sa.paket.delovi['crtez.dxf'];
  assert.ok(/^[\x00-\x7F]*$/.test(dxf), 'R12 DXF je ASCII');
  const kd = DXF.parseDxfDoc(dxf).entities.filter(C.jeKota);
  assert.equal(kd.length, 4);
  assert.equal(kd[3].text, '%%c<>');
  assert.deepEqual(blokovi(dxf)['*D4'].tekst, ['%%c' + KOTA.format(x2 - x1)]);
  const r = C.proveri(sa.tekst);
  assert.ok(r.ispravan, r.greske.join('; '));
  assert.ok(!r.kote.greske.some((g) => /nedostaje kota: Ø/.test(g)), r.kote.greske.join('; '));
  assert.deepEqual(C.oceniKoteStudija([...S.ent.filter((e) => e.type !== 'DIMENSION'), ...kd], 'V13', IND), r.kote);
});

test('crtez bez kota: DXF ima samo blok zaglavlja (F20), bez blokova kota i bez promenljivih kota', () => {
  const ent = resenje('V01', IND);
  const dxf = C.sastavi({ indeks: IND, vezba: 'V01', ent, dnevnik: '', kreirano: KRE }).paket.delovi['crtez.dxf'];
  assert.deepEqual(Object.keys(blokovi(dxf)), ['ZAGLAVLJE'], 'bez kota nema *D blokova; ostaje samo zaglavlje');
  assert.ok(!/\$DIM|DIMENSION|KOTE/.test(dxf), 'bez promenljivih kota i bez sloja KOTE');
  const L = { '0': { name: '0', color: 7, linetype: 'CONTINUOUS' }, VIDLJIVE: { name: 'VIDLJIVE', color: 7, linetype: 'CONTINUOUS' }, NEVIDLJIVE: { name: 'NEVIDLJIVE', color: 8, linetype: 'HIDDEN' } };   // F87: nevidljive su HIDDEN
  assert.equal(dxf, DXF.entitiesToDxf({ entities: ent.map((e) => ({ type: 'LINE', layer: e.layer, p1: e.p1, p2: e.p2 })), layers: L, zaglavlje: C.zaglavljePaketa(IND, 'V01') }));
});

test('prepravljen crtez.dxf: pomerena, izbrisana ili prepisana kota je greska; DXF bez kota (stara predaja) je upozorenje', () => {
  const sa = v01SaKotama();
  const doc = DXF.parseDxfDoc(sa.paket.delovi['crtez.dxf']);
  const lin = doc.entities.filter((e) => e.type === 'LINE');
  const kote = doc.entities.filter(C.jeKota);
  // F21: prepravljeni DXF zadrzava isto zaglavlje kao crtez.json (blok ZAGLAVLJE sa atributima)
  const zag = JSON.parse(sa.paket.delovi['crtez.json']).zaglavlje;
  const dx = (k) => DXF.entitiesToDxf({ entities: [...lin, ...k], layers: { ...SLOJ, KOTE: { name: 'KOTE', color: 3 } }, zaglavlje: zag });
  const kontrola = C.proveri(saDxf(sa.tekst, dx(kote)));
  assert.ok(kontrola.ispravan, 'kontrola: isti sadrzaj ponovo upisan: ' + kontrola.greske.join('; '));
  const pom = JSON.parse(JSON.stringify(kote)); pom[0].kota.d13.y += 3;
  const r1 = C.proveri(saDxf(sa.tekst, dx(pom)));
  assert.equal(r1.ispravan, false);
  assert.ok(r1.greske.includes('kota 1 u DXF-u se razlikuje od crtez.json'), r1.greske.join('; '));
  assert.ok(r1.greske.some((g) => /^kote iz crtez\.dxf \d+ poena \(3 kota\) != iz crtez\.json 100 poena \(3 kota\)$/.test(g)), r1.greske.join('; '));
  const r2 = C.proveri(saDxf(sa.tekst, dx(kote.slice(0, 2))));
  assert.ok(r2.greske.includes('DXF ima 2 kota, crtez.json 3'), r2.greske.join('; '));
  const pre = JSON.parse(JSON.stringify(kote)); pre[1].text = '99';
  const r3 = C.proveri(saDxf(sa.tekst, dx(pre)));
  assert.ok(r3.greske.includes('kota 2 u DXF-u se razlikuje od crtez.json'), r3.greske.join('; '));
  const r4 = C.proveri(saDxf(sa.tekst, dx([])));
  assert.ok(r4.ispravan, r4.greske.join('; '));
  assert.ok(r4.upozorenja.some((u) => /^crtez\.dxf ne nosi kote \(predaja pre 04\.12\.2026\): 3 kota/.test(u)), r4.upozorenja.join('; '));
});

test('AutoCAD 2025 otvara crtez.dxf iz studija (accoreconsole /i) i snima ga kao R12: iste kote, ista ocena', () => {
  // tests/acad2025/studio_dxf.scr: uvoz, spisak kota (sloj KOTE, %%c<> ocuvan), DXFOUT R12; -DIMSTYLE Apply daje mere
  // 40/25/20 (V01) i 80/25/40/15 (V13), iste kao u studiju (sesija 56_F11_dxf, 04.12.2026)
  const fs = require('node:fs'), path = require('node:path');
  for (const [f, vezba, n] of [['v01_studio_uvoz_R12.dxf', 'V01', 3], ['v13_studio_uvoz_R12.dxf', 'V13', 4]]) {
    const t = fs.readFileSync(path.join(__dirname, 'acad2025', f), 'utf8');
    const doc = DXF.parseDxfDoc(t), kd = doc.entities.filter(C.jeKota);
    assert.equal(kd.length, n, f);
    assert.ok(kd.every((k) => k.layer === 'KOTE'), f);
    const a = A.proveriDxf(t, { indeks: IND, vezba, ime: f });
    assert.deepEqual({ poeni: a.kote.poeni, kota: a.kote.kota }, { poeni: 100, kota: n }, f + ': ' + a.kote.greske.join('; '));
    const ks = C.oceniKoteStudija(doc.entities, vezba, IND);
    assert.deepEqual({ poeni: ks.poeni, kota: ks.kota }, { poeni: 100, kota: n }, f);
  }
  const v13 = DXF.parseDxfDoc(fs.readFileSync(path.join(__dirname, 'acad2025', 'v13_studio_uvoz_R12.dxf'), 'utf8')).entities.filter(C.jeKota);
  assert.ok(v13.some((k) => k.text === '%%c<>'), 'Ø linearnom kotom prezivi AutoCAD');
});

test('F12 decimalni zarez: svaka kota nosi ISO-25 dopunu stila (XDATA ACAD/DSTYLE: DIMDSEP 44, DIMDEC 2, DIMZIN 8), HEADER $DIMDSEP', () => {
  const { S, kucaj } = studio([]);
  kucaj('L', '0,0', '12.5,0', '12.5,7.25', '');
  kucaj('DLI', '0,0', '12.5,0', '6,-8');
  kucaj('DLI', '12.5,0', '12.5,7.25', '20,3');
  const L = DXF.entitiesToDxf({ entities: S.ent }).split(/\r?\n/).map((s) => s.trim());
  const h = L.indexOf('$DIMDSEP');
  assert.ok(h > 0 && h < L.indexOf('ENDSEC'), '$DIMDSEP u HEADER-u');
  assert.deepEqual(L.slice(h + 1, h + 3), ['70', '44']);
  const dims = L.map((s, i) => (s === 'DIMENSION' && L[i - 1] === '0' ? i : -1)).filter((i) => i >= 0);
  assert.equal(dims.length, 2);
  for (const i of dims) {
    let kraj = i + 1;
    while (kraj < L.length && L[kraj] !== '0') kraj += 2; // sledeci entitet (kod 0)
    const par = {}, x = L.slice(i + 1, kraj);
    const a = x.indexOf('ACAD'); assert.equal(x[a - 1], '1001', 'XDATA ACAD na koti');
    assert.deepEqual(x.slice(a + 1, a + 5), ['1000', 'DSTYLE', '1002', '{']);
    for (let j = a + 5; x[j] === '1070' && x[j + 2] !== '1002'; j += 4) par[x[j + 1]] = Number(x[j + 3]);
    assert.deepEqual({ dsep: par['278'], dec: par['271'], zin: par['78'], tad: par['77'], asz: par['41'], txt: par['140'] },
      { dsep: 44, dec: 2, zin: 8, tad: 1, asz: KOTA.STIL.strelica, txt: KOTA.STIL.tekst });
  }
  // citac i dalje vidi iste kote (XDATA ne kvari tacke ni tekst)
  const kd = DXF.parseDxfDoc(L.join('\n')).entities.filter(C.jeKota);
  assert.deepEqual(kd.map((k) => +KOTA.mera(k).toFixed(4)).sort((a, b) => a - b), [7.25, 12.5]);
});

test('F12 AutoCAD 2025 ponovo crta kotu iz studija (pomerena tacka definicije): 12,5 / 7,25 / %%c15, ne 12.5000', () => {
  // tests/acad2025/zarez.scr (sesija 57_F12_zarez, 04.12.2026): uvoz, entmod tacke 13 (AutoCAD iznova pravi blok *Dn), nova
  // DIMLINEAR 3,75 (tekuci $DIMDSEP iz HEADER-a), DXFOUT R12. Bez dopune stila isti postupak daje 12.5000 / 7.2500.
  const fs = require('node:fs'), path = require('node:path');
  const t = fs.readFileSync(path.join(__dirname, 'acad2025', 'f12_zarez_posle_R12.dxf'), 'utf8');
  const tekstovi = tekstoviBlokova(t);
  for (const s of ['12,5', '7,25', '3,75']) assert.ok(tekstovi.includes(s), s + ' u ' + tekstovi.join(' '));
  assert.ok(!tekstovi.some((s) => /^\d+\.\d+$/.test(s)), 'tekst kote sa decimalnom tackom: ' + tekstovi.join(' '));
  const kd = DXF.parseDxfDoc(t).entities.filter(C.jeKota);
  assert.deepEqual(kd.map((k) => +KOTA.mera(k).toFixed(4)).sort((a, b) => a - b), [3.75, 7.25, 12.5]);
  const v13 = fs.readFileSync(path.join(__dirname, 'acad2025', 'v13_studio_posle_R12.dxf'), 'utf8');
  assert.ok(tekstoviBlokova(v13).includes('%%c15'), 'Ø posle ponovnog crtanja: ' + tekstoviBlokova(v13).join(' '));
  const a = A.proveriDxf(v13, { indeks: IND, vezba: 'V13', ime: 'v13_studio_posle_R12.dxf' });
  assert.deepEqual({ poeni: a.kote.poeni, kota: a.kote.kota }, { poeni: 100, kota: 4 }, a.kote.greske.join('; '));
});

/** Tekstovi (kod 1 u TEXT/MTEXT) iz sekcije BLOCKS: ono sto AutoCAD ispise na koti. */
function tekstoviBlokova(t) {
  const L = t.split(/\r?\n/).map((s) => s.trim()), o = [];
  let u = false, ent = '';
  for (let i = 0; i + 1 < L.length; i += 2) {
    if (L[i] === '0') ent = L[i + 1];
    if (L[i] === '2' && ent === 'SECTION') u = L[i + 1] === 'BLOCKS';
    if (u && L[i] === '1' && (ent === 'TEXT' || ent === 'MTEXT')) o.push(L[i + 1]);
  }
  return o;
}
