'use strict';
// F57 (09.12.2026): svaka vežba ima „O vežbi“ (šta učiš, zašto je to važno, kako se radi), jednostavnim jezikom,
// u panelu Zadatak i na stranama sa koracima; svaka lekcija (jedinice, razmera, štampa) ima isti okvir na vrhu.
// Test drži tekst tačnim: ukucane komande postoje u Studiju, a tvrdnje o skrivenim ivicama slede iz modula projekcija.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const OBJ = require('../katalog/objasnjenja.js');
const { VEZBE } = require('../katalog/vezbe.js');
const RV = require('../katalog/vezbe-ravne.js');
const P = require('../katalog/projekcije.js');
const G = require('../katalog/grader.js');
const K = require('../studio/komande.js');
const STR = require('../tools/o-vezbi-strane.js');
const { MODULI } = require('../tools/build-studio.js');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const SVE = [...RV.RAVNE, ...VEZBE];
const tekstovi = (o) => [o.uci, o.zasto, ...o.kako];
const INDEKSI = ['91/26', '7/25', '133/26', '1/24', '250/26'];
const pogledi = (v, ind) => P.triProjekcije(P.teloZa(v, P.parametriZa(v, ind))).pogledi;
const nev = (e) => G.brojKomada(e, 'nevidljive');
const vid = (e) => G.brojKomada(e, 'vidljive');

test('F57: svaka vežba ima šta učiš, zašto i kako (3–5 tačaka), i nema objašnjenja za nepostojeću vežbu', () => {
  for (const v of SVE) {
    const o = OBJ.objasnjenjeVezbe(v.id);
    assert.ok(o, `${v.id} nema objašnjenje`);
    assert.ok(o.uci.length > 40 && o.zasto.length > 40, `${v.id}: uci i zasto su pune rečenice`);
    assert.ok(o.kako.length >= 3 && o.kako.length <= 5, `${v.id}: kako ima 3–5 tačaka`);
  }
  assert.deepEqual(Object.keys(OBJ.OBJASNJENJA).sort(), SVE.map((v) => v.id).sort());
});

test('F57: kratke rečenice (do 30 reči, prosek do 16), ekavica bez tipičnih ijekavskih oblika', () => {
  const duzine = [];
  for (const [id, o] of Object.entries(OBJ.OBJASNJENJA)) {
    for (const t of [...tekstovi(o), ...OBJ.TRI_POGLEDA.tekst]) {
      for (const r of t.replace(/`[^`]*`/g, 'X').split(/(?<=[.!?])\s+(?=[A-ZČĆŠĐŽ„↶`])/)) {
        const n = r.split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length;
        duzine.push(n);
        assert.ok(n <= 30, `${id}: predugačka rečenica (${n} reči): ${r}`);
      }
      assert.doesNotMatch(t, /\b(bijel|mjer|vrijem|lijev|pravilo se mijenja|cijel|prije)\w*/i, `${id}: ijekavica`);
    }
  }
  const prosek = duzine.reduce((a, b) => a + b, 0) / duzine.length;
  assert.ok(prosek <= 16, `prosečna rečenica ${prosek.toFixed(1)} reči`);
});

test('F57: svaka ukucana komanda (`X` ↵) postoji u Studiju; nazivi komandi velikim slovima su komande Studija', () => {
  const imena = new Set(Object.keys(K.KOMANDE));
  for (const [ime, k] of Object.entries(K.KOMANDE)) for (const a of k.alijasi || []) imena.add(a);
  const ODGOVORI = new Set(['D', 'R', 'N']);   // CIRCLE > Prečnik, CHAMFER > Dužine, FILLET > Poluprečnik, MIRROR > Ne
  for (const [id, o] of Object.entries(OBJ.OBJASNJENJA)) {
    for (const t of tekstovi(o)) {
      for (const m of t.matchAll(/`([A-Z]+)` ↵/g)) assert.ok(imena.has(m[1]) || ODGOVORI.has(m[1]), `${id}: \`${m[1]}\` ↵ ne postoji u Studiju`);
      for (const m of t.replace(/`[^`]*`/g, '').matchAll(/\b([A-Z]{4,})\b/g)) {
        assert.ok(imena.has(m[1]) || ['OSNAP', 'ORTHO'].includes(m[1]), `${id}: ${m[1]} nije komanda Studija`);
      }
    }
  }
});

test('F57: „isprekidano“ u objašnjenju vežbe tri projekcije znači da ona ima skrivene ivice, i obrnuto', () => {
  for (const v of VEZBE) {
    const pominje = tekstovi(OBJ.objasnjenjeVezbe(v.id)).some((t) => /isprekidan/i.test(t));
    for (const ind of INDEKSI) {
      const p = pogledi(v, ind);
      const ima = ['nacrt', 'tlocrt', 'bokocrt'].some((ime) => { const n = nev(p[ime]); return n.linija + n.krugova + n.lukova > 0; });
      assert.equal(pominje, ima, `${v.id} (${ind}): tekst ${pominje ? 'pominje' : 'ne pominje'} isprekidane linije, a skrivenih ivica ${ima ? 'ima' : 'nema'}`);
    }
  }
});

test('F57: brojevi linija iz objašnjenja važe za svaki indeks', () => {
  const V = (id) => VEZBE.find((v) => v.id === id);
  for (const ind of INDEKSI) {
    const p = (id) => pogledi(V(id), ind);
    assert.equal(nev(p('V05').bokocrt).linija, 1, 'V05: dno kanala skriveno u bočnom izgledu');
    assert.equal(nev(p('V02').bokocrt).linija, 1, 'V02: ivica stepena skrivena u bočnom izgledu');
    assert.equal(nev(p('V03').nacrt).linija, 1, 'V03: skrivena ivica spreda');
    for (const ime of ['tlocrt', 'bokocrt']) assert.equal(nev(p('V03')[ime]).linija, 0, `V03: u ${ime} sve pune`);
    assert.equal(nev(p('V07').bokocrt).linija, 2, 'V07: dve isprekidane u bočnom');
    for (const ime of ['nacrt', 'bokocrt']) {
      assert.equal(nev(p('V08')[ime]).linija, 2, 'V08: dve isprekidane');
      assert.equal(nev(p('V09')[ime]).linija, 3, 'V09: tri isprekidane');
      assert.equal(nev(p('V13')[ime]).linija, 2, 'V13: rupa kao dve isprekidane');
      assert.equal(nev(p('V15')[ime]).linija, 2, 'V15: rupa kao dve isprekidane');
      assert.equal(vid(p('V16')[ime]).lukova + vid(p('V16')[ime]).linija, 4, 'V16: zaobljenje spreda i sa strane nema liniju');
    }
    assert.equal(nev(p('V12').bokocrt).linija, 2, 'V12: dve skrivene u bočnom');
    assert.equal(vid(p('V17').nacrt).linija, 6, 'V17: pravougaonik i dve uspravne spreda');
    assert.equal(vid(p('V17').bokocrt).linija, 5, 'V17: jedna linija u bočnom');
    const os15 = vid(p('V15').tlocrt);
    assert.ok(os15.linija === 0 && os15.krugova === 2, 'V15: osnova su dva kruga bez prave');
  }
});

test('F57: osnova V10 su tačno dva pravougaonika koja se seku (trik iz objašnjenja)', () => {
  const v = VEZBE.find((x) => x.id === 'V10');
  for (const ind of INDEKSI) {
    const par = P.parametriZa(v, ind), e = pogledi(v, ind).tlocrt.vidljive;
    const x0 = Math.min(...e.flatMap((s) => [s.x1, s.x2])), y0 = Math.min(...e.flatMap((s) => [s.y1, s.y2]));
    const { a, b, c, d } = par, W = 2 * a + b, D = 2 * c + d;
    const rec = (xa, ya, xb, yb) => [[xa, ya, xb, ya], [xb, ya, xb, yb], [xb, yb, xa, yb], [xa, yb, xa, ya]]
      .map(([x1, y1, x2, y2]) => ({ x1: x1 + x0, y1: y1 + y0, x2: x2 + x0, y2: y2 + y0 }));
    const dva = [...rec(0, c, W, c + d), ...rec(a, 0, a + b, D)];
    assert.ok(G.nepokriveno(G.normalizuj(e), G.normalizuj(dva)).L < G.TOL, `${ind}: ništa ne nedostaje`);
    assert.ok(G.nepokriveno(G.normalizuj(dva), G.normalizuj(e)).L < G.TOL, `${ind}: nema viška`);
  }
});

test('F57/F85: Studio prikazuje „O vežbi“ ispod crteža zadatka, sklopljeno; modul je u paketu', () => {
  const html = procitaj('studio/index.html'), app = procitaj('studio/app.js');
  for (const id of ['oVezbi', 'oVezbiTelo']) assert.ok(html.includes(`id="${id}"`), id);
  // F85 (ideja 16.12.2026): crtež zadatka se vidi bez skrolovanja na 1920×1080, pa je okvir ispod crteža i sklopljen
  assert.ok(html.indexOf('id="zadatakSvg"') < html.indexOf('id="oVezbi"'), 'okvir je ispod crteža');
  assert.ok(!/<details id="oVezbi"[^>]*\bopen\b/.test(html), 'okvir je podrazumevano sklopljen');
  assert.match(app, /det\.open = otvoreneObj\(\)\.includes\(v\.id\);/);
  assert.ok(html.indexOf('id="zadatakSvg"') < html.indexOf('id="zadatakKoraci"'), 'koraci ostaju ispod crteža');
  assert.ok(MODULI.includes('katalog/objasnjenja.js'));
  assert.match(app, /R\('katalog\/objasnjenja\.js'\)/);
  assert.match(app, /prikaziObjasnjenje\(v\);/);
  // naglasak **tekst** je regularni izraz, a ne komentar /**...**/ (greška uhvaćena u e2e: ReferenceError g)
  assert.ok(app.includes(String.raw`saKodom(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')`), 'saNaglaskom');
  for (const naslov of ['Šta učiš', 'Zašto je to važno', 'Kako se radi']) assert.ok(app.includes(`'${naslov}'`), naslov);
  assert.ok(procitaj('studio/cadlab.bundle.js').includes('defs["katalog/objasnjenja.js"]'), 'bundle je izgrađen sa novim modulom');
});

test('F57: strane sa koracima (V00, V20) nose isti „Šta učiš / Zašto“ kao izvor', () => {
  const s = STR.strane();
  assert.deepEqual(s.map((x) => x.id).sort(), ['V00', 'V20']);
  for (const x of s) {
    const html = fs.readFileSync(x.fajl, 'utf8');
    assert.equal(STR.saOkvirom(html, x.id), html, `${x.id}: pokreni node tools/o-vezbi-strane.js`);
    assert.ok(html.indexOf(STR.POCETAK) > html.indexOf('class="svrha"'), `${x.id}: okvir je posle svrhe`);
  }
});

test('F57: svaka lekcija (jedinice, razmera, štampa) počinje okvirom šta učiš, zašto i kako vežbaš', () => {
  const html = procitaj('studio/lekcije.html');
  for (const id of ['jedinice', 'razmera', 'stampa']) {
    const i = html.indexOf(`<h2 id="${id}">`);
    assert.ok(i > 0, id);
    const posle = html.slice(i, html.indexOf('</div>', i));
    assert.match(posle, /<\/h2>\n {2}<div class="o-lekciji">/, `${id}: okvir odmah ispod naslova`);
    for (const deo of ['Šta učiš:', 'Zašto je to važno:', 'Kako vežbaš:']) assert.ok(posle.includes(deo), `${id}: ${deo}`);
  }
  assert.equal(html.split('class="o-lekciji"').length - 1, 3);
});
