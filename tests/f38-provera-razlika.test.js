'use strict';
// F38 (posle povratne informacije studenata i F37 provere, 07.12.2026):
//  - mere pogleda u katalog/grader.js (merePogleda + r.pogledi[ime].mere)
//  - vizuelni prikaz razlike (nedostaje / visak) i mera pogleda u "Proveri" u Studiju
//  - F37 audit sitnice: potpisCrteza ukljucuje Nedelju 0, zastita zumOkvir pri H=0,
//    osveziDnevnik posle slanja/preuzimanja, selektor Vezba i OFFSET dugmad na 360 px.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const G = require('../katalog/grader');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');
const RV = require('../katalog/vezbe-ravne');
const PK = require('../predaja/cadpack');

const koren = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(koren, rel), 'utf8').replace(/\r\n/g, '\n');

test('f38 merePogleda: Natalijin slucaj V03 (48/26) — Tlocrt 55x40 umesto 55x45 daje 66/100, tacne mere i 4 nedostaje + 2 visak', () => {
  const v03 = VEZBE.find((v) => v.id === 'V03');
  const T = P.triProjekcije(P.teloZa(v03, P.parametriZa(v03, '48/26')));
  // Nacrt i Bokocrt tacni; Tlocrt nacrtan kao 55x40 (visina iz Nacrta) sa srednjom linijom na 25 od dna
  const pom = { x: 0, y: -105 };
  const tlocrt = {
    vidljive: [
      { x1: pom.x, y1: pom.y, x2: pom.x + 55, y2: pom.y },
      { x1: pom.x + 55, y1: pom.y, x2: pom.x + 55, y2: pom.y + 40 },
      { x1: pom.x + 55, y1: pom.y + 40, x2: pom.x, y2: pom.y + 40 },
      { x1: pom.x, y1: pom.y + 40, x2: pom.x, y2: pom.y },
      { x1: pom.x, y1: pom.y + 25, x2: pom.x + 55, y2: pom.y + 25 },
    ],
    nevidljive: [],
  };
  const r = G.oceni(T.pogledi, { nacrt: T.pogledi.nacrt, bokocrt: T.pogledi.bokocrt, tlocrt });
  assert.equal(r.poeni, 66);
  assert.equal(r.pogledi.nacrt.tacno, true);
  assert.equal(r.pogledi.bokocrt.tacno, true);
  assert.equal(r.pogledi.tlocrt.tacno, false);
  assert.deepEqual(r.pogledi.tlocrt.mere.ocekivano, { sirina: 55, visina: 45 });
  assert.deepEqual(r.pogledi.tlocrt.mere.predato, { sirina: 55, visina: 40 });
  const raz = G.razlikaNaCrtezu(r);
  assert.equal(raz.komadi.filter((k) => k.vrsta === 'nedostaje').length, 4);
  assert.equal(raz.komadi.filter((k) => k.vrsta === 'visak').length, 2);
  assert.ok(raz.komadi.every((k) => k.pogled === 'tlocrt'));
  // nedostaje gornja ivica na pom.y + 45 (5 mm iznad njene)
  assert.ok(raz.komadi.some((k) => k.vrsta === 'nedostaje' && k.y1 === pom.y + 45 && k.y2 === pom.y + 45));
});

test('f38 merePogleda: ravna vezba V00 ukljucuje luk rucke (100x80), prazan pogled daje null, ose ne sire okvir', () => {
  const v00 = RV.nadjiRavnu('V00');
  const O = RV.ocekivanoRavne(v00);
  const rPrazno = G.oceni(O.pogledi, {});
  assert.deepEqual(rPrazno.pogledi.nacrt.mere.ocekivano, { sirina: 100, visina: 80 });
  assert.equal(rPrazno.pogledi.nacrt.mere.predato, null);
  assert.equal(rPrazno.pogledi.nacrt.prazan, true);
  // ose sa prepustom od 10 mm ne smeju da povecaju merePogleda
  const saOsom = {
    vidljive: [{ x1: 0, y1: 0, x2: 40, y2: 0 }, { x1: 40, y1: 0, x2: 40, y2: 20 }, { x1: 40, y1: 20, x2: 0, y2: 20 }, { x1: 0, y1: 20, x2: 0, y2: 0 }],
    nevidljive: [],
    ose: [{ x1: 20, y1: -10, x2: 20, y2: 30 }],
  };
  assert.deepEqual(G.merePogleda(saOsom), { sirina: 40, visina: 20 });
  // V13 sa krugovima i osama: ocekivane mere jednake sirina x visina projekcije
  const v13 = VEZBE.find((v) => v.id === 'V13');
  const T13 = P.triProjekcije(P.teloZa(v13, P.parametriZa(v13, '2024/0123')));
  const r13 = G.oceni(T13.pogledi, PK.predatoIzEntiteta([]));
  for (const ime of ['nacrt', 'tlocrt', 'bokocrt']) {
    assert.deepEqual(r13.pogledi[ime].mere.ocekivano, {
      sirina: +T13.pogledi[ime].sirina.toFixed(1),
      visina: +T13.pogledi[ime].visina.toFixed(1),
    }, ime);
  }
});

test('f38 zicanje: vizuelni prikaz greseka na platnu, mere u Proveri, Nedelja 0 u potpisu, zastita zumOkvir, dnevnik i 360px CSS', () => {
  const app = procitaj('studio/app.js'), css = procitaj('studio/studio.css'), html = procitaj('studio/index.html'), proba = procitaj('studio/proba.js');
  // Proveri: razlika na platnu + legenda + cip za skrivanje + mere pogleda
  assert.ok(html.includes('id="sakrijOznake"'), 'cip za skrivanje oznaka u index.html');
  assert.ok(app.includes('const raz = G.razlikaNaCrtezu(r);') && app.includes('S.proveraRazlika = raz.komadi.length ? raz : null;'));
  // F47: uz mere stoji jedinica vezbe (mm; V20 se crta u cm), ne vise doslovno "mm"
  assert.ok(app.includes('tvoj ${tekstMera(mp)} ${jedinica()} · očekivano ${tekstMera(mo)} ${jedinica()}'), 'prikaz mera pogleda u kartici Proveri');
  assert.ok(app.includes("const jedinica = () => (S.v && S.v.jedinica) || 'mm';"), 'podrazumevana jedinica ostaje mm');
  assert.ok(app.includes('data-sakrij-oznake') && app.includes('ocistiProveru'), 'skrivanje oznaka iz kartice i cipa');
  // Nedelja 0 u potpisu crteza
  assert.match(app, /function potpisCrteza\(\) \{\s*const s = JSON\.stringify\(\[S\.vezba, SL\.kljucIndeksa\(S\.indeks\), S\.ime, S\.ent, nedelja0ZaPaket\(\)\]\);/);
  // Zastita zumOkvir pri premalom platnu
  assert.ok(app.includes('if (pw < 20 || ph < 20) { cekaZum = [minx, miny, maxx, maxy]; return; }'));
  assert.ok(app.includes('Math.max(0.05, Math.min(200,'));
  // Brojac dnevnika se osvezava posle predaje / preuzimanja
  assert.ok(app.includes("} finally { saljem = false; $('posaljiProfesoru').disabled = false; osveziDnevnik(); }"));
  // CSS: select Vezba ne izlazi iz ekrana, .opcije bez sečenja na 360 px
  assert.match(css, /\.polje select \{[^}]*max-width: calc\(100vw - 68px\);/);
  assert.match(css, /\.opcije \{[^}]*max-width: 100%;/);
  // Samoproba i package.json
  for (const ime of ['F38 provera:', 'F38 sitnice:']) assert.ok(proba.includes(ime), 'samoproba proverava: ' + ime);
  assert.ok(/"test": "[^"]*tests\/f38-provera-razlika\.test\.js/.test(procitaj('package.json')), 'f38 u npm test');
});
