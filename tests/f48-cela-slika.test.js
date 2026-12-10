'use strict';
// F48: lekcije dopunjene celom slikom, faktorom, zabunama i kontrolnom listom. Tvrdnje iz odeljka "Zabune"
// mere se u pravom AutoCAD-u 2025 (accoreconsole): lista razmera, UNITS/INSUNITS, SCALE, LTSCALE iz Modela i sa Layout-a.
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
const bezOznaka = (html) => html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
/** Tekst jedne tabele (po id-u), red po red, bez oznaka. */
function redovi(html, id) {
  const m = new RegExp(`<table id="${id}">([\\s\\S]*?)</table>`).exec(html);
  assert.ok(m, 'tabela #' + id);
  return [...m[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => c[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()));
}

test('f48: racun — faktor, LTSCALE po putu stampe, lista razmera', () => {
  assert.equal(R.faktor('cm', 100), 10);
  assert.equal(R.faktor('mm', 100), 100);
  assert.equal(R.faktor('m', 100), 0.1);
  for (const j of Object.keys(R.JEDINICE)) for (const n of R.RAZMERE) assert.equal(R.faktor(j, n), R.jedinicaPoMm(j, n), j + ' 1:' + n);
  assert.equal(R.LTSCALE_PAPIR, 0.5);
  assert.equal(R.ltscaleModel('cm', 100), 5);
  assert.equal(R.ltscaleModel('cm', 50), 2.5);
  assert.equal(R.ltscaleModel('mm', 100), 50);
  assert.equal(R.ltscaleModel('m', 100), 0.05);
  assert.equal(R.LISTA_RAZMERA.length, 17);
  // razmere koje lekcije koriste za crtez u cm jesu u listi; 1:25 (stavka 1:2.5) i 1:200 za mm nisu
  for (const n of [20, 50, 100, 200, 500]) assert.ok(R.uListiRazmera(R.viewport('cm', n).lista), 'cm 1:' + n);
  assert.equal(R.uListiRazmera(R.viewport('cm', 25).lista), false);
  assert.equal(R.uListiRazmera(R.viewport('mm', 200).lista), false);
  assert.equal(R.uListiRazmera(R.viewport('m', 100).lista), true);
  const r = R.izracunaj({});
  assert.equal(r.faktor, 10); assert.equal(r.ltscale, 5); assert.equal(r.ltscaleLayout, 0.5); assert.equal(r.viewportUListi, true);
  assert.equal(R.izracunaj({ razmera: 25 }).viewportUListi, false);
});

test('f48: strana — cela slika, faktor, kontrolna lista i zabune postoje i vode iz sadrzaja', () => {
  const h = procitaj('studio/lekcije.html'), t = bezOznaka(h);
  for (const id of ['slika', 'zabune']) assert.ok(h.includes(`<h2 id="${id}">`), 'odeljak #' + id);
  for (const id of ['faktor', 'kontrola']) assert.ok(h.includes(`<h3 id="${id}">`), 'pododeljak #' + id);
  const sadrzaj = h.slice(h.indexOf('<nav class="sadrzaj"'), h.indexOf('</nav>'));
  for (const id of ['slika', 'kontrola', 'zabune']) assert.ok(sadrzaj.includes(`href="#${id}"`), 'sadrzaj vodi na #' + id);
  // redosled: slika pre prve lekcije, kontrolna lista i zabune posle stampe, pre kalkulatora
  const gde = (s) => { const i = h.indexOf(s); assert.ok(i >= 0, s); return i; };
  assert.ok(gde('<h2 id="slika">') < gde('<h2 id="jedinice">'));
  assert.ok(gde('<h2 id="stampa">') < gde('<h3 id="kontrola">') && gde('<h3 id="kontrola">') < gde('<h2 id="zabune">') && gde('<h2 id="zabune">') < gde('<h2 id="kalkulator">'));
  // cetiri recenice i crtez sa brojevima iz racuna
  const slika = h.slice(gde('<h2 id="slika">'), gde('<h3 id="faktor">'));
  assert.equal((slika.match(/<li>/g) || []).length, 4, 'cetiri recenice');
  const svg = /<svg[\s\S]*?<\/svg>/.exec(slika)[0];
  assert.match(svg, /role="img"/); assert.match(svg, /<title id="slikaNaslov">/); assert.match(svg, /<desc id="slikaOpis">/);
  const st = svg.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.ok(st.includes(String(R.uJedinice(8, 'cm'))) && st.includes(String(R.uJedinice(5, 'cm'))), 'mere kuce u Modelu');
  assert.ok(st.includes(`÷ faktor ${R.faktor('cm', 100)}`) && st.includes(`1 mm papira = ${R.faktor('cm', 100)} jedinica`));
  assert.ok(st.includes(`kuća = ${R.naPapiru(8, 100)} × ${R.naPapiru(5, 100)} mm`) && st.includes(`zid od 5 m meri ${R.naPapiru(5, 100)} mm`));
  assert.ok(st.includes(`A4 = ${R.list('A4', true).sirina} × ${R.list('A4', true).visina} mm`));
  // list i kuca na crtezu su u istoj razmeri (1/3 px po mm)
  const list = /<rect class="s-list"[^>]*width="([\d.]+)" height="([\d.]+)"/.exec(svg), kuce = [...svg.matchAll(/<rect class="s-kuca"[^>]*width="([\d.]+)" height="([\d.]+)"/g)];
  assert.ok(Math.abs(list[1] / 297 - list[2] / 210) < 1e-3);
  assert.ok(Math.abs(kuce[1][1] / 80 - list[1] / 297) < 2e-3 && Math.abs(kuce[1][2] / 50 - list[1] / 297) < 2e-3, 'kuca na papiru u razmeri lista');
  assert.ok(Math.abs(kuce[0][1] / kuce[0][2] - 800 / 500) < 1e-9, 'kuca u Modelu 8 : 5');
  // crtez se boji bojom teksta (cita se i u stampi) i ne nosi upisane boje
  assert.doesNotMatch(svg, /fill="#|stroke="#/);
  assert.match(h, /\.cela-slika text \{[^}]*fill: currentColor/);
  // kontrolna lista: sest koraka sa brojevima iz racuna
  const kontrola = h.slice(gde('<h3 id="kontrola">'), gde('<h2 id="zabune">'));
  assert.equal((kontrola.match(/<li>/g) || []).length, 6);
  const kt = bezOznaka(kontrola);
  assert.ok(kt.includes(`Distance = ${R.uJedinice(5, 'cm')}.00`) && kt.includes(`100 ÷ 10 = ${R.faktor('cm', 100)}`));
  assert.ok(kt.includes(`Tekst ${R.visinaTeksta('cm', 100)} , DIMSCALE ${R.dimscale('cm', 100)}`), kt);
  assert.ok(kt.includes(`LTSCALE ${R.ltscaleModel('cm', 100)} iz Modela, ${R.LTSCALE_PAPIR} na Layout-u`));
  assert.ok(kt.includes(`1 mm = ${R.faktor('cm', 100)} units`) && kt.includes(R.viewport('cm', 100).xp) && kt.includes(`zid od 5 m je ${R.naPapiru(5, 100)} mm`));
  assert.ok(t.includes('Precision: 0.00') && !t.includes('Precision: 0 '), 'lekcija trazi dve decimale, ne Precision 0');
  assert.doesNotMatch(t, /(?<!\p{L})(mjer|uvijek|prije|poslije|gdje|dvije|cijel|lijev)/iu);
});

test('f48: tabele faktora — svaki broj je iz racuna', () => {
  const h = procitaj('studio/lekcije.html');
  const f = redovi(h, 'tabelaFaktor'), k = R.faktor('cm', 100), o = R.okvirUModelu('A4', true, 'cm', 100);
  assert.equal(f.length, 8, 'zaglavlje i sedam mesta');
  const red = (pocetak) => { const r = f.find((x) => x[0].startsWith(pocetak)); assert.ok(r, pocetak); return r[1]; };
  assert.equal(red('Štampa iz Modela'), `1 mm = ${k} units`);
  assert.ok(red('Viewport').endsWith(R.viewport('cm', 100).xp));
  assert.equal(red('Okvir lista A4'), `${o.sirina},${o.visina}`);
  assert.equal(red('Tekst visok'), `visina ${R.visinaTeksta('cm', 100)}`);
  assert.equal(red('Kote'), `DIMSCALE ${R.dimscale('cm', 100)}`);
  assert.equal(red('Isprekidane linije, štampa iz Modela'), `LTSCALE ${R.ltscaleModel('cm', 100)}`);
  assert.equal(red('Isprekidane linije na Layout-u'), `LTSCALE ${R.LTSCALE_PAPIR}`);
  const t = redovi(h, 'tabelaRazmere');
  assert.deepEqual(t.slice(1).map((r) => r[0]), ['1:50', '1:100', '1:200']);
  for (const r of t.slice(1)) {
    const n = Number(r[0].slice(2));
    assert.deepEqual(r.slice(1), [R.brojAcad(R.faktor('cm', n)), `1 mm = ${R.brojAcad(R.faktor('cm', n))} units`, R.viewport('cm', n).xp, R.brojAcad(R.visinaTeksta('cm', n)), R.brojAcad(R.dimscale('cm', n)), R.brojAcad(R.ltscaleModel('cm', n))], '1:' + n);
  }
  // lista razmera u tekstu je ista kao u racunu
  const z = bezOznaka(h.slice(h.indexOf('<h2 id="zabune">'), h.indexOf('<h2 id="kalkulator">')));
  assert.ok(z.includes(`Lista razmera ima samo ${R.LISTA_RAZMERA.length} stavki: ` + R.LISTA_RAZMERA.slice(0, -1).join(', ') + ' i ' + R.LISTA_RAZMERA[R.LISTA_RAZMERA.length - 1] + '.'), 'lista razmera u tekstu');
  assert.equal(redovi(h, 'tabelaZabune').length, 8, 'zaglavlje i sedam mesta');
  // kalkulator pokazuje faktor i oba LTSCALE-a
  const js = procitaj('studio/lekcije.js');
  for (const s of ["red('Faktor'", 'r.ltscaleLayout', 'r.viewportUListi']) assert.ok(js.includes(s), 'lekcije.js: ' + s);
});

// ---- pravi AutoCAD 2025 ----
const accore = DWG.nadjiAccoreconsole();
const sablon = path.join(process.env.LOCALAPPDATA || '', 'Autodesk/AutoCAD 2025/R25.0/enu/Template/acadiso.dwt');
const nemaAcad = !accore || !fs.existsSync(sablon) ? 'nema AutoCAD-a 2025 (accoreconsole ili acadiso.dwt) na ovom telu'
  : (DWG.razlogZabraneAccore() || false); // kapija: nocni prozor 01-05 h i slobodan commit (predaja/dwg.js)
/** Test sa pravim AutoCAD-om: skip kad kapija odbije pri ucitavanju (nemaAcad) ili pri samom pokretanju (tests/acad-kapija.cjs). */
const acadTest = (ime, fn) => test(ime, { skip: nemaAcad }, kapijaKaoSkip(fn));
const win = (p) => path.resolve(p).split('/').join(path.sep);

/** Pusta skriptu kroz accoreconsole. <PDF:ime> i <DWG:ime> u redovima postaju putanje u radnom folderu. */
function pokreni(ime, redovi_, obrada) {
  const rad = fs.mkdtempSync(path.join(os.tmpdir(), 'cadlab-f48-' + ime + '-'));
  try {
    const fajl = (n, nast) => win(path.join(rad, n + nast));
    const scr = path.join(rad, ime + '.scr');
    fs.writeFileSync(scr, redovi_.map((r) => r.replace(/<PDF:([\w-]+)>/g, (_, n) => fajl(n, '.pdf')).replace(/<DWG:([\w-]+)>/g, (_, n) => fajl(n, '.dwg'))).join('\n') + '\n');
    const r = DWG.pokreniAccoreconsole(accore, ['/i', win(sablon), '/s', win(scr), '/l', 'en-US', '/isolate', 'svemir-f48-' + process.pid + '-' + ime, win(path.join(rad, 'acad-user'))],
      { env: { MSYS2_ARG_CONV_EXCL: '*' }, timeout: 200000, maxBuffer: 64 << 20, cwd: rad });
    const ispis = Buffer.concat([r.stdout || Buffer.alloc(0)]).toString('utf16le').replace(/\r/g, '');
    return obrada({ ispis, rez: ispis.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('REZ ')).map((l) => l.slice(4)), pdf: (n) => duziIzPdf(fajl(n, '.pdf'), ispis) });
  } finally { try { fs.rmSync(rad, { recursive: true, force: true }); } catch (_) { /* Windows ponekad drzi profil */ } }
}
/** Duzi crteza iz PDF-a, u milimetrima (y od donje ivice lista). Putanja za odsecanje (ivica prozora stampe) se ne racuna. */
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
    if (m[3] === 'l' && pret) duzi.push({ x1: pret[0], y1: pret[1], x2: t[0], y2: t[1], dx: Math.abs(t[0] - pret[0]), dy: Math.abs(t[1] - pret[1]) });
    pret = t;
  }
  return duzi;
}
const ima = (duzi, dx, dy) => duzi.some((d) => Math.abs(d.dx - dx) < 0.15 && Math.abs(d.dy - dy) < 0.15);
/** Vodoravne crtice na visini y lista (mm), sleva nadesno: duzine i razmaci. */
function crtice(duzi, y) {
  const v = duzi.filter((d) => d.dy < 0.02 && Math.abs(d.y1 - y) < 0.3).map((d) => [Math.min(d.x1, d.x2), Math.max(d.x1, d.x2)]).sort((p, q) => p[0] - q[0]);
  return { duzine: v.map((d) => d[1] - d[0]), razmaci: v.slice(1).map((d, k) => d[0] - v[k][1]) };
}
const REZ = '(defun rez (s) (princ (strcat "\\nREZ " s "\\n")) (princ))';
const KRAJ = ['_.QUIT', '_Y'];
const A4 = R.PAPIRI.A4.acad, A3 = R.PAPIRI.A3.acad;
const izModela = (pdf, razmera) => ['_.-PLOT', '_Y', 'Model', 'DWG To PDF.pc3', A4, '_M', '_L', '_N', '_W', '0,0', '2970,2100', razmera, '_C', '_Y', 'monochrome.ctb', '_Y', '_A', `<PDF:${pdf}>`, '_N', '_Y'];
const saLayouta = (pdf) => ['_.-PLOT', '_Y', 'Layout1', 'DWG To PDF.pc3', A3, '_M', '_L', '_N', '_L', '1=1', '0,0', '_Y', 'monochrome.ctb', '_Y', '_N', '_N', '_N', `<PDF:${pdf}>`, '_N', '_Y'];
/** Kuca 800 x 500 u cm i isprekidana linija (HIDDEN iz acadiso.lin) od 5 m na y = 1000. */
const CRTEZ = ['_.-LINETYPE _L HIDDEN acadiso.lin ', '_.RECTANG 100,100 900,600', '_.LINE 100,1000 600,1000 ', '(command "_.CHPROP" (entlast) "" "_LT" "HIDDEN" "")'];
/** Sara HIDDEN u acadiso.lin: crtica 6.35, razmak 3.175 (u jedinicama, pri LTSCALE 1). */
const HIDDEN = { crtica: 6.35, razmak: 3.175 };
const blizu = (a, b, tol) => Math.abs(a - b) < (tol == null ? 0.15 : tol);
/** Linija je isprekidana sarom HIDDEN uvecanom k puta: unutrasnje crtice i razmaci su te duzine. */
function jeIsprekidana(c, k) {
  return c.duzine.length >= 4 && c.duzine.slice(1, -1).every((d) => blizu(d, HIDDEN.crtica * k)) && c.razmaci.every((d) => blizu(d, HIDDEN.razmak * k));
}

acadTest('f48: AutoCAD 2025 — acadiso.dwt: lista razmera je ona iz lekcije; LTSCALE 1, PSLTSCALE 1, INSUNITS 4', () => {
  pokreni('lista', [REZ, ...['INSUNITS', 'LTSCALE', 'PSLTSCALE', 'LUPREC', 'DIMSCALE'].map((n) => `(rez (strcat "${n}=" (vl-princ-to-string (getvar "${n}"))))`),
    '(setvar "CMDECHO" 1)', '_.-SCALELISTEDIT', '?', '_E', ...KRAJ], ({ ispis, rez }) => {
    assert.deepEqual(rez, ['INSUNITS=4', 'LTSCALE=1.0', 'PSLTSCALE=1', 'LUPREC=4', 'DIMSCALE=1.0']);
    // red liste: " 6: 1:10      1      10      0.1" = redni broj, naziv, mm papira, jedinice crteza, odnos
    const lista = [...ispis.matchAll(/^\s*\d+:\s+(\S+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*$/gm)].map((m) => ({ naziv: m[1], papir: Number(m[2]), crtez: Number(m[3]) }));
    assert.deepEqual(lista.map((s) => s.naziv), R.LISTA_RAZMERA);
    for (const s of lista) assert.equal(s.naziv, `${s.papir}:${s.crtez}`, 'naziv stavke je "papir : crtez"');
  });
});

acadTest('f48: AutoCAD 2025 — crtez u cm: stavka 1:100 daje zid od 5 mm, 1:10 daje 50 mm; UNITS (INSUNITS) ne menja ni crtez ni stampu; LTSCALE 5 iz Modela', () => {
  const duz = '(rez (strcat "DUZINA=" (rtos (distance (cdr (assoc 10 (entget ln))) (cdr (assoc 11 (entget ln)))) 2 4) " INSUNITS=" (itoa (getvar "INSUNITS"))))';
  pokreni('model', [REZ, '(setvar "CMDECHO" 1)', ...CRTEZ, '(setq ln (entlast))', duz,
    ...izModela('lista100', '1:100'), ...izModela('mm', '1:10'),
    '(setvar "INSUNITS" 5)', duz, `(setvar "LTSCALE" ${R.ltscaleModel('cm', 100)})`, '_.REGEN', ...izModela('cm', '1=' + R.faktor('cm', 100)),
    '(setvar "LUPREC" 0)', '_.DIST 0,0 499.6,0', '(setvar "LUPREC" 2)', '_.DIST 0,0 499.6,0', ...KRAJ], ({ ispis, rez, pdf }) => {
    assert.match(ispis, /Enter plot scale \(Plotted Millimeters=Drawing Units\)/, 'papir se racuna u milimetrima');
    assert.deepEqual(rez, ['DUZINA=500 INSUNITS=4', 'DUZINA=500 INSUNITS=5'], 'INSUNITS ne menja duzinu');
    const stavka100 = pdf('lista100'), mm = pdf('mm'), cm = pdf('cm');
    assert.ok(ima(stavka100, 0, 5) && ima(stavka100, 8, 0) && !ima(stavka100, 0, 50), 'stavka 1:100 na crtezu u cm: zid od 5 m je 5 mm');
    for (const [n, d] of [['INSUNITS 4, 1:10', mm], ['INSUNITS 5, 1=10', cm]]) assert.ok(ima(d, 0, R.naPapiru(5, 100)) && ima(d, R.naPapiru(8, 100), 0), n + ': zid od 5 m je 50 mm');
    // isprekidana linija na y = 1000 jedinica = 100 mm od donje ivice lista
    const pre = crtice(mm, 100), posle = crtice(cm, 100);
    assert.ok(jeIsprekidana(pre, 1 / R.faktor('cm', 100)), 'LTSCALE 1: crtice 0,6 mm ' + JSON.stringify(pre.duzine.slice(0, 5)));
    assert.ok(jeIsprekidana(posle, R.LTSCALE_PAPIR), `LTSCALE ${R.ltscaleModel('cm', 100)}: crtice 3,2 mm ` + JSON.stringify(posle.duzine.slice(0, 5)));
    // Precision je samo prikaz
    assert.deepEqual([...ispis.matchAll(/^Distance = ([\d.]+),/gm)].map((m) => m[1]), ['500', '499.60']);
  });
});

acadTest('f48: AutoCAD 2025 — Layout: LTSCALE iz Modela (5) daje pune linije, LTSCALE 0.5 isti izgled kao iz Modela', () => {
  pokreni('layout', [REZ, ...CRTEZ, `(setvar "LTSCALE" ${R.ltscaleModel('cm', 100)})`,
    '_.LAYOUT _S Layout1', '_.ERASE _ALL ', '_.MVIEW 0,0 420,297', '_.MSPACE', '_.ZOOM _C 2100,1485 ' + R.viewport('cm', 100).xp, '_.PSPACE', '_.REGENALL',
    '(rez (strcat "PSLTSCALE=" (itoa (getvar "PSLTSCALE"))))', ...saLayouta('ostalo'),
    `(setvar "LTSCALE" ${R.LTSCALE_PAPIR})`, '_.REGENALL', ...saLayouta('dobro'), ...KRAJ], ({ rez, pdf }) => {
    assert.deepEqual(rez, ['PSLTSCALE=1']);
    // sredina viewporta (210, 148.5 mm) gleda tacku 2100,1485: linija sa y = 1000 je na 148.5 + (1000 - 1485) / 10 = 100 mm
    const ostalo = pdf('ostalo'), dobro = pdf('dobro');
    for (const d of [ostalo, dobro]) assert.ok(ima(d, 0, R.naPapiru(5, 100)) && ima(d, R.naPapiru(8, 100), 0), 'zid od 5 m je 50 mm');
    const lose = crtice(ostalo, 100);
    assert.ok(lose.duzine.length <= 2 && !jeIsprekidana(lose, R.LTSCALE_PAPIR), 'LTSCALE 5 na Layout-u ne daje isprekidanu liniju: ' + JSON.stringify(lose.duzine));
    const c = crtice(dobro, 100);
    assert.ok(jeIsprekidana(c, R.LTSCALE_PAPIR), 'LTSCALE 0.5 na Layout-u: crtice 3,2 mm ' + JSON.stringify(c.duzine.slice(0, 5)));
  });
});

acadTest('f48: AutoCAD 2025 — SCALE menja crtez (8000 -> 800); blok iz crteza u mm umetnut u crtez u cm sam se smanji (900 -> 90)', () => {
  const duz = (ime) => `(rez (strcat "${ime}=" (rtos (distance (cdr (assoc 10 (entget (entlast)))) (cdr (assoc 11 (entget (entlast))))) 2 4)))`;
  pokreni('scale', [REZ, '(setvar "INSUNITS" 4)', '_.LINE 0,0 900,0 ', '_.-WBLOCK "<DWG:vrata-mm>" *',
    '_.ERASE _ALL ', '_.LINE 0,0 8000,0 ', duz('PRE'), `(command "_.SCALE" "_ALL" "" "0,0" "${R.popravka('mm', 'cm')}")`, duz('POSLE'),
    '_.ERASE _ALL ', '(setvar "INSUNITS" 5)', '_.-INSERT "<DWG:vrata-mm>" 0,0 1 1 0',
    '(rez (strcat "UMETANJE=" (rtos (cdr (assoc 41 (entget (entlast)))) 2 4)))', '(command "_.EXPLODE" (entlast))', duz('VRATA'), ...KRAJ], ({ ispis, rez }) => {
    assert.deepEqual(rez, ['PRE=8000', 'POSLE=800', 'UMETANJE=0.1', 'VRATA=90'], ispis.slice(-1200));
    assert.match(ispis, /Units: Millimeters\s+Conversion:\s+0\.1000/);
  });
});
