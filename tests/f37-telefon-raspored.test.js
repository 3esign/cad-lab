'use strict';
// F37 (posle prvog casa na telefonima, 07.12.2026):
//  - OFFSET nudi rastojanja dugmadima uz upit (kucanje nije obavezno), „↵ <poslednje>“ ponavlja prethodno
//  - oznaka verzije (?v=) na stilu i skriptama odgovara sadrzaju fajlova (tools/build-studio.js)
//  - zicanje: platno prati svoju velicinu, studio staje u vidljivi deo strane (tastatura), dijalog predaje
// Ponasanje u pregledacu (odnos slike i platna, dugmad, dijalog) proverava samoproba: node tools/e2e-studio.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const K = require('../studio/komande');
const B = require('../tools/build-studio');

const koren = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(koren, rel), 'utf8').replace(/\r\n/g, '\n');

function studio() {
  const S = { ent: [], undo: [], nextId: 1, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: { x: 0, y: 0 }, ortho: false, kom: null, poslednjaKom: null };
  const poruke = [];
  const M = K.motor(S, { zapisi() {}, poruka: (t) => poruke.push(t), sacuvaj() {}, zum() {}, tolerancija: () => 2 });
  return { S, M, poruke };
}

test('f37 OFFSET: upit nudi rastojanja dugmadima; dugme radi isto sto i otkucan broj', () => {
  const { S, M, poruke } = studio();
  for (const t of ['REC', '0,0', '@40,20']) M.predaj(t);
  assert.equal(S.ent.length, 4);
  M.pokreni('OFFSET');
  const [tekst, opcije] = M.upit();
  assert.equal(tekst, 'Rastojanje');
  assert.deepEqual(opcije, K.OFFSET_RASTOJANJA.map((d) => [String(d), String(d)]), 'bez prethodnog rastojanja: samo ponuđene vrednosti');
  assert.ok(K.OFFSET_RASTOJANJA.includes(10) && K.OFFSET_RASTOJANJA.every((d) => d > 0));
  // dodir platna pre rastojanja ne pravi nista i kaze sta treba
  M.tacka({ x: 20, y: 0 }, 'dodir');
  assert.equal(S.ent.length, 4);
  assert.match(poruke[poruke.length - 1], /izaberi rastojanje dugmetom ili ga upiši/);
  // vrednost dugmeta ide istim putem kao otkucan tekst
  M.predaj(opcije.find(([natpis]) => natpis === '10')[1]);
  assert.equal(S.kom.dist, 10);
  assert.deepEqual(M.upit(), ['Izaberi objekat (↵ kraj)', []]);
  M.tacka({ x: 20, y: 0 }, 'dodir');
  assert.equal(M.upit()[0], 'Strana na koju se pomera');
  M.tacka({ x: 20, y: 10 }, 'dodir');
  M.predaj('');
  assert.equal(S.kom, null);
  assert.equal(S.ent.length, 5);
  assert.ok(S.ent.some((e) => e.p1.y === 10 && e.p2.y === 10), 'nova linija je 10 mm iznad donje ivice');
});

test('f37 OFFSET: posle prve upotrebe prvo dugme „↵ <poslednje>“ ponavlja rastojanje (Enter), bez duplikata u ponudi', () => {
  const { S, M } = studio();
  for (const t of ['REC', '0,0', '@40,20', 'O', '10']) M.predaj(t);
  M.tacka({ x: 20, y: 0 }, 'dodir'); M.tacka({ x: 20, y: 10 }, 'dodir'); M.predaj('');
  M.pokreni('OFFSET');
  const [tekst, opcije] = M.upit();
  assert.equal(tekst, 'Rastojanje <10>');
  assert.deepEqual(opcije[0], ['↵ 10', '']);
  assert.equal(opcije.filter(([, vr]) => vr === '10').length, 0, '10 nije ponuđeno dvaput');
  assert.equal(opcije.length, K.OFFSET_RASTOJANJA.length);
  M.predaj(opcije[0][1]);   // prazno = Enter
  assert.equal(S.kom.dist, 10);
  // rastojanje van ponude se i dalje kuca i postaje „poslednje“
  M.predaj(''); M.pokreni('OFFSET'); M.predaj('7.5');
  assert.equal(S.kom.dist, 7.5);
  M.predaj(''); M.pokreni('OFFSET');
  assert.deepEqual(M.upit()[1][0], ['↵ 7.5', '']);
  assert.equal(M.upit()[1].length, K.OFFSET_RASTOJANJA.length + 1);
});

test('f37 verzija: ?v= u studio/index.html i studio/ulaz.html odgovara sadrzaju fajlova, bundle je svez', () => {
  const v = B.verzija();
  assert.match(v, /^[0-9a-f]{10}$/);
  // poredi se bez obzira na kraj reda (git autocrlf u cistom klonu na Windows-u)
  assert.ok(procitaj('studio/cadlab.bundle.js') === B.bundle().replace(/\r\n/g, '\n'), 'bundle zastareo: npm run studio');
  const ocekivano = { 'studio/index.html': ['studio.css', 'cadlab.bundle.js', 'app.js'], 'studio/ulaz.html': ['studio.css', 'cadlab.bundle.js', 'ulaz.js'] };
  for (const [strana, fajlovi] of Object.entries(ocekivano)) {
    const html = procitaj(strana);
    for (const f of fajlovi) assert.ok(html.includes(`"${f}?v=${v}"`), `${strana}: ${f} nema oznaku ${v} (npr. menjan je stil ili skripta) — pokreni: npm run studio`);
    assert.equal(B.saOznakom(html, v), html, 'ponovno oznacavanje nista ne menja');
  }
  // oznacavanje menja samo navedene fajlove i zamenjuje staru oznaku
  assert.equal(B.saOznakom('<script src="app.js?v=staro"></script><script src="proba.js"></script><a href="ulaz.html">', 'abc'),
    '<script src="app.js?v=abc"></script><script src="proba.js"></script><a href="ulaz.html">');
  assert.ok(procitaj('studio/app.js').includes("zapisi('vezba', { parametri: par, studio: VERZIJA })"), 'verzija studija ulazi u dnevnik');
});

test('f37 zicanje: platno prati velicinu, vidljivi deo strane (tastatura), dijalog predaje, samoproba i npm test', () => {
  const app = procitaj('studio/app.js'), css = procitaj('studio/studio.css'), html = procitaj('studio/index.html'), proba = procitaj('studio/proba.js');
  // platno: ResizeObserver + provera mere u svakom okviru (ne samo pri promeni prozora)
  assert.ok(app.includes('new ResizeObserver(osveziPlatno).observe(platno)'), 'platno se posmatra');
  assert.match(app, /function okvirCrtanja\(\) \{\s*if \(meraJeStara\(\)\) velicina\(\);/, 'okvir se ne crta u sliku stare velicine');
  assert.ok(app.includes('S.view.vy -= (h - mera.h) / (2 * S.view.s)'), 'gornja ivica crteza ostaje na mestu kad platno promeni visinu');
  // tastatura telefona: studio u vidljivom delu strane, zaglavlje i prekidaci se sklanjaju samo dok se kuca u komandnu liniju
  assert.ok(app.includes("window.visualViewport.addEventListener('resize', vidljivo)") && app.includes("setProperty('--vvh'"));
  // F46: raspored uz tastaturu vazi i dok je fokus u poljima mera na platnu (dynA, dynB), ne samo u komandnoj liniji
  assert.ok(app.includes("matchMedia('(pointer: coarse)').matches && [unos, dA, dB].includes(document.activeElement)"));
  assert.ok(html.includes('<body class="studio">'));
  assert.match(css, /body\.studio \{[^}]*top: var\(--vvt, 0px\);[^}]*height: var\(--vvh, 100dvh\);/);
  assert.match(css, /body\.tastatura \.traka, body\.tastatura \.prekidaci \{ display: none; \}/);
  assert.ok(!/body\.tastatura[^{]*\.(alati|komandna|platno-okvir)/.test(css), 'alati, komandna linija i platno ostaju uz tastaturu');
  assert.match(css, /\.istorija \{[^}]*justify-content: flex-end;/, 'vidi se najnovija poruka');
  // dijalog predaje: potvrda pre dugmadi, dnevnik sklopljen posle njih
  const iPotvrda = html.indexOf('id="potvrdaPrijema"'), iDugme = html.indexOf('id="posaljiProfesoru"'), iDet = html.indexOf('<details id="dnevnikDet"'), iPre = html.indexOf('<pre id="dnevnikTekst">');
  assert.ok(iPotvrda > 0 && iPotvrda < iDugme && iDugme < iDet && iDet < iPre && iPre < html.indexOf('</details>', iDet), 'redosled: potvrda, dugmad, sklopljen dnevnik');
  assert.ok(app.includes('upisiPotvrdu(pt, potpis)') && app.includes('ranija.potpis === potpis && !ponovoPotvrdjeno'), 'isti crtez se ne salje ponovo jednim dodirom');
  for (const ime of ['F37 platno:', 'F37 OFFSET:', 'F37 predaja:']) assert.ok(proba.includes(ime), 'samoproba proverava: ' + ime);
  assert.ok(/"test": "[^"]*tests\/f37-telefon-raspored\.test\.js/.test(procitaj('package.json')), 'f37 u npm test');
});
