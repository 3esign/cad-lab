'use strict';
/**
 * cad-lab / tests / f52-recnik.test.js
 * F52: Rečnik AutoCAD pojmova (studio/recnik.js, studio/recnik.html). Svaki engleski naziv ima dokaz iz AutoCAD-a 2025
 * (tests/acad2025/recnik_2025.json, pravi ga tests/acad2025/meri-recnik.cjs), a tvrdnje „U Studiju“ se porede sa Studijem.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const D = require('../studio/recnik.js');
const J = require('../studio/jezik.js');
const K = require('../studio/komande.js');
const B = require('../tools/build-studio.js');

const koren = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(koren, rel), 'utf8').replace(/\r\n/g, '\n');
const MERENO = JSON.parse(fs.readFileSync(path.join(__dirname, 'acad2025', 'recnik_2025.json'), 'utf8'));
const bezOznaka = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

test('f52: oko 50 pojmova u sedam grupa; svaki ima engleski naziv, prevod i opis; jedinstveni id', () => {
  assert.ok(D.POJMOVI.length >= 45 && D.POJMOVI.length <= 60, String(D.POJMOVI.length));
  assert.equal(new Set(D.POJMOVI.map((p) => p.id)).size, D.POJMOVI.length);
  assert.equal(new Set(D.POJMOVI.map((p) => p.en)).size, D.POJMOVI.length, 'engleski nazivi se ne ponavljaju');
  for (const g of D.GRUPE) assert.ok(D.POJMOVI.filter((p) => p.grupa === g.id).length >= 4, g.id);
  for (const p of D.POJMOVI) {
    assert.ok(D.GRUPE.some((g) => g.id === p.grupa), p.id);
    assert.ok(p.en && p.sr && p.opis.length > 30, p.id);
    // u tekstu su samo <code>, <kbd> i <b>; < i > kao znak se pisu kao &lt; &gt;
    for (const t of [p.opis, p.kuca || '', p.studio || '']) for (const o of t.match(/<\/?[a-z]+[^>]*>/g) || []) assert.match(o, /^<\/?(code|kbd|b)>$/, p.id + ': ' + o);
    // ekavica
    assert.doesNotMatch(bezOznaka(p.opis + ' ' + p.sr), /(?<!\p{L})(mjer|uvijek|prije|poslije|gdje|dvije|cijel|lijev|bijel|vrijed)/iu, p.id);
  }
});

test('f52: svaki dokaz je izmeren u AutoCAD-u 2025 i prošao; merenje pokriva tačno sadašnje dokaze', () => {
  const kljucevi = new Set(D.POJMOVI.flatMap((p) => p.dokaz.map((d) => d.join('|'))));
  assert.deepEqual([...kljucevi].sort(), Object.keys(MERENO.dokazi).sort(), 'posle promene dokaza: node tests/acad2025/meri-recnik.cjs <folder>');
  assert.deepEqual(MERENO.palo, []);
  for (const [k, v] of Object.entries(MERENO.dokazi)) assert.equal(v.ok, true, k);
  assert.equal(MERENO.pojmova, D.POJMOVI.length);
  // bez dokaza iz programa je samo ono sto je oznaceno kao poznavanje programa (na strani nosi †)
  for (const p of D.POJMOVI) if (!p.znanje) assert.ok(p.dokaz.length > 0, p.id);
  const znanje = D.POJMOVI.filter((p) => p.znanje).map((p) => p.id);
  assert.ok(znanje.length <= 3, znanje.join());
  // nekoliko izmerenih vrednosti koje recnik i izgovara
  assert.equal(MERENO.dokazi['prom|DIMSTYLE|ISO-25'].nadjeno, 'ISO-25');
  assert.equal(MERENO.dokazi['meri|polarne'].nadjeno, '2000,300');
  assert.match(MERENO.dokazi['precica|CTRL+9|COMMANDLINE'].nadjeno, /_commandline/i);
  assert.ok(D.poId('textheight').opis.includes('<code>2.5</code>') && D.poId('dimstyle').opis.includes('<code>ISO-25</code>'));
});

test('f52: tvrdnje „U Studiju“ odgovaraju Studiju (dugmad, skraćenice, upiti SR+EN)', () => {
  const html = procitaj('studio/index.html');
  for (const prek of ['osnap', 'ortho', 'dyn']) assert.match(html, new RegExp(`data-prek="${prek}"`), prek);
  assert.match(html, /data-k="UNDO">↶</);
  assert.match(html, /data-k="ESC">Esc</);
  assert.match(html, /data-k="ENTER">↵</);
  assert.match(html, /data-k="ZOOM">Zum E</);
  assert.match(html, /data-k="DIMLINEAR"[^>]*>(?:<svg class="ik"[^>]*>(?:(?!<\/svg>)[\s\S])*<\/svg><span class="natpis">)?Kota</);
  assert.ok(D.poId('extents').studio.includes(J.ALATI.ZOOM[0]), 'Zoom Extents');
  assert.ok(D.poId('dimension').studio.includes(J.ALATI.DIMLINEAR[0]), 'Linear');
  assert.ok(D.poId('undo').studio.includes(J.ALATI.UNDO[1]), 'U');
  for (const [a, kom] of [['L', 'LINE'], ['C', 'CIRCLE'], ['TR', 'TRIM'], ['O', 'OFFSET'], ['DLI', 'DIMLINEAR']]) assert.equal(K.ALIJASI[a], kom, a);
  // slojevi Studija nose imena tipova linija iz recnika
  assert.deepEqual([J.SLOJEVI.NEVIDLJIVE, J.SLOJEVI.OSE], ['Hidden', 'Center']);
  assert.ok(D.poId('linetype').opis.includes('HIDDEN') && D.poId('linetype').opis.includes('CENTER'));
  // isti engleski upit kao u recniku Studio pokazuje u SR+EN
  assert.equal(J.upitEn(null, 'Izaberi objekte ili ugao prozora (↵ kad završiš)', []), 'Select objects');
  assert.equal(J.upitEn('LINE', 'Prva tačka', []), 'Specify first point');
  assert.equal(J.upitEn('LINE', 'Sledeća tačka', [['Zatvori', 'C'], ['Vrati', 'U']]), 'Specify next point or [Close/Undo]');
  assert.equal(J.upitEn('CIRCLE', 'Poluprečnik ili [Prečnik]', [['Prečnik', 'D']]), 'Specify radius of circle or [Diameter]');
  // veze na lekcije vode na postojece odeljke
  const lek = procitaj('studio/lekcije.html');
  for (const p of D.POJMOVI.filter((x) => x.lekcija)) assert.match(lek, new RegExp(`id="${p.lekcija}"`), p.id + ' -> #' + p.lekcija);
});

test('f52: samoprovera — 12 pitanja, po 4 različita odgovora, tačan nije uvek na istom mestu, pojmovi postoje', () => {
  assert.equal(D.PITANJA.length, 12);
  assert.equal(new Set(D.PITANJA.map((p) => p.id)).size, 12);
  for (const p of D.PITANJA) {
    assert.equal(p.odgovori.length, 4, p.id);
    assert.equal(new Set(p.odgovori).size, 4, p.id);
    assert.ok(Number.isInteger(p.tacan) && p.tacan >= 0 && p.tacan < 4, p.id);
    assert.ok(p.zasto.length > 20 && p.pojmovi.length >= 1, p.id);
    for (const id of p.pojmovi) assert.ok(D.poId(id), p.id + ': ' + id);
    assert.doesNotMatch(bezOznaka(p.pitanje + ' ' + p.zasto + ' ' + p.odgovori.join(' ')), /(?<!\p{L})(mjer|uvijek|prije|poslije|gdje|lijev)/iu, p.id);
  }
  const mesta = [0, 1, 2, 3].map((k) => D.PITANJA.filter((p) => p.tacan === k).length);
  assert.ok(mesta.every((n) => n >= 2), mesta.join());
  // tacni odgovori se slazu sa recnikom
  const q = (id) => D.PITANJA.find((p) => p.id === id);
  assert.equal(q('r1').odgovori[q('r1').tacan], 'Ukucam <code>C</code> i Enter');
  assert.equal(q('r4').odgovori[q('r4').tacan], 'Snap Mode (F9)');
  assert.equal(q('r7').odgovori[q('r7').tacan], '<kbd>Ctrl</kbd>+<kbd>9</kbd>');
  assert.equal(q('r11').odgovori[q('r11').tacan], 'Window');
  assert.ok(MERENO.dokazi['upit|Enter plot area [Display/Extents/Limits/View/Window]'].ok);
});

test('f52: pretraga — engleski i srpski, bez obzira na velika slova i dijakritike', () => {
  const ids = (u) => D.trazi(u).map((p) => p.id);
  assert.equal(D.trazi('').length, D.POJMOVI.length);
  // prvo naziv, prevod i kucanje: „sloj“ ne vraca Panel i Properties, iako im opis pominje slojeve
  assert.deepEqual(ids('sloj'), ['layer', 'currentlayer', 'bylayer']);
  assert.deepEqual(ids('isprekidana'), ['linetype']);
  assert.ok(ids('isprekidan').includes('linetype') && ids('isprekidan').includes('ltscale'));
  // bez pogotka u nazivu trazi se i u opisu
  assert.deepEqual(ids('plavi'), ['grips']);
  assert.ok(ids('LAYER').includes('layer'));
  assert.deepEqual(ids('ctrl+9'), ['commandline']);
  assert.ok(ids('stampa').includes('plot') && ids('štampa').includes('plot'));
  assert.deepEqual(ids('kota'), ['dimension']);
  assert.ok(ids('okvir zdesna').includes('crossing'));
  assert.ok(ids('Select objects').includes('selectobjects'));
  assert.deepEqual(ids('qwertzuiop'), []);
});

test('f52: strana recnik.html — polja, sadrzaj po grupama, oznaka verzije; veze iz lekcija, uputstva i Studija', () => {
  const h = procitaj('studio/recnik.html');
  for (const id of ['recnikTrazi', 'recnikBroj', 'recnikLista', 'kviz', 'kvizPonovo', 'kvizZbir', 'samoprovera']) assert.match(h, new RegExp(`id="${id}"`), id);
  for (const g of D.GRUPE) assert.match(h, new RegExp(`href="#g-${g.id}"`), g.id);
  assert.ok(B.STRANE.includes('studio/recnik.html') && B.OZNACENI.includes('studio/recnik.js'));
  const v = B.verzija();
  assert.ok(h.includes(`recnik.js?v=${v}`) && h.includes(`studio.css?v=${v}`), 'oznaka verzije posle node tools/build-studio.js');
  assert.doesNotMatch(bezOznaka(h), /(?<!\p{L})(mjer|uvijek|prije|poslije|gdje|lijev)/iu);
  // srpski prevod na kartici ne sme nositi klasu .sr: u studio.css je to „samo za citac ekrana“ (1 px, odsecen)
  const js = procitaj('studio/recnik.js');
  assert.match(procitaj('studio/studio.css'), /^\.sr \{ position: absolute; width: 1px/m);
  assert.ok(js.includes(`<span class="prevod">' + x.sr`) && !/class="sr"/.test(js), 'klasa prevoda');
  assert.match(h, /\.pojam \.prevod \{/);
  assert.match(procitaj('studio/lekcije.html'), /href="recnik\.html"/);
  assert.match(procitaj('studio/uputstvo.html'), /<a href="recnik\.html">Rečniku AutoCAD pojmova<\/a>/);
  assert.match(procitaj('studio/index.html'), /id="recnikLink"[^>]*href="recnik\.html"/);
});
