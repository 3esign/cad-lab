'use strict';
// F45: lekcije Jedinice / Razmera / Stampa (studio/lekcije.html), racun u studio/razmera.js, samoprovera i dugmad.
// Brojevi iz lekcija se proveravaju i u pravom AutoCAD-u 2025: -PLOT crteza u cm u PDF, pa merenje PDF-a.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const cp = require('child_process');
const R = require('../studio/razmera.js');
const B = require('../tools/build-studio.js');
const DWG = require('../predaja/dwg.js');
const { kapijaKaoSkip } = require('./acad-kapija.cjs');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
/** Tekst strane bez stila i oznaka; oznaka postaje razmak, da celije tabele ostanu razdvojene. */
const bezOznaka = (html) => html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ');

test('f45: jedinica po milimetru papira — broj u polju "1 mm = ? units"', () => {
  assert.equal(R.jedinicaPoMm('mm', 100), 100);
  assert.equal(R.jedinicaPoMm('cm', 100), 10);
  assert.equal(R.jedinicaPoMm('m', 100), 0.1);
  assert.equal(R.jedinicaPoMm('cm', 50), 5);
  assert.equal(R.jedinicaPoMm('cm', 25), 2.5);
  assert.equal(R.jedinicaPoMm('m', 500), 0.5);
  assert.throws(() => R.jedinicaPoMm('inc', 100), /nepoznata jedinica/);
  for (const n of [0, -5, NaN, Infinity]) assert.throws(() => R.jedinicaPoMm('cm', n), /razmera/);
});

test('f45: viewport — razmera u listi i zapis za ZOOM ... XP', () => {
  assert.deepEqual(R.viewport('cm', 100), { faktor: 0.1, xp: '1/10xp', lista: '1:10' });
  assert.deepEqual(R.viewport('mm', 100), { faktor: 0.01, xp: '1/100xp', lista: '1:100' });
  assert.deepEqual(R.viewport('m', 100), { faktor: 10, xp: '10xp', lista: '10:1' });
  assert.deepEqual(R.viewport('cm', 50), { faktor: 0.2, xp: '1/5xp', lista: '1:5' });
  assert.deepEqual(R.viewport('m', 1000), { faktor: 1, xp: '1xp', lista: '1:1' });
  // faktor viewporta i broj za stampu iz Modela su reciprocni: isti crtez, isti papir
  for (const j of Object.keys(R.JEDINICE)) for (const n of R.RAZMERE) assert.ok(Math.abs(R.faktorViewporta(j, n) * R.jedinicaPoMm(j, n) - 1) < 1e-9, j + ' 1:' + n);
});

test('f45: mere — sta se kuca, sta pokazuje lenjir, tekst, kote, popravka pogresne jedinice', () => {
  assert.equal(R.uJedinice(8, 'cm'), 800);
  assert.equal(R.uJedinice(8, 'mm'), 8000);
  assert.equal(R.uJedinice(0.9, 'cm'), 90);
  assert.equal(R.uJedinice(0.9, 'm'), 0.9);
  assert.equal(R.naPapiru(5, 100), 50);
  assert.equal(R.naPapiru(8, 50), 160);
  assert.equal(R.visinaTeksta('cm', 100), 25);
  assert.equal(R.visinaTeksta('mm', 100), 250);
  assert.equal(R.visinaTeksta('m', 100), 0.25);
  assert.equal(R.visinaTeksta('cm', 50, 3.5), 17.5);
  assert.equal(R.dimscale('cm', 100), 10);
  assert.equal(R.popravka('mm', 'cm'), 0.1);
  assert.equal(R.popravka('m', 'cm'), 100);
  assert.equal(R.popravka('cm', 'mm'), 10);
  // duzina koja se kuca, podeljena brojem jedinica po milimetru, daje milimetre na papiru (za svaku kombinaciju)
  for (const j of Object.keys(R.JEDINICE)) for (const n of R.RAZMERE) assert.ok(Math.abs(R.uJedinice(5, j) / R.jedinicaPoMm(j, n) - R.naPapiru(5, n)) < 1e-9, j + ' 1:' + n);
  assert.equal(R.broj(0.25), '0,25'); assert.equal(R.brojAcad(0.25), '0.25'); assert.equal(R.broj(0.1 * 3), '0,3');
});

test('f45: list — okvir u Modelu, sta staje, raspored tri osnove za zadatak (A4, 1:100, 8 x 5 m)', () => {
  assert.deepEqual(R.list('A4', true), { sirina: 297, visina: 210, acad: 'ISO full bleed A4 (297.00 x 210.00 MM)' });
  assert.equal(R.list('A3', false).sirina, 297);
  assert.deepEqual(R.okvirUModelu('A4', true, 'cm', 100), { sirina: 2970, visina: 2100 });
  assert.deepEqual(R.okvirUModelu('A3', true, 'mm', 50), { sirina: 21000, visina: 14850 });
  assert.deepEqual(R.stajeNaList('A4', true, 100), { sirinaM: 27.7, visinaM: 19 });
  assert.deepEqual(R.stajeNaList('A3', true, 50), { sirinaM: 20, visinaM: 13.85 });
  const r = R.izracunaj({});   // podrazumevano je bas zadatak za ponedeljak
  assert.equal(r.jedinica, 'cm'); assert.equal(r.razmera, 100); assert.equal(r.papir, 'A4'); assert.equal(r.polozen, true);
  assert.equal(r.kucaSirina, 800); assert.equal(r.kucaDubina, 500); assert.equal(r.povrsina, 40);
  assert.equal(r.papirSirina, 80); assert.equal(r.papirDubina, 50);
  assert.equal(r.stampa, '1 mm = 10 units'); assert.equal(r.tekst, 25); assert.equal(r.dimscale, 10);
  assert.equal(r.raspored.polja.length, 3); assert.equal(r.raspored.staje, true);
  // osnove su na listu, unutar margine, i ne preklapaju se
  const l = r.raspored.list, p = r.raspored.polja;
  for (const a of p) assert.ok(a.x >= 10 && a.y >= 10 && a.x + a.sirina <= l.sirina - 10 && a.y + a.visina <= l.visina - 10, JSON.stringify(a));
  for (let i = 0; i < p.length; i++) for (let k = i + 1; k < p.length; k++)
    assert.ok(p[i].x + p[i].sirina <= p[k].x || p[k].x + p[k].sirina <= p[i].x || p[i].y + p[i].visina <= p[k].y || p[k].y + p[k].visina <= p[i].y, 'preklapanje ' + i + '/' + k);
  // sto ne staje, prijavljuje se: tri osnove u 1:50 ne staju na A4, a staju na A3 u 1:100
  assert.equal(R.izracunaj({ razmera: 50 }).raspored.staje, false);
  assert.equal(R.izracunaj({ papir: 'A3' }).raspored.staje, true);
  assert.equal(R.izracunaj({ sirinaM: 40, dubinaM: 30, komada: 1 }).raspored.staje, false);
  assert.throws(() => R.izracunaj({ sirinaM: 0 }), /pozitivne/);
  const svg = R.slikaLista(r);
  assert.match(svg, /^<svg [^>]*viewBox="-4 -4 305 218"/);
  assert.equal((svg.match(/<rect /g) || []).length, 2 + 3, 'list, margina i tri osnove');
  assert.ok(!svg.includes('#d33'), 'kad staje, nema crvenog');
  assert.ok(R.slikaLista(R.izracunaj({ razmera: 50 })).includes('#d33'), 'kad ne staje, osnova koja viri je crvena');
});

test('f45: samoprovera — deset pitanja, tacan odgovor postoji, brojevi se slazu sa racunom', () => {
  assert.equal(R.PITANJA.length, 10);
  assert.equal(new Set(R.PITANJA.map((p) => p.id)).size, 10, 'jedinstveni id');
  const poLekciji = {};
  for (const p of R.PITANJA) {
    assert.ok(p.pitanje && p.zasto && p.odgovori.length === 3, p.id);
    assert.ok(Number.isInteger(p.tacan) && p.tacan >= 0 && p.tacan < p.odgovori.length, p.id);
    assert.equal(new Set(p.odgovori).size, p.odgovori.length, p.id + ': odgovori se razlikuju');
    poLekciji[p.lekcija] = (poLekciji[p.lekcija] || 0) + 1;
    if (!p.racun) continue;
    let v = R[p.racun.funkcija](...p.racun.argumenti);
    if (p.racun.polje) v = v[p.racun.polje];
    const tacan = p.odgovori[p.tacan];
    assert.ok(tacan.includes(R.brojAcad(v)) || tacan === String(v), `${p.id}: tacan odgovor „${tacan}“ nosi izracunato ${v}`);
    for (let i = 0; i < p.odgovori.length; i++) if (i !== p.tacan) assert.notEqual(p.odgovori[i].replace(/[^\d.:]/g, ''), String(v), p.id + ': pogresan odgovor nosi tacan broj');
  }
  assert.deepEqual(Object.keys(poLekciji).sort(), ['jedinice', 'razmera', 'stampa']);
  for (const [l, n] of Object.entries(poLekciji)) assert.ok(n >= 3, l + ': ' + n + ' pitanja');
});

test('f45: strana lekcija — tri lekcije, kalkulator, samoprovera; brojevi u tekstu se slazu sa racunom', () => {
  const h = procitaj('studio/lekcije.html');
  assert.match(h, /<html lang="sr-Latn">/);
  assert.match(h, /<meta name="viewport" content="width=device-width, initial-scale=1/);
  for (const id of ['jedinice', 'razmera', 'stampa', 'kalkulator', 'greske', 'samoprovera']) {
    assert.ok(new RegExp(`<(h2|div class="karta") id="${id}"`).test(h), 'odeljak #' + id);
    assert.ok(h.includes(`href="#${id}"`), 'sadrzaj vodi na #' + id);
  }
  for (const id of ['brzi-put', 'layout', 'zadatak']) assert.ok(h.includes(`id="${id}"`), '#' + id);
  // polja kalkulatora koja cita lekcije.js
  const js = procitaj('studio/lekcije.js');
  for (const id of ['kJedinica', 'kRazmera', 'kPapir', 'kPolozaj', 'kSirina', 'kDubina', 'kKomada', 'kIshod', 'kSlika', 'kStaje', 'kProvera', 'kviz', 'kvizPonovo', 'kvizZbir']) {
    assert.ok(h.includes(`id="${id}"`), 'strana ima #' + id);
    assert.ok(js.includes(`'${id}'`), 'lekcije.js koristi #' + id);
  }
  for (const j of Object.keys(R.JEDINICE)) assert.ok(h.includes(`<option value="${j}"`), 'jedinica ' + j);
  for (const n of R.RAZMERE) assert.ok(h.includes(`<option value="${n}"`), 'razmera 1:' + n);
  for (const p of Object.keys(R.PAPIRI)) assert.ok(h.includes(`<option value="${p}"`), 'papir ' + p);
  assert.match(h, /<option value="cm" selected>/); assert.match(h, /<option value="100" selected>/); assert.match(h, /<option value="A3" selected>/);   // F75: Zadatak 1 je na A3 (Semir 12.12)
  // tabela "Tekst i kote" je isti racun kao kalkulator
  const t = bezOznaka(h).replace(/\s+/g, ' ');
  for (const j of Object.keys(R.JEDINICE)) {
    const k = R.brojAcad(R.jedinicaPoMm(j, 100)), red = new RegExp(`${j} ${k.replace('.', '\\.')} jedinic[ae] ${R.brojAcad(R.visinaTeksta(j, 100)).replace('.', '\\.')} ${R.brojAcad(R.dimscale(j, 100)).replace('.', '\\.')} ${R.viewport(j, 100).lista}`);
    assert.match(t, red, 'red tabele za ' + j);
  }
  // tabela razmera: 1 m na papiru i vikendica 8 x 5 m
  for (const n of [50, 100, 200, 500]) assert.ok(t.includes(`1:${n} ${R.broj(R.naPapiru(1, n))} mm ${R.broj(R.naPapiru(8, n))} × ${R.broj(R.naPapiru(5, n))} mm`), 'red razmere 1:' + n);
  // koraci stampe nose brojeve iz racuna i nazive polja iz AutoCAD-a 2025 (provereni u resursima programa: AcPltRes.dll, unitsRes.dll, AcDimRes.dll)
  const okvir = R.okvirUModelu('A4', true, 'cm', 100);
  assert.ok(h.includes(`<code>${okvir.sirina},${okvir.visina}</code>`), 'okvir lista u Modelu');
  const okvirA3 = R.okvirUModelu('A3', true, 'cm', 100);   // F75: brzi put za Zadatak 1 je polozen A3
  assert.ok(h.includes(`<code>${okvirA3.sirina},${okvirA3.visina}</code>`), 'okvir A3 u brzom putu');
  assert.ok(h.includes(`<code>${R.PAPIRI.A4.acad}</code>`) && h.includes(`<code>${R.PAPIRI.A3.acad}</code>`), 'nazivi papira');
  assert.ok(h.includes(`<code>1</code> mm = <code>${R.jedinicaPoMm('cm', 100)}</code> units`));
  assert.ok(h.includes(`<code>${R.viewport('cm', 100).xp}</code>`) && h.includes(`<code>${R.viewport('cm', 50).xp}</code>`));
  assert.ok(t.includes(`Zid od 5 m mora da meri tačno ${R.naPapiru(5, 100)} mm`));
  for (const naziv of ['Printer/plotter', 'Paper size', 'What to plot', 'Center the plot', 'Fit to paper', 'Plot style table (pen assignments)', 'Drawing orientation', 'Preview…', 'Page Setup Manager…',
    'Display locked', 'Units to scale inserted content', 'Use overall scale of', 'DWG To PDF.pc3', 'monochrome.ctb', 'acadiso.dwt', 'Actual size']) assert.ok(t.includes(naziv), 'naziv u lekciji: ' + naziv);
  // ekavica: bez ijekavskih oblika koji se najlakse potkradu
  assert.doesNotMatch(t, /(?<!\p{L})(mjer|uvijek|prije|poslije|gdje|dvije|cijel|lijev)/iu);
  // unutrasnji linkovi vode na fajlove koji postoje
  for (const m of h.matchAll(/(?:href|src)="([^"#:]+)(?:#[^"]*)?"/g)) {
    const cilj = m[1] === './' ? 'index.html' : m[1].replace(/\?.*$/, '');
    assert.ok(fs.existsSync(path.join(root, 'studio', cilj)), 'link ' + m[1]);
  }
  // lekcije ne ucitavaju bundle Studija (laka strana) i nista ne salju
  assert.ok(!/cadlab\.bundle\.js/.test(h));
  assert.doesNotMatch(js + procitaj('studio/razmera.js'), /fetch\(|XMLHttpRequest|localStorage|sendBeacon/);
});

test('f45: dugmad ka lekcijama (ulaz, uputstvo, Studio) i oznaka verzije na novoj strani', () => {
  const ulaz = procitaj('studio/ulaz.html'), u = procitaj('studio/uputstvo.html'), html = procitaj('studio/index.html'), h = procitaj('studio/lekcije.html');
  assert.match(ulaz, /<a id="btnLekcije" class="dugme" href="lekcije\.html">Lekcije: jedinice, razmera, štampa<\/a>/);
  assert.ok(ulaz.indexOf('id="btnLekcije"') < ulaz.indexOf('id="korak1"'), 'dugme je pre prvog koraka prijave');
  assert.ok(u.includes('<h2 id="lekcije">') && u.includes('href="#lekcije"'));
  for (const c of ['lekcije.html#jedinice', 'lekcije.html#razmera', 'lekcije.html#stampa', 'lekcije.html#kalkulator', 'lekcije.html#samoprovera']) assert.ok(u.includes(`href="${c}"`), c);
  const dlg = html.slice(html.indexOf('<dialog id="kakoDlg"'), html.indexOf('</dialog>', html.indexOf('<dialog id="kakoDlg"')));
  assert.match(dlg, /<a id="lekcijeLink" class="dugme" href="lekcije\.html" target="_blank" rel="noopener">Lekcije: razmera i štampa<\/a>/);
  for (const f of ['studio/razmera.js', 'studio/lekcije.js']) assert.ok(B.OZNACENI.includes(f), f);
  assert.ok(B.STRANE.includes('studio/lekcije.html'));
  const v = B.verzija();
  for (const f of ['studio.css', 'razmera.js', 'lekcije.js']) assert.ok(h.includes(`"${f}?v=${v}"`), `studio/lekcije.html: ${f} nema oznaku ${v} — pokreni: npm run studio`);
  assert.equal(B.saOznakom(h, v), h);
});

// ---- pravi AutoCAD 2025: crtez u cm, -PLOT u PDF, merenje PDF-a ----
const accore = DWG.nadjiAccoreconsole();
const sablon = path.join(process.env.LOCALAPPDATA || '', 'Autodesk/AutoCAD 2025/R25.0/enu/Template/acadiso.dwt');
const nemaAcad = !accore || !fs.existsSync(sablon) ? 'nema AutoCAD-a 2025 (accoreconsole ili acadiso.dwt) na ovom telu'
  : (DWG.razlogZabraneAccore() || false); // kapija: nocni prozor 01-05 h i slobodan commit (predaja/dwg.js)
/** Test sa pravim AutoCAD-om: skip kad kapija odbije pri ucitavanju (nemaAcad) ili pri samom pokretanju (tests/acad-kapija.cjs). */
const acadTest = (ime, fn) => test(ime, { skip: nemaAcad }, kapijaKaoSkip(fn));

/** Pusta skriptu kroz accoreconsole i vraca putanje (PDF tok) iz dobijenog PDF-a, u milimetrima. */
function stampajIMeri(ime, redovi) {
  const rad = fs.mkdtempSync(path.join(os.tmpdir(), 'cadlab-f45-' + ime + '-'));
  const win = (p) => path.resolve(p).split('/').join(path.sep);
  const pdf = win(path.join(rad, ime + '.pdf')), scr = path.join(rad, ime + '.scr');
  fs.writeFileSync(scr, redovi.map((r) => r === '<PDF>' ? pdf : r).join('\n') + '\n');
  const r = DWG.pokreniAccoreconsole(accore, ['/i', win(sablon), '/s', win(scr), '/l', 'en-US', '/isolate', 'svemir-f45-' + process.pid + '-' + ime, win(path.join(rad, 'acad-user'))],
    { env: { MSYS2_ARG_CONV_EXCL: '*' }, timeout: 200000, maxBuffer: 64 << 20, cwd: rad });
  assert.ok(fs.existsSync(pdf), 'AutoCAD nije napravio PDF\n' + Buffer.concat([r.stdout || Buffer.alloc(0)]).toString('utf16le').slice(-1500));
  const b = fs.readFileSync(pdf), s = b.toString('latin1');
  const kutija = /MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(s).slice(1).map(Number);
  let tok = '', i = 0;
  while ((i = s.indexOf('stream', i)) >= 0) {
    let a = i + 6; if (s[a] === '\r') a++; if (s[a] === '\n') a++;
    const k = s.indexOf('endstream', a); if (k < 0) break;
    try { tok += zlib.inflateSync(b.subarray(a, k)).toString('latin1') + '\n'; } catch (_) { /* nije sabijen tok */ }
    i = k + 9;
  }
  const km = /([\d.]+) 0 0 ([\d.]+) 0 0 cm/.exec(tok), mm = Number(km[1]) / 72 * 25.4;
  // deo sa crtezom (izmedju BDC i EMC); uspravne duzi: uzastopne tacke sa istim x
  const tacke = [...tok.matchAll(/^([\d.]+) ([\d.]+) [ml]$/gm)].map((m) => [Number(m[1]) * mm, Number(m[2]) * mm]);
  const duzi = [];
  for (let k = 1; k < tacke.length; k++) duzi.push({ dx: Math.abs(tacke[k][0] - tacke[k - 1][0]), dy: Math.abs(tacke[k][1] - tacke[k - 1][1]) });
  try { fs.rmSync(rad, { recursive: true, force: true }); } catch (_) { /* Windows ponekad drzi profil */ }
  return { list: [kutija[2] / 72 * 25.4, kutija[3] / 72 * 25.4], duzi };
}
const ima = (duzi, dx, dy) => duzi.some((d) => Math.abs(d.dx - dx) < 0.15 && Math.abs(d.dy - dy) < 0.15);

acadTest('f45: AutoCAD 2025 — brzi put iz Modela: crtez u cm, "1 mm = 10 units", zid 5 m meri 50 mm na A4', () => {
  const o = R.okvirUModelu('A4', true, 'cm', 100), k = R.jedinicaPoMm('cm', 100);
  const m = stampajIMeri('model', [
    `_.RECTANG 100,100 ${100 + R.uJedinice(8, 'cm')},${100 + R.uJedinice(5, 'cm')}`,
    '_.-PLOT', '_Y', 'Model', 'DWG To PDF.pc3', R.PAPIRI.A4.acad, '_M', '_L', '_N', '_W', '0,0', `${o.sirina},${o.visina}`, `1=${k}`, '_C', '_Y', 'monochrome.ctb', '_Y', '_A', '<PDF>', '_N', '_Y',
    '_.QUIT', '_Y']);
  assert.ok(Math.abs(m.list[0] - 297) < 0.3 && Math.abs(m.list[1] - 210) < 0.3, 'list ' + m.list);
  assert.ok(ima(m.duzi, 0, R.naPapiru(5, 100)), 'zid od 5 m nije 50 mm: ' + JSON.stringify(m.duzi.slice(0, 12)));
  assert.ok(ima(m.duzi, R.naPapiru(8, 100), 0), 'zid od 8 m nije 80 mm');
});

acadTest('f45: AutoCAD 2025 — Layout: viewport 1/10xp i stampa 1:1 na A3 daju istu meru', () => {
  const m = stampajIMeri('layout', [
    `_.RECTANG 100,100 ${100 + R.uJedinice(8, 'cm')},${100 + R.uJedinice(5, 'cm')}`,
    '_.LAYOUT _S Layout1', '_.ERASE _ALL ', '_.MVIEW 20,20 400,277', '_.MSPACE', '_.ZOOM ' + R.viewport('cm', 100).xp, '_.PSPACE',
    '_.-PLOT', '_Y', 'Layout1', 'DWG To PDF.pc3', R.PAPIRI.A3.acad, '_M', '_L', '_N', '_L', '1=1', '0,0', '_Y', 'monochrome.ctb', '_Y', '_N', '_N', '_N', '<PDF>', '_N', '_Y',
    '_.QUIT', '_Y']);
  assert.ok(Math.abs(m.list[0] - 420) < 0.3 && Math.abs(m.list[1] - 297) < 0.3, 'list ' + m.list);
  assert.ok(ima(m.duzi, 0, R.naPapiru(5, 100)), 'zid od 5 m nije 50 mm: ' + JSON.stringify(m.duzi.slice(0, 12)));
  assert.ok(ima(m.duzi, R.naPapiru(8, 100), 0), 'zid od 8 m nije 80 mm');
});
