'use strict';
// node tools/e2e-studio.js [izlazDir]
// Headless Edge/Chrome: (1) samoproba studija (?proba=1) za svaku vezbu -> #proba-rezultat,
// (2) snimci ekrana telefon 390x844 i laptop 1366x768. Bez npm zavisnosti.
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const root = path.join(__dirname, '..');
const izlaz = path.resolve(process.argv[2] || path.join(root, 'artifacts'));
fs.mkdirSync(izlaz, { recursive: true });
const KANDIDATI = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome',
];
const brauzer = process.env.CADLAB_BROWSER || KANDIDATI.find((p) => fs.existsSync(p));
if (!brauzer) { console.error('Nema Edge/Chrome; postavi CADLAB_BROWSER'); process.exit(2); }
const profil = fs.mkdtempSync(path.join(izlaz, 'profil-'));
const url = (q) => pathToFileURL(path.join(root, 'studio', 'index.html')).href + q;
const baza = ['--headless=new', '--disable-gpu', '--no-first-run', '--allow-file-access-from-files', `--user-data-dir=${profil}`, '--virtual-time-budget=4000'];
const run = (args) => execFileSync(brauzer, [...baza, ...args], { encoding: 'utf8', timeout: 60000, maxBuffer: 32 << 20, stdio: ['ignore', 'pipe', 'ignore'] });

const { VEZBE } = require('../katalog/vezbe');
const QD = require('../tests/qr-dekoder');
let sve = true;
const red = [];
for (const v of VEZBE) {
  const dom = run(['--dump-dom', url(`?proba=1&indeks=2024/0123&vezba=${v.id}`)]);
  const m = /<pre id="proba-rezultat" hidden="">([\s\S]*?)<\/pre>/.exec(dom);
  if (!m) { sve = false; red.push({ vezba: v.id, prolazi: false, greska: 'nema #proba-rezultat' }); continue; }
  const r = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
  if (r.telefonQr) { // QR iz pregledaca -> nezavisan dekoder (tests/qr-dekoder.js)
    let t = ''; try { t = QD.dekodiraj(QD.izSvg(r.telefonQr)).tekst; } catch (e) { t = 'GRESKA ' + e.message; }
    const dobar = t === r.telefonUrl; r.koraci.push({ ime: 'QR studija se cita kao link indeksa', ok: dobar }); if (!dobar) { r.prolazi = false; console.log('QR:', t, '!=', r.telefonUrl); }
  } else { r.koraci.push({ ime: 'QR studija postoji', ok: false }); r.prolazi = false; }
  if (!r.prolazi) sve = false;
  if (r.cadpack) { fs.mkdirSync(path.join(izlaz, 'predaje'), { recursive: true }); fs.writeFileSync(path.join(izlaz, 'predaje', `cadlab-2024_0123-${v.id}.cadpack`), r.cadpack); }
  red.push({ vezba: v.id, prolazi: r.prolazi, koraka: r.koraci.length, pali: r.koraci.filter((k) => !k.ok).map((k) => k.ime).join('; ') || (r.greska || '') });
}
console.table(red);
// predaje iz pregledaca -> profesorski alat (isti modul, Node strana)
const pr = require('child_process').spawnSync(process.execPath, [path.join(root, 'tools', 'cadpack-proveri.js'), path.join(izlaz, 'predaje'), '--html', path.join(izlaz, 'pregled-predaja.html'), '--csv', path.join(izlaz, 'ocene.csv')], { encoding: 'utf8' });
console.log(pr.stdout);
if (pr.status !== 0) { sve = false; console.log('cadpack-proveri: PAD', pr.stdout, pr.stderr); }
// headless prozor na Windows-u ne ide ispod ~500 px, pa se telefon meri kroz iframe tacne sirine
const okvir = path.join(izlaz, 'okvir-telefon.html');
fs.writeFileSync(okvir, `<!doctype html><body style="margin:0;background:#000"><iframe src="${url('?proba=1&snimak=1&indeks=2024/0123&vezba=V12')}" style="border:0;width:390px;height:844px;display:block"></iframe>`);
for (const [ime, vel, adresa] of [['studio-telefon-390x844.png', '600,844', pathToFileURL(okvir).href], ['studio-laptop-1366x768.png', '1366,768', url('?proba=1&snimak=1&indeks=2024/0123&vezba=V12')]]) {
  run([`--window-size=${vel}`, '--hide-scrollbars', `--screenshot=${path.join(izlaz, ime)}`, adresa]);
  console.log('snimak', path.join(izlaz, ime), fs.existsSync(path.join(izlaz, ime)) ? fs.statSync(path.join(izlaz, ime)).size + ' B' : 'NEMA');
}
try { fs.rmSync(profil, { recursive: true, force: true }); } catch (_) { /* Edge ponekad drzi profil jos trenutak */ }
console.log(sve ? 'E2E: sve vezbe prolaze' : 'E2E: PAD');
process.exit(sve ? 0 : 1);
