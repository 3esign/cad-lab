'use strict';
// F82 (Semir, 14.12.2026): ispravka propusta sa upitnikom Nedelje 0 na V21 i uskladjivanje slanja priloga sa redom.
//  - Upitnik Nedelje 0 vazi kao samostalna predaja bez geometrije ISKLJUCIVO na V00 (ne na V01..V21).
//  - posaljiPrilog zakljucava dugmad pre citanja fajla (nema duplog klika), ceka zapoceti red (redUToku),
//    po uspehu uklanja starije stavke istog studenta za tu vezbu iz reda i cisti izbor fajla (kod greske ga cuva).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const app = fs.readFileSync(path.join(__dirname, '..', 'studio/app.js'), 'utf8').replace(/\r\n/g, '\n');
const telo = (ime) => { const i = app.indexOf(`function ${ime}(`); assert.ok(i >= 0, ime); return app.slice(i, app.indexOf('\n  }\n', i)); };

test('F82: prazanCrtez priznaje upitnik Nedelje 0 samo na V00, nikad na V01 ili V21', () => {
  assert.match(app, /const prazanCrtez = \(\) => !S\.ent\.some\(Boolean\) && !\(S\.vezba === 'V00' && nedelja0ZaPaket\(\)\);/);
  assert.ok(!/!S\.ent\.some\(Boolean\) && !nedelja0ZaPaket\(\)/.test(app), 'stari opsti izuzetak bez provere V00 je uklonjen');
});

test('F82: posaljiPrilog zakljucava saljem pre arrayBuffer, ceka redUToku, po uspehu brise stari red i cisti izbor fajla', () => {
  const pp = telo('posaljiPrilog');
  const iSaljem = pp.indexOf('saljem = true;');
  const iRead = pp.indexOf('await f.arrayBuffer()');
  const iCekaRed = pp.indexOf('if (redUToku) await redUToku;');
  const iPosalji = pp.indexOf('await SL.posalji(');
  const iBrisiRed = pp.indexOf('SL.kljuceviStudenta(citajJson(SL.KLJUC_REDA, {}), pr.indeks, S.vezba)) izReda(k); osveziRed();');
  const iCistiFajl = pp.indexOf("$('prilogFajl').value = '';");
  const iCatch = pp.indexOf('} catch (e) {');
  assert.ok(iSaljem > 0 && iSaljem < iRead, 'zakljucavanje pre citanja fajla sprecava dupli klik');
  assert.ok(iCekaRed > 0 && iCekaRed < iPosalji, 'ceka zapoceto slanje iz reda pre slanja priloga');
  assert.ok(iBrisiRed > iPosalji && iBrisiRed < iCatch, 'brise starije stavke iz reda tek posle uspeha (nikad kod greske)');
  assert.ok(iCistiFajl > iPosalji && iCistiFajl < iCatch, 'cisti izbor fajla tek posle uspeha (kod greske ga cuva)');
});
