'use strict';
// F42: slanje bez mreze. Poruka studentu je na srpskom (nikad sirovo "Failed to fetch"), paket ostaje u redu dok ga
// server ne primi ili ne odbije sa razlogom, a red se salje sam kad veza proradi (predaja/slanje.js + studio/app.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const SL = require('../predaja/slanje.js');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

/** Lazni fetch: niz odgovora po redu (Error = pad veze); pamti pozive. */
function lazniFetch(odgovori) {
  const pozivi = [];
  const f = async (url, opcije = {}) => {
    pozivi.push({ url, opcije });
    const o = odgovori.shift();
    if (o instanceof Error) throw o;
    return { ok: o.status >= 200 && o.status < 300, status: o.status, json: async () => { if (o.telo === undefined) throw new Error('nije json'); return o.telo; } };
  };
  f.pozivi = pozivi;
  return f;
}
const potvrda = (broj, vezba) => ({ status: 200, telo: { ok: true, broj, vreme: '2026-12-07T20:10:00.000Z', sha256: 'cd'.repeat(32), vezba, tim: 'T41', indeks: '125/26', u_timu: true, ponovljeno: false } });
const SIROVO = /failed|fetch|error|typeerror|abort/i;

test('f42: bez mreze adresa servera daje gresku MREZA sa srpskom porukom (ranije sirovo "Failed to fetch" bez koda)', async () => {
  await assert.rejects(SL.adresaServera(lazniFetch([new TypeError('Failed to fetch')])), (e) => {
    assert.equal(e.kod, 'MREZA');
    assert.match(e.message, /^Server nije dostupan/);
    assert.doesNotMatch(e.message, SIROVO);
    return true;
  });
  // odgovor koji nije JSON (npr. strana greske umesto endpoint.json) nije sirova greska parsiranja
  await assert.rejects(SL.adresaServera(lazniFetch([{ status: 200 }])), (e) => e.kod === 'BEZ_ADRESE' && !SIROVO.test(e.message));
  // ispravan odgovor i dalje radi
  assert.equal(await SL.adresaServera(lazniFetch([{ status: 200, telo: { api: 'https://laptop-x.trycloudflare.com/' } }])), 'https://laptop-x.trycloudflare.com');
});

test('f42: zahtev koji visi prekida se posle roka i postaje greska MREZA; brz odgovor prolazi', async () => {
  // fetch koji nikad ne odgovara, ali postuje signal (kao pregledac)
  const visi = (url, opcije) => new Promise((_, rej) => { opcije.signal.addEventListener('abort', () => rej(new DOMException('The operation was aborted.', 'AbortError'))); });
  const t0 = Date.now();
  await assert.rejects(SL.mreza(visi, 'https://s.example/api/cad/predaja', { method: 'POST' }, 40), (e) => e.kod === 'MREZA' && !SIROVO.test(e.message));
  assert.ok(Date.now() - t0 < 2000, 'prekid stize posle roka, ne posle podrazumevanih 45 s');
  const f = lazniFetch([{ status: 200, telo: { ok: true } }]);
  const r = await SL.mreza(f, 'https://s.example/x', { method: 'GET' }, 40);
  assert.equal(r.status, 200);
  assert.ok(f.pozivi[0].opcije.signal, 'zahtev nosi signal za prekid');
  assert.equal(f.pozivi[0].opcije.method, 'GET');
  assert.ok(SL.ROK_MS >= 30000 && SL.ROK_ADRESE_MS >= 10000, 'rok ne sme da sece spor telefon');
});

test('f42: privremena smetnja (paket ostaje u redu) naspram odbijanja servera (paket izlazi iz reda)', () => {
  const g = (kod, status = 0) => Object.assign(new Error('x'), { kod, status });
  for (const e of [g('MREZA'), g('BEZ_ADRESE'), g('HTTP_502', 502), g('HTTP_503', 503), g('HTTP_504', 504), g('HTTP_521', 521), g('HTTP_530', 530), new TypeError('neocekivano'), null])
    assert.equal(SL.privremena(e), true, e && (e.kod || e.message));
  for (const e of [g('NEVAZECA_PRIJAVA', 401), g('DRUGI_INDEKS', 409), g('HTTP_413', 413), g('HTTP_400', 400), g('HTTP_500', 500), g('LOS_PAKET', 502)])
    assert.equal(SL.privremena(e), false, e.kod);
});

test('f42: poruka cekanja je na srpskom i kaze sta se desava sa crtezom', () => {
  const bez = SL.porukaCekanja(false), server = SL.porukaCekanja(true), nesacuvano = SL.porukaCekanja(false, false);
  assert.match(bez, /^Nema interneta\. Crtež je sačuvan na ovom uređaju i čeka slanje: Studio ga šalje sam/);
  assert.match(server, /^Server profesora trenutno nije dostupan\. Crtež je sačuvan/);
  assert.match(SL.porukaCekanja(undefined), /^Server profesora/, 'pregledac bez navigator.onLine: ne tvrdi da nema interneta');
  assert.match(nesacuvano, /nije mogao da se sačuva.*Preuzmi \.cadpack/);
  assert.doesNotMatch(nesacuvano, /šalje sam/, 'ne obecava slanje kad paket nije sacuvan');
  for (const t of [bez, server, nesacuvano]) { assert.match(t, /\.cadpack/); assert.doesNotMatch(t, SIROVO); }
});

test('f42: red — primljen i odbijen paket izlaze iz reda, pad veze prekida i ostavlja ostatak', async () => {
  const stavke = [{ kljuc: '125/26|V01', tekst: '{"v":1}' }, { kljuc: '125/26|V02', tekst: '{"v":2}' }, { kljuc: '125/26|V03', tekst: '{"v":3}' }, { kljuc: '125/26|V04', tekst: '{"v":4}' }];
  const f = lazniFetch([potvrda(11, 'V01'), { status: 409, telo: { ok: false, kod_greske: 'DRUGI_INDEKS', poruka: 'Crtež je za indeks X' } }, new TypeError('Failed to fetch')]);
  const ishodi = [];
  const { prekid } = await SL.posaljiRed(f, 'https://s.example', 'tok', stavke, (i) => ishodi.push(i));
  assert.equal(prekid.kod, 'MREZA');
  assert.equal(f.pozivi.length, 3, 'posle pada veze cetvrti paket se ne pokusava');
  assert.deepEqual(f.pozivi.map((p) => p.opcije.body), ['{"v":1}', '{"v":2}', '{"v":3}'], 'paketi idu redom, telo je tekst paketa');
  assert.ok(f.pozivi.every((p) => p.url === 'https://s.example/api/cad/predaja' && p.opcije.headers.Authorization === 'Bearer tok'));
  assert.equal(ishodi.length, 2, 'iz reda izlaze samo primljen i odbijen paket');
  assert.equal(ishodi[0].kljuc, '125/26|V01'); assert.equal(ishodi[0].potvrda.broj, 11);
  assert.equal(ishodi[1].kljuc, '125/26|V02'); assert.equal(ishodi[1].greska.kod, 'DRUGI_INDEKS'); assert.equal(ishodi[1].greska.message, 'Crtež je za indeks X');
});

test('f42: red — istekla prijava i odgovor prolaza (502) ne bacaju paket; uspeh prazni ceo red', async () => {
  const stavke = [{ kljuc: 'a|V01', tekst: '{}' }, { kljuc: 'a|V02', tekst: '{}' }];
  for (const prvi of [{ status: 401, telo: { ok: false, kod_greske: 'NEVAZECA_PRIJAVA', poruka: 'Prijava je istekla.' } }, { status: 502 }, { status: 530 }]) {
    const ishodi = [], f = lazniFetch([prvi, potvrda(1, 'V02')]);
    const { prekid } = await SL.posaljiRed(f, 'https://s.example', 'tok', stavke, (i) => ishodi.push(i));
    assert.ok(prekid, 'slanje je prekinuto');
    assert.equal(prekid.kod, prvi.telo ? 'NEVAZECA_PRIJAVA' : 'HTTP_' + prvi.status);
    assert.equal(ishodi.length, 0, 'nijedan paket nije izasao iz reda');
    assert.equal(f.pozivi.length, 1);
  }
  const ishodi = [], f = lazniFetch([potvrda(5, 'V01'), potvrda(6, 'V02')]);
  const { prekid } = await SL.posaljiRed(f, 'https://s.example', 'tok', stavke, (i) => ishodi.push(i));
  assert.equal(prekid, null);
  assert.deepEqual(ishodi.map((i) => [i.kljuc, i.potvrda.broj]), [['a|V01', 5], ['a|V02', 6]]);
  assert.deepEqual(await SL.posaljiRed(lazniFetch([]), 'https://s.example', 'tok', [], () => assert.fail('prazan red')), { prekid: null });
});

test('f42: zicanje — studio salje red sam (online, povratak na karticu, sat), ulaz i bundle nose izmenu', () => {
  const app = procitaj('studio/app.js'), html = procitaj('studio/index.html'), css = procitaj('studio/studio.css');
  assert.ok(app.includes('SL.privremena(e)') && app.includes('SL.porukaCekanja(navigator.onLine'), 'rucno slanje: privremena smetnja ide u red sa srpskom porukom');
  assert.ok(!/slanjeInfo\(e\.message \+/.test(app), 'stara poruka sastavljena od sirove greske je uklonjena');
  assert.ok(app.includes('SL.posaljiRed(fetchStudija'), 'red salje predaja/slanje.js posaljiRed');
  assert.ok(/addEventListener\('online'/.test(app) && /visibilitychange/.test(app) && /function zakaziRed/.test(app), 'okidaci: online, povratak na karticu, sat');
  assert.ok(app.includes('if (redUToku) await redUToku;'), 'rucno slanje ceka slanje reda (stariji paket ne stize posle novijeg)');
  // okidaci su posle starta: const LOKALNO je pre prvog poziva (TDZ, isto pravilo kao f35)
  assert.ok(app.indexOf('const LOKALNO') < app.indexOf("addEventListener('online'"));
  // istekla prijava vise ne izbacuje paket iz reda
  const red = app.slice(app.indexOf('function posaljiIzReda'), app.indexOf('// ------------------------------------------------------------ na telefon'));
  assert.ok(red.includes("prekid.kod === 'NEVAZECA_PRIJAVA'") && red.indexOf('izReda(') < red.indexOf("prekid.kod === 'NEVAZECA_PRIJAVA'"), 'izReda se zove samo iz ishoda paketa');
  assert.equal((red.match(/izReda\(/g) || []).length, 1);
  assert.ok(html.includes('id="cekaSlanje"') && css.includes('.potvrda.ceka') && css.includes('#slanjeInfo.ceka'));
  assert.ok(html.indexOf('id="cekaSlanje"') < html.indexOf('id="posaljiProfesoru"'), '„Čeka slanje“ stoji iznad dugmadi');
  const bundle = procitaj('studio/cadlab.bundle.js');
  assert.ok(bundle.includes('function privremena(') && bundle.includes('function posaljiRed(') && bundle.includes('ROK_ADRESE_MS'), 'bundle zastareo: node tools/build-studio.js');
  assert.ok(procitaj('studio/ulaz.js').includes('SL.adresaServera('), 'stranica ulaza cita adresu istim putem (bez mreze: srpska poruka)');
  assert.ok(procitaj('studio/proba.js').includes("ok('F42:"), 'samoproba ima korak F42');
  assert.ok(/"test": "[^"]*tests\/f42-slanje-bez-mreze\.test\.js/.test(procitaj('package.json')), 'f42 u npm test');
});
