'use strict';
// F43: (1) izvestaj profesora (tools/cadpack-proveri.js) pise nazive pogleda kao Studio: Prednji izgled / Osnova /
//      Bočni izgled; kljucevi nacrt/tlocrt/bokocrt ostaju samo u masinskom zapisu (--json, crtez, paket).
//      (2) rucno slanje sa isteklom prijavom stavlja paket u red: salje se sam posle ponovne prijave.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const SL = require('../predaja/slanje.js');
const P = require('../katalog/projekcije.js');
const C = require('../predaja/cadpack.js');

const root = path.join(__dirname, '..');
const ALAT = path.join(root, 'tools', 'cadpack-proveri.js');
const ACAD = path.join(__dirname, 'acad2025');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
/** Stari naziv pogleda kao cela rec (i u padezu); isto pravilo kao u f41. */
const STARI = /(?<!\p{L})(nacrt|tlocrt|bokocrt)(a|u|om|i|e)?(?!\p{L})/iu;

function pokreni(args) {
  const pr = spawnSync(process.execPath, [ALAT, ...args], { encoding: 'utf8' });
  return pr;
}

test('f43: izvestaj profesora (tabela, CSV, HTML) pise Prednji izgled / Osnova / Bočni izgled, bez starih naziva', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadlab-f43-'));
  try {
    const html = path.join(dir, 'p.html'), csv = path.join(dir, 'p.csv');
    const pr = pokreni([path.join(ACAD, 'v01_pokvaren_2018.dxf'), path.join(ACAD, 'v01_tacno_2018.dxf'), '--html', html, '--csv', csv]);
    assert.equal(pr.status, 0, pr.stderr);
    // terminal: kolona pogleda ima legendu redosleda
    assert.match(pr.stdout, /pogledi P·O·B = Prednji izgled · Osnova · Bočni izgled/);
    assert.doesNotMatch(pr.stdout, STARI);
    // CSV: kolone pogleda su na istom mestu (7-9), pod novim imenima; ostale kolone istim redom
    const redovi = fs.readFileSync(csv, 'utf8').replace(/^﻿/, '').split('\r\n');
    const zag = redovi[0].split(';');
    assert.deepEqual(zag.slice(0, 10), ['fajl', 'indeks', 'vezba', 'poeni', 'kote', 'tacno', 'prednji_izgled', 'osnova', 'bocni_izgled', 'linija']);
    assert.deepEqual(zag.slice(-3), ['pokrivenost', 'visak_mm', 'prazni_pogledi']);
    assert.equal(zag.length, 32, 'broj kolona se ne menja');
    assert.deepEqual(redovi[1].split(';').slice(6, 9), ['false', 'true', 'true'], 'pokvaren V01: prednji izgled ne prolazi');
    assert.doesNotMatch(redovi.join('\n'), STARI);
    // HTML: oznake pogleda na kartici, opis razlike i oblacic nad komadom razlike
    const h = fs.readFileSync(html, 'utf8');
    assert.match(h, /<span class="ne">Prednji izgled<\/span> <span class="da">Osnova<\/span> <span class="da">Bočni izgled<\/span>/);
    assert.match(h, /<title>Prednji izgled · vidljive · nedostaje 40\.0 mm<\/title>/);
    assert.match(h, /nedostaje 40\.0 mm \(Prednji izgled\)/);
    assert.doesNotMatch(h.replace(/<style>[\s\S]*?<\/style>/, ''), STARI);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('f43: prazan pogled se u izvestaju imenuje nazivom; --json i dalje nosi kljuceve (masinski zapis)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadlab-f43-'));
  try {
    // predaja iz studija za V01 u kojoj su nacrtani samo prednji izgled i osnova
    const indeks = '91/26', v = 'V01';
    const oc = C.ocekivanoZa(v, indeks);
    const ent = [];
    for (const p of ['nacrt', 'tlocrt']) {
      const o = oc.raspored[p];
      for (const tip of ['vidljive', 'nevidljive']) for (const s of oc.pogledi[p][tip])
        ent.push({ id: 'E' + ent.length, type: 'LINE', layer: tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE', pogled: p, p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y } });
    }
    const pk = C.sastavi({ indeks, vezba: v, ent, dnevnik: '' });
    const f = path.join(dir, 'bez-bocnog.cadpack'), html = path.join(dir, 'p.html'), csv = path.join(dir, 'p.csv');
    fs.writeFileSync(f, pk.tekst);
    const pr = pokreni([f, '--html', html, '--csv', csv]);
    assert.equal(pr.status, 0, pr.stdout + pr.stderr);
    assert.match(fs.readFileSync(html, 'utf8'), /ceo pogled nedostaje: Bočni izgled<\/span>/);
    const red = fs.readFileSync(csv, 'utf8').split('\r\n')[1].split(';');
    assert.equal(red[red.length - 1], 'Bočni izgled', 'CSV prazni_pogledi');
    const j = JSON.parse(pokreni([f, '--json']).stdout);
    assert.deepEqual(Object.keys(j[0].ocena.pogledi).sort(), ['bokocrt', 'nacrt', 'tlocrt']);
    assert.deepEqual(j[0].ocena.razlika.prazni, ['bokocrt']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('f43: poruke ocenjivaca DXF predaja u izvestaju nose nazive pogleda', () => {
  const alat = procitaj('tools/cadpack-proveri.js');
  // tekstovi koje alat prevodi moraju i dalje postojati u ocenjivacu, inace prevod tiho prestaje da radi
  const acad = procitaj('predaja/acad.js');
  for (const t of ['(nacrt, tlocrt, bokocrt)', '(tlocrt ispod nacrta, bokocrt desno od nacrta)']) {
    assert.ok(acad.includes(t), 'predaja/acad.js: ' + t);
    assert.ok(alat.includes(`'${t}'`), 'tools/cadpack-proveri.js: ' + t);
  }
  assert.deepEqual(Object.values(P.NAZIVI_POGLEDA), ['Prednji izgled', 'Osnova', 'Bočni izgled']);
});

test('f43: poruka za isteklu prijavu kaze da crtez ceka i da se salje sam posle prijave', () => {
  const sacuvano = SL.porukaIsteklePrijave(), nesacuvano = SL.porukaIsteklePrijave(false);
  assert.match(sacuvano, /^Prijava je istekla\. Crtež je sačuvan na ovom uređaju i čeka slanje: prijavi se ponovo i predaja se šalje sama/);
  assert.match(nesacuvano, /^Prijava je istekla, a crtež nije mogao da se sačuva/);
  assert.doesNotMatch(nesacuvano, /šalje sama/, 'ne obecava slanje kad paket nije sacuvan');
  assert.match(nesacuvano, /Pošalji profesoru/);
  // istekla prijava nije privremena smetnja veze (red je ne salje ponovo na sat), ali paket ne izlazi iz reda
  assert.equal(SL.privremena(Object.assign(new Error('x'), { kod: 'NEVAZECA_PRIJAVA', status: 401 })), false);
});

test('f43: red posle ponovne prijave salje paket koji je cekao zbog istekle prijave (posaljiRed sa novim tokenom)', async () => {
  const pozivi = [];
  const odgovori = [
    { status: 401, telo: { ok: false, kod_greske: 'NEVAZECA_PRIJAVA', poruka: 'Prijava Studija nije važeća.' } },
    { status: 200, telo: { ok: true, broj: 7, vreme: '2026-12-08T09:00:00.000Z', sha256: 'ab'.repeat(32), vezba: 'V02' } },
  ];
  const f = async (url, opcije = {}) => { pozivi.push(opcije.headers.Authorization); const o = odgovori.shift(); return { ok: o.status === 200, status: o.status, json: async () => o.telo }; };
  const stavke = [{ kljuc: '91/26|V02', tekst: '{"paket":1}' }];
  const ishodi = [];
  // stari token: server odbija prijavu, stavka OSTAJE (nema ishoda), slanje se prekida
  const prvi = await SL.posaljiRed(f, 'https://s.example', 'stari', stavke, (i) => ishodi.push(i));
  assert.equal(prvi.prekid.kod, 'NEVAZECA_PRIJAVA');
  assert.equal(ishodi.length, 0);
  // posle ponovne prijave isti paket odlazi sa novim tokenom
  const drugi = await SL.posaljiRed(f, 'https://s.example', 'novi', stavke, (i) => ishodi.push(i));
  assert.equal(drugi.prekid, null);
  assert.equal(ishodi.length, 1);
  assert.equal(ishodi[0].potvrda.broj, 7);
  assert.deepEqual(pozivi, ['Bearer stari', 'Bearer novi']);
});

test('f43: studio pri rucnom slanju sa isteklom prijavom stavlja paket u red pre nego sto ukloni prijavu', () => {
  const app = procitaj('studio/app.js');
  const a = app.indexOf("if (e.kod === 'NEVAZECA_PRIJAVA') {", app.indexOf('async function posaljiProfesoru'));
  const b = app.indexOf('else if (SL.privremena(e))', a);
  assert.ok(a > 0 && b > a, 'grana za isteklu prijavu u posaljiProfesoru');
  const grana = app.slice(a, b);
  const red = grana.indexOf('uRed(pr, p, potpis)'), brisanje = grana.indexOf('localStorage.removeItem(SL.KLJUC_PRIJAVE)');
  assert.ok(red > 0 && brisanje > red, 'paket ide u red dok je prijava jos poznata (kljuc reda je indeks iz prijave)');
  assert.match(grana, /zapisi\('ceka-slanje', \{ razlog: e\.kod, sacuvano: !!cuva \}\)/, 'dnevnik poteza belezi pokusaj');
  assert.match(grana, /slanjeInfo\(SL\.porukaIsteklePrijave\(!!cuva\), cuva \? 'ceka' : 'lose', true\)/, 'poruka sa linkom na prijavu');
  assert.match(grana, /osveziRed\(\)/);
  // modul slanja je ugradjen u studio (ista funkcija stize u pregledac)
  assert.ok(procitaj('studio/cadlab.bundle.js').includes('porukaIsteklePrijave'), 'npm run studio posle izmene predaja/slanje.js');
});
