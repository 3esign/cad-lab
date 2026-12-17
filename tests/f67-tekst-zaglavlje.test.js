'use strict';
// F67 (Semir, 11.12.2026): "kako student unosi podatke u pecat, treba nam text"
//  - komanda TEXT (DT, DTEXT) kao DTEXT u AutoCAD-u: tacka, visina, ugao, redovi teksta; sloj TEKST; ne ocenjuje se,
//    ulazi u DXF (50 = ugao, slova kao \U+XXXX) i na list Štampe A4 (visina velikog slova u razmeri crteza)
//  - izbor teksta klikom, Window (ceo okvir teksta) i Crossing; MOVE/COPY/ERASE/ARRAY; OFFSET i TRIM ga ne diraju
//  - Uredi zaglavlje (dvoklik, kao EATTEDIT), polja IME i INDEKS u Štampi A4, odeljci u uputstvu i lekciji
// Stvaran PDF iz Edge-a (visina slova na papiru) i dvoklik u pregledacu proverava sonda (sesija F67).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const DOC = require('../core/doc');
const DXF = require('../core/dxf');
const KOM = require('../studio/komande');
const ST = require('../studio/stampa');
const C = require('../predaja/cadpack');
const A = require('../predaja/acad');
const G = require('../katalog/grader');
const P = require('../katalog/projekcije');
const KUR = require('../katalog/kurikulum');
const { VEZBE } = require('../katalog/vezbe');

const koren = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(koren, rel), 'utf8').replace(/\r\n/g, '\n');
const blizu = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const IND = '2024/0123';

function studio(ent = []) {
  const S = { ent: ent.slice(), undo: [], nextId: 1000, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: { x: 0, y: 0 }, ortho: false, kom: null, izbor: [] };
  const poruke = [];
  const M = KOM.motor(S, { zapisi: () => {}, poruka: (t) => poruke.push(t), sacuvaj: () => {}, zum: () => {}, tolerancija: () => 1 });
  const radi = (...koraci) => { for (const k of koraci) { if (Array.isArray(k)) M.tacka({ x: k[0], y: k[1] }); else M.predaj(k); } };
  return { S, M, radi, poruke };
}
const tekstovi = (S) => S.ent.filter((e) => e.type === 'TEXT');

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

test('f67 TEXT: upiti kao DTEXT, podrazumevana visina 2.5 i ugao 0, tekst ostaje kako je otkucan (mala slova, razmaci, č ć š)', () => {
  const { S, M, radi } = studio();
  radi('DT');
  assert.deepEqual(M.upit(), ['Početna tačka teksta', []]);
  radi('10,20');
  assert.deepEqual(M.upit(), ['Visina <2.5>', [['↵ 2.5', ''], ['3.5', '3.5'], ['5', '5'], ['7', '7']]]);
  radi('');
  assert.deepEqual(M.upit(), ['Ugao teksta <0>', [['↵ 0', ''], ['90', '90']]]);
  radi('');
  assert.equal(M.upit()[0], 'Upiši tekst (↵ u praznom redu završava)');
  radi('Prednji izgled — Đorđe Čačić', 'drugi red 1:50');
  const [a, b] = tekstovi(S);
  assert.deepEqual({ ...a, id: undefined }, { id: undefined, type: 'TEXT', p1: { x: 10, y: 20 }, height: 2.5, rotation: 0, text: 'Prednji izgled — Đorđe Čačić', layer: 'TEKST', pogled: 'nacrt' });
  assert.equal(b.text, 'drugi red 1:50');
  assert.ok(blizu(b.p1.x, 10) && blizu(b.p1.y, 20 - KOM.RAZMAK_REDOVA * 2.5), 'sledeci red ide ispod, za razmak redova');
  assert.equal(S.kom.ime, 'TEXT', 'komanda ceka sledeci red');
  radi('');
  assert.equal(S.kom, null, 'Enter u praznom redu zavrsava');
  // TEXT, DT i DTEXT su ista komanda; slova koja su i opcije drugih komandi (C, U, L) ovde su tekst
  assert.equal(KOM.komanda('text'), 'TEXT'); assert.equal(KOM.komanda('dtext'), 'TEXT'); assert.equal(KOM.komanda('_dt'), 'TEXT');
  radi('TEXT', '0,0', '', '', 'C', 'L', '10,20', '');
  assert.deepEqual(tekstovi(S).slice(2).map((e) => e.text), ['C', 'L', '10,20']);
});

test('f67 TEXT: visina i ugao kucanjem, dugmetom ili tackom; ugao 90 vodi sledeci red udesno; pamti poslednju visinu i ugao', () => {
  const { S, M, radi, poruke } = studio();
  radi('DT', '0,0', '0', '-3', 'abc');
  assert.deepEqual(poruke.slice(-2), ['Visina mora biti pozitivan broj (npr. 2.5).', 'Visina mora biti pozitivan broj (npr. 2.5).']);
  assert.equal(S.kom.visina, undefined, 'pogresna visina se ne prima');
  radi('5', '90', 'A', 'B', '');
  const [a, b] = tekstovi(S);
  assert.equal(a.height, 5);
  assert.ok(blizu(a.rotation, Math.PI / 2, 1e-8));
  assert.ok(blizu(b.p1.x, KOM.RAZMAK_REDOVA * 5, 1e-5) && blizu(b.p1.y, 0, 1e-5), 'tekst odozdo nagore: sledeci red je desno');
  radi('DT', '100,0');
  assert.deepEqual(M.upit()[0], 'Visina <5>', 'podrazumevana je poslednja visina');
  radi([100, 7], [100, 10]);   // visina tackom (rastojanje 7), ugao tackom (pravac nagore = 90)
  assert.equal(S.kom.visina, 7); assert.equal(S.kom.ugao, 90);
  radi('X', [200, 50], 'Y', '');   // klik dok se kuca: nov tekst na tom mestu, ista visina i ugao
  const [x, y] = tekstovi(S).slice(2);
  assert.deepEqual([x.text, x.p1, y.text, y.p1], ['X', { x: 100, y: 0 }, 'Y', { x: 200, y: 50 }]);
  assert.equal(y.height, 7);
});

test('f67 izbor teksta: klik na slova, Window samo ceo tekst, Crossing i preseceni; brisanje, pomeranje, kopija, niz', () => {
  const { S, M, radi } = studio();
  radi('DT', '0,0', '10', '', 'ABCDEFGHIJ', '');
  const t = tekstovi(S)[0], w = DOC.sirinaTeksta('ABCDEFGHIJ', 10);
  assert.ok(w > 80 && w < 95, 'Arial: 10 velikih slova visine 10 je oko 88 sirine, a ne 10 × 10: ' + w);
  assert.deepEqual(M.izborKlik({ x: 40, y: 5 }), [t.id], 'klik usred slova bira tekst');
  M.prekini();
  assert.equal(DOC.uProzoru(t, { x: -1, y: -1 }, { x: w + 1, y: 11 }, false), true, 'Window oko celog teksta');
  assert.equal(DOC.uProzoru(t, { x: -1, y: -1 }, { x: w / 2, y: 11 }, false), false, 'Window preko pola teksta ne bira');
  assert.equal(DOC.uProzoru(t, { x: w / 2, y: -1 }, { x: -1, y: 11 }, true), true, 'Crossing preko pola teksta bira');
  assert.equal(DOC.uProzoru(t, { x: 30, y: 3 }, { x: 31, y: 4 }, true), true, 'Crossing ceo unutar teksta bira');
  radi('M', [40, 5], '', '0,0', '@100,50');
  assert.deepEqual(tekstovi(S)[0].p1, { x: 100, y: 50 });
  radi('CO', [140, 55], '', '0,0', '0,-30', '');
  assert.equal(tekstovi(S).length, 2);
  radi('AR', [140, 25], '', 'PO', '100,0', '4', '360');
  const ugl = tekstovi(S).map((e) => +(e.rotation * 180 / Math.PI).toFixed(6)).sort((a, b) => a - b);
  assert.deepEqual(ugl, [0, 0, 90, 180, 270], 'polarni niz okrece tekst kao u AutoCAD-u');
  const n = S.ent.length;
  radi('E', [140, 55], '');
  assert.equal(S.ent.length, n - 1, 'E brise tekst');
});

test('f67 TEXT ne smeta drugim komandama: OFFSET ga odbija, TRIM ga preskace, ogledalo ga ne izvrce, sloj ostaje TEKST', () => {
  const { S, radi, poruke } = studio();
  radi('L', '0,0', '100,0', '', 'L', '50,-20', '50,20', '');
  radi('DT', '60,1', '2', '', 'tekst uz liniju', '');
  radi('O', '5', [65, 2]);
  assert.equal(poruke.at(-1), 'OFFSET radi sa linijama, polilinijama, krugovima i lukovima.');   // F87: i polilinija
  radi('');
  assert.equal(S.kom, null, 'OFFSET je zavrsen');
  const pre = S.ent.length;
  radi('TR', [65, 1.5], '');   // klik je u okviru teksta (rastojanje 0), linija je 1.5 dalje: TRIM ipak odseca liniju
  assert.equal(tekstovi(S).length, 1, 'TRIM ne brise tekst');
  assert.equal(S.ent.length, pre, 'odsecen je deo linije (1 obrisana, 1 nova), tekst ostaje');
  const vodoravne = S.ent.filter((e) => e.type === 'LINE' && blizu(e.p1.y, 0) && blizu(e.p2.y, 0));
  assert.deepEqual(vodoravne.map((e) => [Math.min(e.p1.x, e.p2.x), Math.max(e.p1.x, e.p2.x)]), [[0, 50]], 'vodoravna linija je odsecena kod preseka');
  radi('MI', [62, 2], '', '0,10', '100,10', 'N');
  const ogl = tekstovi(S)[1];
  assert.equal(ogl.rotation, 0, 'MIRRTEXT 0: tekst ostaje citljiv');
  assert.ok(blizu(ogl.p1.y, 19));
  const { S: S2, M: M2, radi: r2 } = studio();
  r2('DT', '0,0', '', '', 'A', '', 'L', '0,-5', '10,-5', '');
  M2.izborKlik({ x: -1, y: 4 }); M2.izborKlik({ x: 20, y: -6 });
  assert.equal(M2.dodeli({ sloj: 'NEVIDLJIVE' }), 1);
  assert.deepEqual(S2.ent.map((e) => [e.type, e.layer]), [['TEXT', 'TEKST'], ['LINE', 'NEVIDLJIVE']]);
});

test('f67 ocena: tekst se ne ocenjuje ni u Studiju ni iz DXF-a (V01 je 100 i sa natpisima)', () => {
  const ent = resenje('V01', IND);
  const { S, radi } = studio(ent);
  radi('DT', '0,-30', '3.5', '', 'PREDNJI IZGLED', 'Ana Anić 2024/0123', '');
  const oc = C.ocekivanoZa('V01', IND);
  const bez = G.oceni(oc.pogledi, C.predatoIzEntiteta(ent)), sa = G.oceni(oc.pogledi, C.predatoIzEntiteta(S.ent));
  assert.equal(bez.poeni, 100);
  assert.deepEqual(sa, bez);
  const dxf = C.dxfCrteza({ ent: S.ent, indeks: IND, vezba: 'V01', ime: 'Ana Anić' });
  const a = A.proveriDxf(dxf, { indeks: IND, vezba: 'V01' });
  assert.equal(a.ocena.poeni, 100, a.greske.join('; '));
  assert.deepEqual(a.greske, []);
  assert.equal(a.indeks, IND);
});

test('f67 DXF: TEXT na sloju TEKST, 50 = ugao, slova kao \\U+XXXX, citanje vraca isto; bez teksta DXF je bajt-isti', () => {
  const ent = [{ id: 'E1', type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, layer: 'VIDLJIVE', pogled: 'nacrt' }];
  const t1 = { id: 'T1', type: 'TEXT', p1: { x: 5, y: 10 }, height: 3.5, rotation: 0, text: 'Špadijer č', layer: 'TEKST', pogled: 'nacrt' };
  const t2 = { id: 'T2', type: 'TEXT', p1: { x: 50, y: 10 }, height: 2.5, rotation: Math.PI / 2, text: 'osa', layer: 'TEKST', pogled: 'nacrt' };
  const bez = C.dxfCrteza({ ent, indeks: IND, vezba: 'V01' });
  assert.equal(C.dxfCrteza({ ent: [...ent, { ...t1, text: '   ' }], indeks: IND, vezba: 'V01' }), bez, 'prazan tekst ne ulazi');
  assert.ok(!/\nTEKST\n/.test(bez), 'bez teksta nema ni sloja TEKST (stare predaje ostaju bajt-iste)');
  const sa = C.dxfCrteza({ ent: [...ent, t1, t2], indeks: IND, vezba: 'V01' });
  assert.match(sa, /\n1\n\\U\+0160padijer \\U\+010D\n/);
  const d = DXF.parseDxfDoc(sa);
  assert.ok(sa.includes(['0', 'LAYER', '2', 'TEKST', '70', '0', '62', '7', '6', 'CONTINUOUS'].join('\n')), 'sloj TEKST je u tabeli LAYER (citac bi ga inace sam dopunio)');
  const tx = d.entities.filter((e) => e.type === 'TEXT');
  assert.deepEqual(tx.map((e) => [e.layer, e.text, e.p1, e.height]), [['TEKST', 'Špadijer č', { x: 5, y: 10 }, 3.5], ['TEKST', 'osa', { x: 50, y: 10 }, 2.5]]);
  assert.equal(tx[0].rotation, undefined, 'ugao 0 se ne pise (kao AutoCAD)');
  assert.ok(blizu(tx[1].rotation, Math.PI / 2), '50 = 90');
  assert.deepEqual(C.zaIzlaz([...ent, t1, { ...t1, text: '' }]).map((e) => e.id), ['E1', 'T1'], 'na list i u DXF ide tekst koji nije prazan');
});

test('f67 Štampa A4: tekst je u crtezu (menja se sa razmerom), zaglavlje je na listu (ne menja se); obuhvat ukljucuje tekst', () => {
  const linija = { type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, layer: 'VIDLJIVE' };
  const t = { type: 'TEXT', p1: { x: 0, y: 10 }, height: 5, rotation: 0, text: 'NASLOV', layer: 'TEKST' };
  const fs1 = ST.list({ ent: [linija, t], jedinica: 'mm', n: 1, zaglavlje: true });
  const fs2 = ST.list({ ent: [linija, t], jedinica: 'mm', n: 2, zaglavlje: true });
  const vel = (l) => +/class="tekst-crteza"[^>]*font-size="([\d.]+)"/.exec(l.svg)[1];
  assert.ok(blizu(vel(fs1) * DOC.ARIAL_VELIKO, 5, 1e-3), 'veliko slovo na papiru = visina teksta u 1:1');
  assert.ok(blizu(vel(fs2) * DOC.ARIAL_VELIKO, 2.5, 1e-3), 'u 1:2 je dvostruko manje');
  const zag = (l) => [.../<g class="zaglavlje-lista".*?<\/g>/.exec(l.svg)[0].matchAll(/font-size="([\d.]+)"/g)].map((m) => +m[1]);
  assert.deepEqual(zag(fs1), zag(fs2), 'zaglavlje je iste velicine u svakoj razmeri');
  const ob = ST.obuhvat([linija, t]);
  assert.equal(ob.maxy, 15, 'obuhvat do vrha velikih slova');
  // cm: tekst 12.5 u 1:50 je 2,5 mm na papiru (pravilo iz uputstva i lekcije)
  const cm = ST.list({ ent: [{ ...t, height: 12.5 }], jedinica: 'cm', n: 50 });
  assert.ok(blizu(vel(cm) * DOC.ARIAL_VELIKO, 2.5, 1e-3));
  assert.equal(cm.prazan, false, 'crtez samo sa tekstom nije prazan');
  assert.ok(!/<g class="sloj-vidljive"/.test(cm.svg), 'okvir teksta (za izbor) se ne stampa: tekst nije u grupi linija');
  // ugao: rotate(-90) oko pocetka teksta
  const r = ST.list({ ent: [{ ...t, rotation: Math.PI / 2 }], jedinica: 'mm', n: 1 });
  assert.match(r.svg, /class="tekst-crteza"[^>]*transform="rotate\(-90 /);
  assert.match(ST.list({ ent: [{ ...t, text: 'A & <B>' }], n: 1 }).svg, />A &amp; &lt;B&gt;<\/text>/);
});

test('f67 Studio: dugme Tekst, Uredi zaglavlje (dvoklik), polja IME i INDEKS u Štampi A4, razmak u tekstu, engleski naziv iz acad.cuix', () => {
  const html = procitaj('studio/index.html'), app = procitaj('studio/app.js');
  assert.match(html, /<button class="alat" data-k="TEXT" title="TEXT \(DT\)[^"]*"><svg class="ik"[^>]*>(?:(?!<\/svg>)[\s\S])*<\/svg><span class="natpis">Tekst<\/span><\/button>/);
  assert.match(html, /<dialog id="zaglavljeDlg"[^>]*>[\s\S]*id="zagIme"[\s\S]*id="zagIndeks"[\s\S]*id="zagVezba"[\s\S]*id="zagRazmera"[\s\S]*id="zagSacuvaj"/);
  assert.match(html, /id="stampaPoljaZag"[\s\S]*id="stampaIme"[\s\S]*id="stampaIndeks"[\s\S]*id="stampaRazmera"/, 'polja su iznad razmere');
  assert.match(app, /platno\.addEventListener\('dblclick'/);
  assert.match(app, /inp\.addEventListener\('dblclick', \(ev\) => \{ ev\.preventDefault\(\); otvoriZaglavlje\('IME'\); \}\)/, 'drugi klik dvoklika pada na polje za upis imena');
  assert.match(app, /if \(ev\.key === 'Enter' \|\| \(ev\.key === ' ' && !kucaTekst\(\)\)\)/, 'razmak je Enter, osim dok TEXT ceka red teksta');
  assert.match(app, /if \(\$\('zaglavljeDlg'\)\.open\) return;/, 'Enter i razmak u dijalogu ne idu komandnoj liniji');
  const J = require('../studio/jezik');
  assert.deepEqual(J.ALATI.TEXT, ['Single Line Text', 'TEXT']);
  assert.ok(procitaj('studio/cadlab.bundle.js').includes('ARIAL_VELIKO'), 'paket je ponovo sastavljen');
});

test('f67 kurikulum, uputstvo i lekcija: TEXT se uvodi u 4. nedelji; odeljci Zaglavlje, Tekst i Štampa A4', () => {
  const n4 = KUR.NEDELJE.find((x) => x.n === 4);
  assert.ok(n4.uvodi.includes('TEXT') && !n4.samoAutocad.includes('TEXT'));
  assert.deepEqual(KUR.nesklad(Object.keys(KOM.KOMANDE)), []);
  const u = procitaj('studio/uputstvo.html');
  for (const id of ['zaglavlje', 'tekst', 'stampa']) { assert.match(u, new RegExp(`<h2 id="${id}">`)); assert.match(u, new RegExp(`<a href="#${id}">`)); }
  assert.match(u, /<code>DT<\/code><\/td><td>Tekst<\/td>/);
  assert.match(u, /visina u crtežu = visina na papiru × razmera/);
  assert.match(procitaj('studio/lekcije.html'), /<h3 id="studio-stampa">/);
});

test('f67: razmak redova je izmeren u AutoCAD-u 2025 (TEXT, Enter ispod prethodnog)', () => {
  const red = (ime) => fs.readFileSync(path.join(__dirname, 'acad2025', 'text_2025.txt'), 'utf8').split(/\r?\n/).find((l) => l.includes('[' + ime + ']'));
  const y = (ime) => Number(/p=[^,]+,([\d.]+)/.exec(red(ime))[1]);
  const x = (ime) => Number(/p=([\d.]+),/.exec(red(ime))[1]);
  assert.ok(Math.abs(KOM.RAZMAK_REDOVA * 2.5 - (y('Red jedan') - y('Red dva'))) < 1e-3, 'visina 2.5');
  assert.ok(Math.abs(KOM.RAZMAK_REDOVA * 5 - (y('Visina pet') - y('Drugi red pet'))) < 1e-3, 'visina 5');
  assert.ok(Math.abs(KOM.RAZMAK_REDOVA * 5 - (x('Uspravno dva') - x('Uspravno'))) < 1e-3, 'uspravno');
});
