'use strict';
// F81 (Semir, 14.12.2026, mejlovi studenata u 20:41):
//  - student: "kada ubacim PDF, odbija da posalje, uporno izbacuje da je crtez prazan" (izabrao PDF, dodirnuo veliko
//    "Pošalji profesoru"; F79 je prazan crtez odbijao i kad je fajl izabran). Sada: izabran fajl ide kao fajl.
//  - studentkinja: "sve tri osnove su male na A3". V21 trazi 1:100; Studio je predlagao najkrupniju razmeru koja staje
//    (kompaktne osnove 1:50 ili 1:20). Sada: V21 podrazumevano 1:100 kad staje, uz napomenu da je mali crtez ispravan.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ST = require('../studio/stampa.js');
const { nadjiSlobodan, SLOBODNI, ZADACI } = require('../katalog/slobodno.js');
const app = fs.readFileSync(path.join(__dirname, '..', 'studio/app.js'), 'utf8').replace(/\r\n/g, '\n');
const telo = (ime) => { const i = app.indexOf(`function ${ime}(`); assert.ok(i >= 0, ime); return app.slice(i, app.indexOf('\n  }\n', i)); };

test('prazan crtez + izabran fajl: Pošalji profesoru salje fajl (posaljiPrilog), pre poruke o praznom crtezu', () => {
  const p = telo('posaljiProfesoru');
  const iFajl = p.indexOf("zapisi('prazan-salje-fajl', {}); await posaljiPrilog(); return;");
  const iPrazan = p.indexOf("if (prazanCrtez()) { slanjeInfo(porukaPraznog()");
  assert.ok(iFajl > 0 && iFajl < iPrazan, 'fajl ide pre odbijanja praznog');
  assert.match(p, /if \(prazanCrtez\(\) && S\.v && S\.v\.predaja && \$\('prilogFajl'\)\.files && \$\('prilogFajl'\)\.files\[0\]\)/);
  // samo zadatak sa predajom fajla (V21); ocenjene vezbe i dalje traze crtez
  assert.ok(p.indexOf('SL.posalji(') > iPrazan, 'prazan crtez se i dalje nikad ne salje kao crtez');
});

// F92 (nalog 18.12.2026): Zadatak 2 (V22) je na istom A3 u 1:100 kao Zadatak 1, pa i on propisuje razmeru.
test('V21 i V22 propisuju 1:100; ostale vezbe nemaju propisanu razmeru lista', () => {
  assert.equal(nadjiSlobodan('V21').razmeraLista, 100);
  assert.equal(nadjiSlobodan('V22').razmeraLista, 100);
  assert.deepEqual([...SLOBODNI, ...ZADACI].filter((v) => v.razmeraLista).map((v) => v.id), ['V21', 'V22']);
});

test('kompaktne osnove (cm): opsti predlog daje 1:50, a 1:100 staje na A3 (kao 4 od 33 predatih V21)', () => {
  // predaja 228 (V21): obuhvat 1452 x 690 cm; Studio je predlagao 1:50
  const ob = { minx: 0, miny: 0, maxx: 1452, maxy: 690, sirina: 1452, visina: 690 };
  const p = ST.predlog(ob, 'cm', true, 'A3');
  assert.ok(p.n < 100, `opsti predlog 1:${p.n} je krupniji od 1:100 (zato V21 treba propisanu)`);
  assert.ok(ST.staje(ob, 'cm', 100, 'polozeno', true, 'A3'));
  assert.equal(p.n, 50);
  assert.equal(+(1452 * ST.mmNaPapiru('cm', 100)).toFixed(2), 145.2, 'u 1:100 14,52 m je 145,2 mm na papiru');
});

test('predlogStampe: propisana razmera kad staje, inace opsti predlog; napomena objasnjava velicinu', () => {
  const i = app.indexOf('const predlogStampe = () => {'); assert.ok(i > 0);
  const t = app.slice(i, app.indexOf('\n  };\n', i));
  assert.match(t, /const n = S\.v && S\.v\.razmeraLista;/);
  assert.match(t, /if \(!n \|\| !p\.n \|\| p\.n >= n\) return p;/);
  assert.match(t, /return or \? \{ orijentacija: or, n, propisana: true \} : p;/);
  const nap = telo('napomenaRazmere');
  assert.match(nap, /Zadatak traži 1:\$\{r\}: na papiru je sve \$\{r\} puta manje/);
  assert.match(nap, /Zadatak traži razmeru 1:\$\{r\}, a izabrana je 1:\$\{n\}\./);
  assert.match(app, /Staje na list\$\{ST_IZBOR\.zaglavlje \? ' pored zaglavlja' : ''\}\.\$\{napomenaRazmere\(n\)\}/);
  assert.match(app, /p\.propisana \? " \(traži zadatak\)" : ""/);
});
