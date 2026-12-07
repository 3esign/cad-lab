'use strict';
// F35: prijava QR kodom tima (studio/ulaz.html) i „Pošalji profesoru“ preko servera Urbanog zurnala (predaja/slanje.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const SL = require('../predaja/slanje.js');
const PK = require('../predaja/cadpack.js');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

/** Lazni fetch: niz odgovora po redu; pamti pozive. */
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

test('f35: QR tima se cita iz koda, linka i #t=&k= oblika (kao u Urbanom zurnalu)', () => {
  assert.deepEqual(SL.izvuciQr('T05-ABCDEFGHJK'), { tim: 'T05', kod: 'ABCDEFGHJK' });
  assert.deepEqual(SL.izvuciQr('https://3esign.github.io/computing-studio-cartography/#t05-abcdefghjk'), { tim: 'T05', kod: 'ABCDEFGHJK' });
  assert.deepEqual(SL.izvuciQr('https://x/#t=T41&k=KOD2345'), { tim: 'T41', kod: 'KOD2345' });
  assert.deepEqual(SL.izvuciQr('  #T12-XY23  '), { tim: 'T12', kod: 'XY23' });
  for (const los of ['', 'T5-ABCDEF', 'https://3esign.github.io/cad-lab/', '#t=T41', 'xT05-ABCD', '#t=<b>&k=ABCDEF']) assert.equal(SL.izvuciQr(los), null, los);
});

test('f35: adresa servera samo https (ili localhost); ?api= vazi samo lokalno', async () => {
  assert.equal(SL.cistaAdresa('https://abc-def.trycloudflare.com/'), 'https://abc-def.trycloudflare.com');
  assert.equal(SL.cistaAdresa('http://127.0.0.1:4795'), 'http://127.0.0.1:4795');
  for (const los of ['http://zlo.example', 'javascript:alert(1)', 'https://a.b/put', '']) assert.equal(SL.cistaAdresa(los), '', los);

  const f = lazniFetch([{ status: 200, telo: { api: 'https://laptop-x.trycloudflare.com' } }]);
  assert.equal(await SL.adresaServera(f, { api: 'http://127.0.0.1:1', lokalno: false }), 'https://laptop-x.trycloudflare.com');
  assert.ok(f.pozivi[0].url.startsWith(SL.ENDPOINT_URL + '?t='));
  assert.equal(await SL.adresaServera(lazniFetch([]), { api: 'http://127.0.0.1:4795', lokalno: true }), 'http://127.0.0.1:4795');

  await assert.rejects(SL.adresaServera(lazniFetch([{ status: 200, telo: { api: 'http://zlo.example' } }])), (e) => e.kod === 'BEZ_ADRESE');
  await assert.rejects(SL.adresaServera(lazniFetch([{ status: 404, telo: {} }])), (e) => e.kod === 'BEZ_ADRESE');
});

test('f35: ulaz i slanje — zahtev, token u zaglavlju, poruke servera i mreze stizu studentu', async () => {
  const f = lazniFetch([
    { status: 200, telo: { ok: true, tim: 'T41', indeks: '125/26', u_timu: true, token: 'tok_' + 'x'.repeat(30) } },
    { status: 200, telo: { ok: true, broj: 7, vreme: '2026-12-07T09:31:00.000Z', sha256: 'ab'.repeat(32), vezba: 'V03', tim: 'T41', indeks: '125/26', u_timu: true, ponovljeno: false, bajtova: 10 } },
    { status: 409, telo: { ok: false, kod_greske: 'DRUGI_INDEKS', poruka: 'Crtež je za indeks X' } },
    { status: 502 },
    new TypeError('Failed to fetch'),
  ]);
  const u = await SL.ulaz(f, 'https://s.example', { tim: 'T41', kod: 'KOD', indeks: '125/26' });
  assert.equal(u.token.length, 34);
  assert.equal(f.pozivi[0].url, 'https://s.example/api/cad/ulaz');
  assert.deepEqual(JSON.parse(f.pozivi[0].opcije.body), { tim: 'T41', kod: 'KOD', indeks: '125/26' });

  const pt = await SL.posalji(f, 'https://s.example', u.token, '{"format":"cadpack/1"}');
  assert.equal(pt.broj, 7);
  assert.equal(f.pozivi[1].url, 'https://s.example/api/cad/predaja');
  assert.equal(f.pozivi[1].opcije.headers.Authorization, 'Bearer ' + u.token);
  assert.equal(f.pozivi[1].opcije.body, '{"format":"cadpack/1"}');
  assert.match(SL.tekstPotvrde(pt), /^Primljeno: predaja br\. 7 · V03 · \d{2}\.12\. u \d{2}:31 · otisak abababab/);
  assert.match(SL.tekstPotvrde({ ...pt, ponovljeno: true, u_timu: false }), /već bio primljen.*nije na spisku tima/);

  await assert.rejects(SL.posalji(f, 'https://s.example', u.token, '{}'), (e) => e.kod === 'DRUGI_INDEKS' && e.message === 'Crtež je za indeks X' && e.status === 409);
  await assert.rejects(SL.posalji(f, 'https://s.example', u.token, '{}'), (e) => e.kod === 'HTTP_502' && /502/.test(e.message));
  await assert.rejects(SL.posalji(f, 'https://s.example', u.token, '{}'), (e) => e.kod === 'MREZA');
});

test('f35: pravi .cadpack ima oblik koji server prima (format, manifest, indeks, vezba, manifest_sha256)', () => {
  const p = PK.sastavi({ indeks: '125/26', vezba: 'V03', ent: [], dnevnik: '' });
  const pk = JSON.parse(p.tekst);
  assert.equal(pk.format, 'cadpack/1');
  assert.equal(pk.manifest.indeks, '125/26');
  assert.match(pk.manifest.vezba, /^V\d{2}$/);
  assert.match(pk.manifest_sha256, /^[0-9a-f]{64}$/);
  assert.equal(typeof pk.delovi, 'object');
  assert.equal(SL.kljucIndeksa(' 125 / 26 '), '125/26');
});

test('f35: zicanje — bundle, studio i stranica ulaza', () => {
  assert.ok(procitaj('tools/build-studio.js').includes("'predaja/slanje.js'"), 'predaja/slanje.js u MODULI');
  assert.ok(procitaj('studio/cadlab.bundle.js').includes('defs["predaja/slanje.js"]'), 'bundle zastareo: node tools/build-studio.js');
  const html = procitaj('studio/index.html'), app = procitaj('studio/app.js');
  assert.ok(html.includes('id="posaljiProfesoru"') && html.includes('id="slanjeInfo"') && html.includes('id="btnPrijava"'));
  assert.ok(app.includes("R('predaja/slanje.js')") && app.includes("$('posaljiProfesoru').onclick = posaljiProfesoru"));
  assert.ok(app.includes('posaljiIzReda();'), 'paket iz reda se salje pri otvaranju studija');
  // posaljiIzReda() cita LOKALNO sinhrono; deklaracija posle poziva = TDZ greska koju catch tiho proguta (red se nikad ne posalje)
  assert.ok(app.indexOf('const LOKALNO') > 0 && app.indexOf('const LOKALNO') < app.indexOf('posaljiIzReda();'), 'const LOKALNO mora biti pre poziva posaljiIzReda()');
  const ulaz = procitaj('studio/ulaz.html');
  // skripte nose oznaku verzije (?v=) od F37; tacnu vrednost proverava tests/f37-telefon-raspored.test.js
  assert.ok(/<script src="cadlab\.bundle\.js(\?v=[\w.-]+)?"><\/script>/.test(ulaz) && /<script src="ulaz\.js(\?v=[\w.-]+)?"><\/script>/.test(ulaz));
  assert.ok(ulaz.includes('lang="sr-Latn"') && ulaz.includes('accept="image/*"'));
  const js = procitaj('studio/ulaz.js');
  assert.ok(js.includes('/api/procitaj-qr') && js.includes('SL.ulaz(') && js.includes('history.replaceState'), 'ulaz.js: QR sa servera, prijava, kod se brise iz adrese');
  assert.ok(!/localStorage\.setItem\([^)]*kod/i.test(js), 'QR kod tima se ne cuva u pregledacu');
  assert.ok(js.includes('r.status === 422 && ms > 6000'), 'spor 422 (istek roka hladnog Pythona na serveru) dobija jos jedan pokusaj');
  assert.ok(/"test": "[^"]*tests\/f35-slanje\.test\.js/.test(procitaj('package.json')), 'f35 u npm test');
});

test('f35: cadpack-proveri --rekurzivno cita cad-predaje/<tim>/<indeks>/ (bez opcije samo prvi nivo)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadlab-f35-'));
  try {
    const pod = path.join(dir, 'T41', '125_26');
    fs.mkdirSync(pod, { recursive: true });
    fs.writeFileSync(path.join(pod, 'V03-20261207T093100Z-abcdef0123.cadpack'), PK.sastavi({ indeks: '125/26', vezba: 'V03', ent: [], dnevnik: '' }).tekst);
    const alat = path.join(root, 'tools', 'cadpack-proveri.js');
    const bez = spawnSync(process.execPath, [alat, dir, '--json'], { encoding: 'utf8' });
    const sa = spawnSync(process.execPath, [alat, dir, '--json', '--rekurzivno'], { encoding: 'utf8' });
    const broj = (r) => { try { const j = JSON.parse(r.stdout); return (Array.isArray(j) ? j : j.rezultati || []).length; } catch { return -1; } };
    assert.equal(broj(bez), 0, bez.stdout + bez.stderr);
    assert.equal(broj(sa), 1, sa.stdout + sa.stderr);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
