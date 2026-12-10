'use strict';
// F49: odeljak "Lista razmera" u lekcijama — tabela mm naspram cm (stavka 1:100 je tacna samo za crtez u mm;
// u cm daje 1:1000, pa se za pravih 1:100 bira stavka 1:10). Oba reda tabele mere se u pravom AutoCAD-u 2025.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const cp = require('child_process');
const R = require('../studio/razmera.js');
const DWG = require('../predaja/dwg.js');
const { kapijaKaoSkip } = require('./acad-kapija.cjs');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const bezOznaka = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
/** Celije jedne tabele (po id-u), red po red, bez oznaka. */
function redovi(html, id) {
  const m = new RegExp(`<table id="${id}">([\\s\\S]*?)</table>`).exec(html);
  assert.ok(m, 'tabela #' + id);
  return [...m[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => c[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()));
}
/** Stavka liste "1:n" na crtezu u jedinici j: koliko mm na papiru meri duzina iz stvarnosti (m) i koja je to stvarna razmera. */
function stavka(j, n, metri) {
  const jedinica = R.uJedinice(metri, j), papir = jedinica / n;
  return { jedinica, papir, stvarna: Math.round(metri * 1000 / papir) };
}

test('f49: racun — stavka 1:100 je 1:100 samo za mm; u cm je 1:1000, a pravih 1:100 daje stavka 1:10', () => {
  assert.deepEqual(stavka('mm', 100, 5), { jedinica: 5000, papir: 50, stvarna: 100 });
  assert.deepEqual(stavka('cm', 100, 5), { jedinica: 500, papir: 5, stvarna: 1000 });
  assert.deepEqual(stavka('cm', 10, 5), { jedinica: 500, papir: R.naPapiru(5, 100), stvarna: 100 });
  assert.equal(R.viewport('mm', 100).lista, '1:100');
  assert.equal(R.viewport('cm', 100).lista, '1:10');
  for (const j of ['mm', 'cm']) assert.ok(R.uListiRazmera(R.viewport(j, 100).lista), j);
});

test('f49: strana — odeljak "Lista razmera" sa tabelom mm naspram cm; brojevi su iz racuna', () => {
  const h = procitaj('studio/lekcije.html');
  const gde = (s) => { const i = h.indexOf(s); assert.ok(i >= 0, s); return i; };
  // mesto: u Zabunama, posle tabele zabuna, pre spiska stavki i pre kalkulatora
  assert.ok(gde('<table id="tabelaZabune">') < gde('<h3 id="lista">') && gde('<h3 id="lista">') < gde('Lista razmera ima samo') && gde('Lista razmera ima samo') < gde('<h2 id="kalkulator">'));
  const odeljak = h.slice(gde('<h3 id="lista">'), gde('Lista razmera ima samo')), t = bezOznaka(odeljak);
  // prava razmera je receno pre tabele: 5 m u 1:100 je 5 cm (50 mm)
  const uvod = bezOznaka(odeljak.slice(0, odeljak.indexOf('<table')));
  assert.ok(uvod.includes(`zid od 5 m u razmeri 1:100 na papiru je uvek ${R.naPapiru(5, 100) / 10} cm (${R.naPapiru(5, 100)} mm)`), uvod);
  assert.ok(uvod.includes('1 mm papira = 100 jedinica crteža'), uvod);
  // tabela: zaglavlje i po red za mm i cm
  const tab = redovi(h, 'tabelaLista');
  assert.deepEqual(tab[0], ['Crtaš u', 'Zid od 5 m je', 'Stavka „1:100“ daje', 'Stvarna razmera', 'Za pravih 1:100 biraš']);
  assert.deepEqual(tab.slice(1).map((r) => r[0]), ['mm', 'cm']);
  for (const r of tab.slice(1)) {
    const s = stavka(r[0], 100, 5);
    assert.equal(r[1], `${s.jedinica} jedinica`, r[0]);
    assert.equal(r[2], `${s.jedinica} ÷ 100 = ${R.broj(s.papir)} mm`, r[0]);
    assert.ok(r[3].startsWith(`1:${s.stvarna},`), r[0] + ': ' + r[3]);
    assert.equal(r[4], `stavku ${R.viewport(r[0], 100).lista}`, r[0]);
  }
  assert.equal(tab[1][3], '1:100, tačno');
  assert.equal(tab[2][3], '1:1000, deset puta premalo');
  assert.match(h, /<tr class="istaknut"><td><b>cm<\/b><\/td>/, 'red za cm (nas crtez) je istaknut');
  // pomerene stavke: svaka navedena postoji u listi i daje navedenu razmeru za crtez u cm
  for (const n of [50, 100, 200]) {
    const naziv = R.viewport('cm', n).lista;
    assert.ok(R.uListiRazmera(naziv), naziv);
    assert.match(t, new RegExp(`stavka ${naziv} je (na papiru )?1:${n}(?!\\d)`), `stavka ${naziv} -> 1:${n}`);
  }
  // racun za stavku 1:10 i put bez liste nose brojeve iz racuna
  const k = R.faktor('cm', 100);
  assert.ok(t.includes(`1 mm papira = ${k} jedinica = ${k} cm = ${k * 10} mm stvarnosti`), t);
  assert.ok(t.includes(`${R.uJedinice(5, 'cm')} ÷ ${k} = ${R.naPapiru(5, 100)} mm`), t);
  assert.ok(t.includes(`1 mm = ${k} units`) && t.includes(R.viewport('cm', 100).xp));
  assert.ok(odeljak.includes('href="#faktor"') && h.includes('<h3 id="faktor">'));
  // do odeljka vode red u tabeli zabuna i "Zamka sa centimetrima" u lekciji Razmera; oba kazu sta je trebalo da izadje
  const redListe = redovi(h, 'tabelaZabune').find((r) => r[0].startsWith('Lista razmera'));
  assert.ok(redListe[2].includes(`izlazi 5 mm umesto ${R.naPapiru(5, 100)} mm`) && redListe[2].includes(`Stavka 1:10: ${R.naPapiru(5, 100)} mm`), redListe[2]);
  assert.match(h, /<tr><td><b>Lista razmera<\/b>[\s\S]*?<a href="#lista">Zašto\?<\/a><\/td>/);
  const zamka = /<div class="vazno"><b>Zamka sa centimetrima:<\/b>([\s\S]*?)<\/div>/.exec(h)[1];
  assert.ok(bezOznaka(zamka).includes(`izlazi dug 5 mm umesto ${R.naPapiru(5, 100)} mm: dobio si 1:1000`) && zamka.includes('href="#lista"'), zamka);
  assert.doesNotMatch(bezOznaka(h), /(?<!\p{L})(mjer|uvijek|prije|poslije|gdje|dvije|cijel|lijev)/iu);
});

// ---- pravi AutoCAD 2025 ----
const accore = DWG.nadjiAccoreconsole();
const sablon = path.join(process.env.LOCALAPPDATA || '', 'Autodesk/AutoCAD 2025/R25.0/enu/Template/acadiso.dwt');
const nemaAcad = !accore || !fs.existsSync(sablon) ? 'nema AutoCAD-a 2025 (accoreconsole ili acadiso.dwt) na ovom telu'
  : (DWG.razlogZabraneAccore() || false); // kapija: nocni prozor 01-05 h i slobodan commit (predaja/dwg.js)
/** Test sa pravim AutoCAD-om: skip kad kapija odbije pri ucitavanju (nemaAcad) ili pri samom pokretanju (tests/acad-kapija.cjs). */
const acadTest = (ime, fn) => test(ime, { skip: nemaAcad }, kapijaKaoSkip(fn));
const win = (p) => path.resolve(p).split('/').join(path.sep);

/** Pusta skriptu kroz accoreconsole. <PDF:ime> u redovima postaje putanja u radnom folderu. */
function pokreni(ime, redovi_, obrada) {
  const rad = fs.mkdtempSync(path.join(os.tmpdir(), 'cadlab-f49-' + ime + '-'));
  try {
    const fajl = (n) => win(path.join(rad, n + '.pdf'));
    const scr = path.join(rad, ime + '.scr');
    fs.writeFileSync(scr, redovi_.map((r) => r.replace(/<PDF:([\w-]+)>/g, (_, n) => fajl(n))).join('\n') + '\n');
    const r = DWG.pokreniAccoreconsole(accore, ['/i', win(sablon), '/s', win(scr), '/l', 'en-US', '/isolate', 'svemir-f49-' + process.pid + '-' + ime, win(path.join(rad, 'acad-user'))],
      { env: { MSYS2_ARG_CONV_EXCL: '*' }, timeout: 200000, maxBuffer: 64 << 20, cwd: rad });
    const ispis = Buffer.concat([r.stdout || Buffer.alloc(0)]).toString('utf16le').replace(/\r/g, '');
    return obrada({ ispis, pdf: (n) => duziIzPdf(fajl(n), ispis) });
  } finally { try { fs.rmSync(rad, { recursive: true, force: true }); } catch (_) { /* Windows ponekad drzi profil */ } }
}
/** Duzi crteza iz PDF-a, u milimetrima. Putanja za odsecanje (ivica prozora stampe) se ne racuna. */
function duziIzPdf(p, ispis) {
  assert.ok(fs.existsSync(p), 'AutoCAD nije napravio PDF ' + path.basename(p) + '\n' + ispis.slice(-1500));
  const b = fs.readFileSync(p), s = b.toString('latin1');
  let tok = '', i = 0;
  while ((i = s.indexOf('stream', i)) >= 0) {
    let a = i + 6; if (s[a] === '\r') a++; if (s[a] === '\n') a++;
    const k = s.indexOf('endstream', a); if (k < 0) break;
    try { tok += zlib.inflateSync(b.subarray(a, k)).toString('latin1') + '\n'; } catch (_) { /* nije sabijen tok */ }
    i = k + 9;
  }
  const mm = Number(/([\d.]+) 0 0 ([\d.]+) 0 0 cm/.exec(tok)[1]) / 72 * 25.4;
  const crtez = [...tok.matchAll(/BDC([\s\S]*?)EMC/g)].map((m) => m[1]).join('\nX\n');
  const duzi = []; let pret = null;
  for (const m of crtez.matchAll(/^(-?[\d.]+) (-?[\d.]+) ([ml])$/gm)) {
    const t = [Number(m[1]) * mm, Number(m[2]) * mm];
    if (m[3] === 'l' && pret) duzi.push({ dx: Math.abs(t[0] - pret[0]), dy: Math.abs(t[1] - pret[1]) });
    pret = t;
  }
  return duzi;
}
const ima = (duzi, dx, dy) => duzi.some((d) => Math.abs(d.dx - dx) < 0.15 && Math.abs(d.dy - dy) < 0.15);
/** Stampa iz Modela u PDF na polozen A4: prozor (u jedinicama crteza) i razmera "mm papira : jedinice crteza". */
const izModela = (pdf, prozor, razmera) => ['_.-PLOT', '_Y', 'Model', 'DWG To PDF.pc3', R.PAPIRI.A4.acad, '_M', '_L', '_N', '_W', '0,0', prozor, razmera, '_C', '_Y', 'monochrome.ctb', '_Y', '_A', `<PDF:${pdf}>`, '_N', '_Y'];

acadTest('f49: AutoCAD 2025 — stavka 1:100: crtez u mm (zid 5000) daje 50 mm, crtez u cm (zid 500) daje 5 mm; stavka 1:10 u cm daje 50 mm', () => {
  const mm = stavka('mm', 100, 5), cm = stavka('cm', 100, 5), cm10 = stavka('cm', 10, 5);
  pokreni('lista', ['(setvar "CMDECHO" 1)',
    // ista kuca 8 x 5 m, prvo u milimetrima
    '_.RECTANG 1000,1000 9000,6000', ...izModela('mm-100', '29700,21000', '1:100'),
    // pa u centimetrima
    '_.ERASE _ALL ', '_.RECTANG 100,100 900,600', ...izModela('cm-100', '2970,2100', '1:100'), ...izModela('cm-10', '2970,2100', '1:10'),
    '_.QUIT', '_Y'], ({ ispis, pdf }) => {
    assert.match(ispis, /Enter plot scale \(Plotted Millimeters=Drawing Units\)/, 'razmera stampe je "mm papira = jedinice crteza"');
    const a = pdf('mm-100'), b = pdf('cm-100'), c = pdf('cm-10');
    assert.ok(ima(a, 0, mm.papir) && ima(a, R.naPapiru(8, 100), 0), 'mm, stavka 1:100: zid od 5 m je 50 mm (1:100) ' + JSON.stringify(a.slice(0, 6)));
    assert.ok(ima(b, 0, cm.papir) && ima(b, 8, 0) && !ima(b, 0, mm.papir), 'cm, stavka 1:100: zid od 5 m je 5 mm (1:1000) ' + JSON.stringify(b.slice(0, 6)));
    assert.ok(ima(c, 0, cm10.papir) && ima(c, R.naPapiru(8, 100), 0), 'cm, stavka 1:10: zid od 5 m je 50 mm (1:100) ' + JSON.stringify(c.slice(0, 6)));
    assert.equal(mm.papir, 50); assert.equal(cm.papir, 5); assert.equal(cm10.papir, 50);
  });
});
