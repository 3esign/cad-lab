'use strict';
// F44: (1) red za slanje se vodi po studentu, ne po zapisu indeksa: paket sacuvan pod "91/26" salje se i posle
//      ponovne prijave kao "91/2026" (server od F44 prima isti indeks u drugom zapisu).
//      (2) stranica uputstva za studente (studio/uputstvo.html) i dugmad koja vode na nju.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const SL = require('../predaja/slanje.js');
const P = require('../katalog/projekcije.js');
const B = require('../tools/build-studio.js');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
/** Stari naziv pogleda kao cela rec (i u padezu); isto pravilo kao u f41. */
const STARI = /(?<!\p{L})(nacrt|tlocrt|bokocrt)(a|u|om|i|e)?(?!\p{L})/iu;

test('f44: kljuc studenta je broj/godina; isto pravilo kao kljuc zadatka u katalogu', () => {
  for (const z of ['91/26', '91/2026', '091/26', ' 91 / 26 ', '91-26', '91/26g', '91/2026OG']) {
    assert.equal(SL.kljucStudenta(z), '91/26', z);
    assert.equal(SL.kljucStudenta(z), P.kljucIndeksa(z), 'isti kljuc kao za mere zadatka: ' + z);
  }
  // godina i broj odlucuju; oblik bez godine ostaje doslovan
  for (const [a, b] of [['91/26', '91/25'], ['91/26', '92/26'], ['91/26', '91'], ['2024/0123', '123/24']]) assert.equal(SL.istiStudent(a, b), false, a + ' ~ ' + b);
  assert.equal(SL.kljucStudenta('86'), '86');
  assert.equal(SL.kljucStudenta('Primer'), 'primer');
  assert.equal(SL.istiStudent('91/2026', '91/26'), true);
});

test('f44: red — paketi studenta se nalaze pod svim zapisima njegovog indeksa, tudji ostaju po strani', () => {
  const red = {
    '91/26|V01': { tekst: '{"a":1}', vezba: 'V01', vreme: '2026-12-07T10:00:00.000Z', potpis: 'p1' },
    '91/2026|V02': { tekst: '{"a":2}', vezba: 'V02', vreme: '2026-12-07T09:00:00.000Z' },
    '91/25|V01': { tekst: '{"a":3}', vezba: 'V01', vreme: '2026-12-07T08:00:00.000Z' },
    '91|V01': { tekst: '{"a":4}', vezba: 'V01', vreme: '2026-12-07T08:00:00.000Z' },
    '091/26|V03': { vezba: 'V03' },   // bez teksta: nije paket
  };
  for (const prijava of ['91/26', '91/2026', '091/26g']) {
    const st = SL.stavkeStudenta(red, prijava);
    assert.deepEqual(st.map((x) => x.kljuc), ['91/2026|V02', '91/26|V01'], 'najstariji prvi, prijava ' + prijava);
    assert.equal(st[1].tekst, '{"a":1}'); assert.equal(st[1].potpis, 'p1');
  }
  assert.deepEqual(SL.stavkeStudenta(red, '91/25').map((x) => x.kljuc), ['91/25|V01']);
  assert.deepEqual(SL.stavkeStudenta(red, '91').map((x) => x.kljuc), ['91|V01']);
  assert.deepEqual(SL.stavkeStudenta(red, '7/26'), []);
  assert.deepEqual(SL.stavkeStudenta(null, '91/26'), []);
  // kljucevi jedne vezbe pod svim zapisima (nova verzija paketa zamenjuje staru bez obzira na zapis)
  red['091/26|V01'] = { tekst: '{}', vezba: 'V01' };
  assert.deepEqual(SL.kljuceviStudenta(red, '91/2026', 'V01').sort(), ['091/26|V01', '91/26|V01']);
  assert.deepEqual(SL.kljuceviStudenta(red, '91/2026', 'V02'), ['91/2026|V02']);
  assert.deepEqual(SL.kljuceviStudenta(red, '91/2026', 'V09'), []);
  assert.equal(SL.indeksIzKljucaReda('91/26|V01'), '91/26');
});

test('f44: paket sacuvan pod "91/26" odlazi posle prijave kao "91/2026" i izlazi iz reda pod svojim kljucem', async () => {
  const red = { '91/26|V01': { tekst: '{"crtez":1}', vezba: 'V01', vreme: '2026-12-07T10:00:00.000Z' } };
  const pozivi = [];
  const f = async (url, opcije) => { pozivi.push({ url, opcije }); return { ok: true, status: 200, json: async () => ({ ok: true, broj: 70, vezba: 'V01', indeks: '91/2026', vreme: '2026-12-07T20:00:00.000Z', sha256: 'c'.repeat(64) }) }; };
  const ishodi = [];
  const { prekid } = await SL.posaljiRed(f, 'https://s.example', 'tok', SL.stavkeStudenta(red, '91/2026'), (i) => ishodi.push(i));
  assert.equal(prekid, null);
  assert.equal(pozivi.length, 1);
  assert.equal(pozivi[0].opcije.body, '{"crtez":1}');
  assert.deepEqual(ishodi.map((i) => [i.kljuc, i.potvrda.broj]), [['91/26|V01', 70]]);
});

test('f44: zicanje — studio vodi red i potvrde po studentu; bundle nosi izmenu', () => {
  const app = procitaj('studio/app.js');
  assert.ok(app.includes('SL.stavkeStudenta(citajJson(SL.KLJUC_REDA, {}), pr.indeks)'), 'red prijavljenog studenta: svi zapisi njegovog indeksa');
  assert.ok(!app.includes('k.startsWith(pocetak)'), 'stari izbor po doslovnom zapisu je uklonjen');
  assert.ok(app.includes('for (const k of SL.kljuceviStudenta(red, pr.indeks, S.vezba)) delete red[k];'), 'nova verzija paketa zamenjuje staru pod bilo kojim zapisom');
  assert.ok(app.includes('for (const k of SL.kljuceviStudenta(citajJson(SL.KLJUC_REDA, {}), pr.indeks, S.vezba)) izReda(k);'), 'posle rucnog slanja iz reda izlaze svi zapisi te vezbe');
  assert.ok(app.includes('x.vezba === S.vezba && SL.istiStudent(x.indeks, S.indeks)'), 'potvrda vazi za studenta bez obzira na zapis');
  // izvan otiska crteza (koji namerno ostaje po zapisu, da stare potvrde vaze) nema poredjenja prijave po doslovnom zapisu, osim poruke o drugom indeksu
  const doslovno = app.split('\n').filter((l) => l.includes('SL.kljucIndeksa(pr.indeks)') && l.includes('SL.kljucIndeksa(S.indeks)'));
  assert.equal(doslovno.length, 2, 'ostaju samo preuzimanje zapisa iz prijave i poruka o drugom indeksu');
  assert.ok(doslovno[0].includes('SL.istiStudent(pr.indeks, S.indeks)'));
  const bundle = procitaj('studio/cadlab.bundle.js');
  assert.ok(bundle.includes('function stavkeStudenta(red, indeks)') && bundle.includes('function kljucStudenta(indeks)'));
});

test('f44: stranica uputstva postoji, pokriva tok rada i ne koristi stare nazive pogleda', () => {
  const u = procitaj('studio/uputstvo.html');
  assert.match(u, /<html lang="sr-Latn">/);
  assert.match(u, /<meta name="viewport" content="width=device-width, initial-scale=1/);
  for (const id of ['brzo', 'prijava', 'indeks', 'ekran', 'crtanje', 'pogledi', 'provera', 'predaja', 'pitanja', 'privatnost']) {
    assert.ok(u.includes(`<h2 id="${id}">`), 'odeljak #' + id);
    assert.ok(u.includes(`href="#${id}"`), 'sadrzaj vodi na #' + id);
  }
  for (const n of Object.values(P.NAZIVI_POGLEDA)) assert.ok(u.includes('<b>' + n + '</b>'), n);
  assert.doesNotMatch(u.replace(/<style>[\s\S]*?<\/style>/, ''), STARI);
  // ono sto student mora da zna: izbor pogleda, znacenje boja, potvrda prijema, cekanje, uredjaj, indeks sa godinom
  for (const re of [/Pre crtanja izaberi pogled/, /Crveno<\/span> na platnu je ono što nedostaje/, /Narandžasto<\/span> je višak/, /✓ Primljeno/, /⏳ Čeka slanje/,
    /Prijavi se ponovo QR kodom tima\. Predaja posle toga ode sama/, /Preuzmi \.cadpack/, /u pregledaču na uređaju na kome crtaš/, /<code>125\/2026<\/code> i <code>0125\/26<\/code> se vode kao <code>125\/26<\/code>/,
    /Uvek upiši godinu upisa/, /Nemam sliku, imam link iz QR koda/]) assert.match(u, re);
  // komande iz uputstva postoje u Studiju (dugme alata sa tim natpisom)
  const html = procitaj('studio/index.html');
  const dugmad = [...u.matchAll(/<tr><td><code>[^\n]*?<\/td><td>([^<]+)<\/td>/g)].flatMap((m) => m[1].split(' · '));
  assert.ok(dugmad.length >= 20, 'tabela komandi: ' + dugmad.length);
  for (const d of dugmad) assert.ok(new RegExp(`<button class="alat[^"]*" data-k="[A-Z]+"[^>]*>(?:<svg class="ik"[^>]*>(?:(?!</svg>)[\\s\\S])*</svg><span class="natpis">)?${d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:</span>)?</button>`).test(html), 'dugme alata „' + d + '“ postoji u Studiju');
  // unutrasnji linkovi vode na fajlove koji postoje
  for (const m of u.matchAll(/href="([^"#:]+)"/g)) {
    const cilj = m[1] === './' ? 'index.html' : m[1].replace(/\?.*$/, '');
    assert.ok(fs.existsSync(path.join(root, 'studio', cilj)), 'link ' + m[1]);
  }
  assert.doesNotMatch(u, /<script/, 'uputstvo je cista strana, bez skripti');
});

test('f44: dugmad ka uputstvu na ulazu i u Studiju; nova strana nosi oznaku verzije stila', () => {
  const ulaz = procitaj('studio/ulaz.html'), html = procitaj('studio/index.html'), u = procitaj('studio/uputstvo.html');
  assert.match(ulaz, /<a id="btnUputstvo" class="dugme" href="uputstvo\.html">Uputstvo: kako se koristi Studio<\/a>/);
  assert.ok(ulaz.indexOf('id="btnUputstvo"') < ulaz.indexOf('id="korak1"'), 'dugme je pre prvog koraka prijave, vidljivo bez skrolovanja');
  const dlg = html.slice(html.indexOf('<dialog id="kakoDlg"'), html.indexOf('</dialog>', html.indexOf('<dialog id="kakoDlg"')));
  assert.match(dlg, /<a id="celoUputstvo" class="dugme naglasak" href="uputstvo\.html" target="_blank" rel="noopener">Celo uputstvo<\/a>/);
  assert.match(u, /<a class="dugme naglasak" href="ulaz\.html">Prijava i ulaz<\/a>/);
  assert.ok(B.STRANE.includes('studio/uputstvo.html'));
  const v = B.verzija();
  assert.ok(u.includes(`"studio.css?v=${v}"`), 'studio/uputstvo.html: studio.css nema oznaku ' + v + ' — pokreni: npm run studio');
  assert.equal(B.saOznakom(u, v), u);
});
