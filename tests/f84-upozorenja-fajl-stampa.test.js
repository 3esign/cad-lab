'use strict';
// F84 (Semir, 14.12.2026, snimci studentkinja):
//  - Mac posivio, iPhone sakrio Drawing1.bmp (accept=".pdf,.dwg,.dxf"), bez reci zasto: sada se bira bilo koji fajl,
//    a Studio odmah kaze da je slika i kako se dobija .dwg ili PDF.
//  - PDF iz AutoCAD-a stampan na US Letter (MediaBox 612 x 792, Rotate 270) umesto A3: upozorenje pri izboru, slanje ostaje moguce.
//  - Safari ostavio Portrait za list A3 Landscape: upozorenje u Stampi imenuje Paper size, Orientation i Scale.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const C = require('../predaja/cadpack.js');
const { nadjiSlobodan } = require('../katalog/slobodno.js');
const procitaj = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n');
const pdf = (telo) => new Uint8Array(Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Page ${telo} >>\nendobj\n%%EOF\n`, 'latin1'));
const V21 = nadjiSlobodan('V21');

test('slika (BMP, JPG, PNG, HEIC) se imenuje kao slika, uz put do .dwg ili PDF-a; ne cita se', () => {
  for (const [ime, vrsta] of [['Drawing1.bmp', 'BMP'], ['foto.JPG', 'JPG'], ['ekran.png', 'PNG'], ['IMG_1.heic', 'HEIC']]) {
    const r = C.pregledPriloga(ime, 3000000, null, V21);
    assert.equal(r.ok, false); assert.equal(r.nivo, 'lose');
    assert.ok(r.poruka.includes(`„${ime}“ je slika (${vrsta})`), r.poruka);
    assert.match(r.poruka, /Prima se samo PDF, DWG ili DXF/);
    assert.match(r.poruka, /File → Save As[^.]*\.dwg/);
    assert.match(r.poruka, /\(Plot\) u PDF/);
  }
  const d = C.pregledPriloga('rad.docx', 1000, null, V21);
  assert.equal(d.ok, false); assert.match(d.poruka, /nije PDF, DWG ni DXF \(nastavak \.docx\)/);
  assert.match(C.pregledPriloga('bez-nastavka', 1000, null, V21).poruka, /nije PDF, DWG ni DXF\. Prima se/);
  // ista poruka i kad student ipak dodirne slanje (proveriPrilog)
  assert.match(C.proveriPrilog('Drawing1.bmp', new Uint8Array([66, 77, 1, 2])).poruka, /je slika \(BMP\)/);
});

test('prevelik fajl: poruka po velicini, pre citanja; granica ostaje MAKS_PRILOG', () => {
  const r = C.pregledPriloga('crtez.pdf', C.MAKS_PRILOG + 1, null, V21);
  assert.equal(r.ok, false); assert.match(r.poruka, /a prima se do 2,8 MB/);
  assert.equal(C.pregledPriloga('crtez.pdf', C.MAKS_PRILOG, null, V21).ok, true);
  assert.match(C.proveriPrilog('a.pdf', new Uint8Array(C.MAKS_PRILOG + 1)).poruka, /prima se do/);
});

test('format strane PDF-a: Letter sa Rotate 270 (PDF iz AutoCAD-a za Mac, predaja V21) je Letter polozeno', () => {
  assert.deepEqual(C.formatPdfStrane(pdf('/MediaBox [0 0 612 792] /Rotate 270')), { sirina: 279, visina: 216, papir: 'Letter', polozeno: true });
  assert.deepEqual(C.formatPdfStrane(pdf('/MediaBox [0 0 1190.55 841.89]')), { sirina: 420, visina: 297, papir: 'A3', polozeno: true });
  assert.deepEqual(C.formatPdfStrane(pdf('/MediaBox [0 0 841.89 1190.55]')), { sirina: 297, visina: 420, papir: 'A3', polozeno: false });
  assert.equal(C.formatPdfStrane(pdf('/MediaBox [0 0 595.28 841.89] /Rotate 90')).papir, 'A4');
  assert.equal(C.formatPdfStrane(pdf('/MediaBox [0 0 1000 700]')).papir, null, 'nestandardan papir');
  assert.equal(C.formatPdfStrane(pdf('/Contents 4 0 R')), null, 'bez citljivog MediaBox-a nema procene');
});

test('PDF koji nije A3 na V21: upozorenje (slanje dozvoljeno) sa ISO A3, Landscape i 1:100; A3 bez upozorenja', () => {
  const b = pdf('/MediaBox [0 0 612 792] /Rotate 270');
  const r = C.pregledPriloga('Autocad vikendice-Model.pdf', b.length, b, V21);
  assert.equal(r.ok, true); assert.equal(r.nivo, 'upozorenje');
  assert.match(r.poruka, /PDF je na papiru Letter \(279 × 216 mm, položeno\), a zadatak traži A3 \(420 × 297 mm\)/);
  assert.match(r.poruka, /Paper size „ISO A3“, Landscape, Plot scale 1:100 umesto „Fit to paper“/);
  assert.match(r.poruka, /možeš i da pošalješ/);
  const a3 = pdf('/MediaBox [0 0 1190.55 841.89]');
  const d = C.pregledPriloga('a3.pdf', a3.length, a3, V21);
  assert.equal(d.nivo, 'dobro'); assert.match(d.poruka, /^✓ „a3\.pdf“ \(PDF, A3 položeno, 0,0 MB\) je spreman za slanje\.$/);
  // papir se ne zna (sabijen recnik): bez upozorenja, ne izmisljamo
  const nz = pdf('/Contents 4 0 R');
  assert.equal(C.pregledPriloga('x.pdf', nz.length, nz, V21).nivo, 'dobro');
  // zadatak bez propisanog lista: nema upozorenja za papir
  assert.equal(C.pregledPriloga('x.pdf', b.length, b, { id: 'V01' }).nivo, 'dobro');
  // nastavak .pdf, a sadrzaj nije PDF: odbija se kao i pri slanju
  const lazni = new Uint8Array(Buffer.from('BM....'));
  assert.equal(C.pregledPriloga('slika.pdf', lazni.length, lazni, V21).nivo, 'lose');
  // DWG se ne cita kao papir
  const dwg = new Uint8Array(Buffer.from('AC1032\0\0\0'));
  assert.equal(C.pregledPriloga('crtez.dwg', dwg.length, dwg, V21).nivo, 'dobro');
});

test('Studio: polje bez accept, provera pri izboru, upozorenje Stampe imenuje Paper size, Orientation i Scale', () => {
  const html = procitaj('studio/index.html'), app = procitaj('studio/app.js');
  assert.match(html, /<input type="file" id="prilogFajl">/);
  assert.ok(!/id="prilogFajl"[^>]*accept=/.test(html), 'accept bi na iPhone-u sakrio .bmp bez objasnjenja');
  assert.match(html, /<p id="prilogProvera" class="sitno prilog-provera" role="status" aria-live="polite" hidden><\/p>/);
  assert.match(html, /Slika \(BMP, JPG, PNG, snimak ekrana\) se ne prima/);
  assert.match(app, /\$\('prilogFajl'\)\.addEventListener\('change', proveriIzborPriloga\)/);
  assert.match(app, /PK\.pregledPriloga\(f\.name, f\.size, null, S\.v\)/);
  assert.match(app, /if \(br !== izborPrilogaBr\) return null;/);
  // stari izbor ne ostaje prikazan posle uspesnog slanja
  assert.match(app, /\$\('prilogFajl'\)\.value = ''; \} catch \(_\) \{\}[^\n]*\n\s*\$\('prilogProvera'\)\.hidden = true;/);
  assert.match(html, /<p id="stampaUpozorenje" class="stampa-upozorenje">/);
  assert.match(app, /\$\('stampaUpozorenje'\)\.innerHTML = upozorenjeStampe\(\);/);
  const i = app.indexOf('function upozorenjeStampe('), telo = app.slice(i, app.indexOf('\n  }\n', i));
  for (const s of ['Paper size ${fmt}', 'Orientation ${orijentacijaEn(o)}', 'Scale 100 %', 'ne „Fit to page“', 'dešava se u Safariju', 'Zadatak traži', 'kontrolnu duž']) assert.ok(telo.includes(s), s);
  assert.match(app, /poruka\(`Štampa \$\{ST_IZBOR\.format\} \$\{orijentacijaEn\(ST_IZBOR\.orijentacija\)\}[^`]*Orientation \$\{orijentacijaEn/);
});
