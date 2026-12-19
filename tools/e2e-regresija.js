'use strict';
/**
 * cad-lab / tools / e2e-regresija.js (K13-10: T1 + T7 objedinjen Edge headless regresioni test)
 * Proverava staticke brane + zive DOM scenarije u jednom headless Edge procesu (bez novih npm zavisnosti):
 *   - Staticke brane: SB1 (P1 bez pinch-null), SB2 (P2 dialog[open]), SB3 (11 statickih <dialog>)
 *   - Scenario 1 (P1): pinch-zum tokom aktivne komande LINE ne crta fantom-tacku; tap posle pinch-a nastavlja
 *   - Scenario 2 (P2): svih 5 ranije necuvanih dijaloga (kako, psvt, uputstva, zadatak1, server) cuvaju fokus, Enter i Esc
 *   - Scenario 3 (N62+N63): prevlacenje prsta > 8 px bez lupe ne ispaljuje tacku u LINE i ne naoruzava tiho okvir izbora; tap i dvo-tap rade
 *
 * Upotreba:
 *   node tools/e2e-regresija.js                 (izlaz 0 = sve zeleno, 1 = pad tvrdnje, 2 = tehnicka greska/nema browsera)
 *   node tools/e2e-regresija.js --dijagnostika  (izlaz 0 i uz crvene tvrdnje, radi poredjenja)
 */
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { pathToFileURL } = require('url');

const PROJEKAT = path.join(__dirname, '..');
const DIJAGNOSTIKA = process.argv.includes('--dijagnostika');
const KANDIDATI = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome',
];
const EDGE = process.env.CADLAB_BROWSER || KANDIDATI.find((p) => fs.existsSync(p));
if (!EDGE) { console.error('Nema Edge/Chrome; postavi CADLAB_BROWSER'); process.exit(2); }

const STUDIO = pathToFileURL(path.join(PROJEKAT, 'studio', 'index.html')).href;

// ---------------------------------------------------------------- staticke brane
const DIJALOZI = ['dnevnik', 'dril', 'kako', 'psvt', 'server', 'slojevi', 'stampa', 'uputstva', 'uvecanje', 'zaglavlje', 'zadatak1', 'zadatak2'];
const staticki = [];
const sok = (ime, tvrdnja, dokaz) => staticki.push({ ime, ok: !!tvrdnja, dokaz: String(dokaz).slice(0, 220) });
{
  const appJs = fs.readFileSync(path.join(PROJEKAT, 'studio', 'app.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(PROJEKAT, 'studio', 'index.html'), 'utf8');

  const bugLinija = 'if (prsti.size < 2) pinch = null';
  sok('SB1 (P1) app.js bez pinch-null linije (N1)', !appJs.includes(bugLinija),
    appJs.includes(bugLinija) ? 'linija i dalje u app.js (fantom-tacka iz pinch-a)' : 'linije nema');

  const gi0 = appJs.indexOf("document.addEventListener('keydown'");
  const gi = gi0 >= 0 ? appJs.indexOf("document.addEventListener('keydown'", gi0 + 1) : -1;
  const guard = gi >= 0 ? appJs.slice(gi, gi + 1500) : '';
  const pokriveni = DIJALOZI.filter((d) => guard.includes(`$('${d}Dlg').open`));
  const genericka = guard.includes('dialog[open]');
  sok('SB2 (P2) cuvar pokriva svih 12 dijaloga (ili dialog[open])', genericka || pokriveni.length === DIJALOZI.length,
    genericka ? 'genericka grana dialog[open]' : 'cuvar pokriva ' + pokriveni.length + '/12: ' + pokriveni.join(','));

  const br = (indexHtml.match(/<dialog\b/g) || []).length;
  sok('SB3 (kontrola) index.html ima 12 statickih <dialog> (F96: + zadatak2)', br === 12, 'nadjeno ' + br);
}

// ---------------------------------------------------------------- wrapper (3 scenarija u jednom Edge procesu)
const WRAP_JS = `
(async function () {
  const st = document.getElementById('studio');
  const out = { koraci: [] };
  const ok = (ime, tvrdnja, dokaz) => out.koraci.push({ ime, ok: !!tvrdnja, dokaz: String(dokaz).slice(0, 220) });
  const cekajStudio = async () => {
    for (let i = 0; i < 300 && !(st.contentWindow.cadlabStudio && st.contentWindow.document.readyState === 'complete'); i++)
      await new Promise((r) => setTimeout(r, 25));
    if (!st.contentWindow.cadlabStudio) throw new Error('cadlabStudio se nije javio');
    return st.contentWindow;
  };
  const osveziOkvir = async (oznaka) => {
    st.contentWindow.__stariDok = true;
    st.contentWindow.location.reload();
    for (let i = 0; i < 300 && (st.contentWindow.__stariDok || !st.contentWindow.cadlabStudio || st.contentWindow.document.readyState !== 'complete'); i++)
      await new Promise((r) => setTimeout(r, 25));
    if (st.contentWindow.__stariDok || !st.contentWindow.cadlabStudio) throw new Error('reload se nije zavrsio za ' + oznaka);
    return st.contentWindow;
  };
  try {
    // ==================== SCENARIO 1: P1 pinch fantom-tacka ====================
    {
      const w = await cekajStudio();
      const C = w.cadlabStudio;
      const platno = w.document.getElementById('platno');
      const pik = (tip, id, x, y) => {
        const r = platno.getBoundingClientRect();
        platno.dispatchEvent(new w.PointerEvent(tip, { pointerId: id, isPrimary: id === 1, pointerType: 'touch',
          clientX: r.left + x, clientY: r.top + y, bubbles: true, cancelable: true }));
      };
      const pd = (id, x, y) => pik('pointerdown', id, x, y);
      const pm = (id, x, y) => pik('pointermove', id, x, y);
      const pu = (id, x, y) => pik('pointerup', id, x, y);
      const tick = () => new Promise((r) => setTimeout(r, 40));
      const dnevnik = () => {
        const k = Object.keys(w.localStorage).find((x) => x.includes('dnevnik'));
        if (!k) return '(nema dnevnik kljuc)';
        return w.localStorage.getItem(k).split('\\n').filter(Boolean).slice(-4).map((l) => {
          try { const d = JSON.parse(l); return d.ev + (d.izvor ? ':' + d.izvor : '') + (d.id ? '(' + d.id + ')' : ''); }
          catch (_) { return l.slice(0, 60); }
        }).join(' | ');
      };
      const ent = () => C.S.ent.length;

      C.pokreni('LINE');
      await tick();
      ok('LINE pokrenut', C.S.kom && C.S.kom.ime === 'LINE', C.S.kom && C.S.kom.ime);

      pd(1, 150, 350); pu(1, 150, 350);
      await tick();
      const e0 = ent(), d0 = dnevnik();
      ok('tap postavlja prvu tacku bez entiteta', e0 === 0 && /tacka:dodir/.test(d0), 'ent=' + e0 + ' | ' + d0);

      const s0 = +C.S.view.s.toFixed(4);
      pd(1, 120, 600); pd(2, 270, 600);
      pm(1, 70, 600); pm(2, 320, 600);
      pu(1, 70, 600);
      pu(2, 320, 600);
      await tick();
      const e1 = ent(), d1 = dnevnik(), s1 = +C.S.view.s.toFixed(4);
      ok('A2 pinch zaista zumira', s1 !== s0, s0 + ' -> ' + s1);
      ok('A1 pinch NE crta fantom-tacku (entitet isti)', e1 === e0, 'ent ' + e0 + ' -> ' + e1 + ' | ' + d1);
      ok('A1b dnevnik bez linija:dodir iz pinch-a', !/linija:dodir/.test(d1), d1);

      pd(1, 200, 350); pu(1, 200, 350);
      await tick();
      const e2 = ent(), d2 = dnevnik();
      ok('A3 kontrola: tap posle pinch-a crta sledeci segment LINE', e2 === e1 + 1 && C.S.kom && C.S.kom.ime === 'LINE',
        'ent ' + e1 + ' -> ' + e2 + ' | ' + d2);

      C.predaj('');
      await tick();
      ok('A4 pre: komanda zavrsena', C.S.kom === null, C.S.kom && C.S.kom.ime);
      const e3pre = ent(), iz3pre = (C.S.izbor || []).length;
      pd(1, 120, 620); pd(2, 270, 620); pm(2, 330, 620); pu(1, 120, 620); pu(2, 330, 620);
      await tick();
      const e3 = ent(), iz3 = (C.S.izbor || []).length;
      ok('A4 kontrola: pinch bez komande ne crta', e3 === e3pre && !C.S.prozorIzbora,
        'ent ' + e3pre + '->' + e3 + ', izbor ' + iz3pre + '->' + iz3 + ', prozor=' + !!C.S.prozorIzbora);
    }

    // ==================== SCENARIO 2: P2 dijalozi ====================
    {
      const w = await osveziOkvir('scenario 2');
      const C = w.cadlabStudio;
      const D = w.document;
      const tick = () => new Promise((r) => setTimeout(r, 40));
      const $ = (id) => D.getElementById(id);
      const akt = () => D.activeElement;
      const gde = (el) => !el ? 'null' : ('#' + (el.id || el.tagName));
      const tipka = (el, key) => el.dispatchEvent(new w.KeyboardEvent('keydown',
        { key, bubbles: true, cancelable: true }));

      const NECUVANI = [
        ['kako',      'btnKako',       'zatvoriKako'],
        ['psvt',      'btnPsvt',       'zatvoriPsvt'],
        ['uputstva',  'btnUputstva',   'zatvoriUputstva'],
        ['zadatak1',  'btnZadatak1',   'zatvoriZadatak1'],
        ['zadatak2',  'btnZadatak2',   'zatvoriZadatak2'],
        ['server',    'podlogaServer', 'zatvoriServer'],
      ];

      for (const [ime, otvarac, zatvori] of NECUVANI) {
        const dlg = $(ime + 'Dlg');
        $(otvarac).click();
        await tick();
        ok(ime + ': dijalog otvoren', dlg.open === true, 'open=' + dlg.open);

        const btn = $(zatvori);
        btn.focus();
        tipka(btn, 'L');
        await tick();
        ok('S-' + ime + ': slovo NE izbacuje fokus iz dijaloga', dlg.contains(akt()),
          'fokus -> ' + gde(akt()));

        C.pokreni('LINE');
        await tick();
        btn.focus();
        tipka(btn, 'Enter');
        await tick();
        ok('E-' + ime + ': Enter NE zavrsava komandu', C.S.kom && C.S.kom.ime === 'LINE',
          'kom=' + (C.S.kom && C.S.kom.ime || 'null'));

        C.pokreni('LINE');
        await tick();
        btn.focus();
        tipka(btn, 'Escape');
        await tick();
        ok('ES-' + ime + ': Esc NE prekida komandu', C.S.kom && C.S.kom.ime === 'LINE',
          'kom=' + (C.S.kom && C.S.kom.ime || 'null'));

        if (C.S.kom) C.predaj('');
        if (dlg.open) dlg.close();
        await tick();
      }

      // K2: bez dijaloga slovo ide u komandnu liniju
      D.body.focus();
      tipka(D.body, 'L');
      await tick();
      ok('K2 kontrola: bez dijaloga slovo fokusira unos', akt() === $('unos'), 'fokus -> ' + gde(akt()));
      $('unos').blur();

      // K3: Enter u samoj komandnoj liniji zavrsava komandu
      C.pokreni('LINE');
      await tick();
      const unos = $('unos');
      unos.focus();
      tipka(unos, 'Enter');
      await tick();
      ok('K3 kontrola: Enter u unos zavrsava LINE', C.S.kom === null, 'kom=' + (C.S.kom && C.S.kom.ime || 'null'));
    }

    // ==================== SCENARIO 3: T7 (N62+N63) touch drag vs tap ====================
    {
      try {
        const ls = st.contentWindow.localStorage;
        for (const k of Object.keys(ls)) if (k.startsWith('cadlab.')) ls.removeItem(k);
      } catch (_) {}
      const w = await osveziOkvir('scenario 3');
      const C = w.cadlabStudio;
      const canvas = w.document.getElementById('platno');
      const rect = canvas.getBoundingClientRect();
      const tick = (ms) => new Promise((r) => setTimeout(r, ms || 25));
      const dodir = (tip, id, x, y) => canvas.dispatchEvent(new w.PointerEvent(tip, {
        pointerId: id, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true,
        clientX: Math.round(x), clientY: Math.round(y), button: 0, buttons: tip === 'pointerup' ? 0 : 1
      }));
      const gesta = async (vrsta, id, od, doo, koraka) => {
        const cx = (f) => rect.left + rect.width * f[0], cy = (f) => rect.top + rect.height * f[1];
        dodir('pointerdown', id, cx(od), cy(od));
        if (vrsta === 'tap') { await tick(10); dodir('pointerup', id, cx(od), cy(od)); return; }
        for (let i = 1; i <= (koraka || 12); i++) {
          const t = i / (koraka || 12);
          await tick(12);
          dodir('pointermove', id, cx(od) + (cx(doo) - cx(od)) * t, cy(od) + (cy(doo) - cy(od)) * t);
        }
        await tick(12);
        dodir('pointerup', id, cx(doo), cy(doo));
      };

      const eStart = C.S.ent.length;
      C.pokreni('LINE');
      await gesta('tap', 11, [0.30, 0.30]);
      await tick(40);
      await gesta('tap', 12, [0.60, 0.30]);
      await tick(60);
      const eF1 = C.S.ent.length;
      ok('T7-f1 tap-tap u LINE crta liniju', eF1 === eStart + 1 && C.S.kom && C.S.kom.ime === 'LINE',
        'ent ' + eStart + '->' + eF1);

      // N62: prevlacenje 200+ px bez lupe NE sme ispaliti tacku
      await gesta('povlaci', 13, [0.20, 0.70], [0.80, 0.70], 14);
      await tick(60);
      const eF2 = C.S.ent.length;
      ok('T7-f2 (N62) prevlacenje prsta u LINE NE crta fantom-tacku', eF2 === eF1,
        'ent ' + eF1 + '->' + eF2);

      // N63: prevlacenje bez komande u prazno NE naoruzava tiho prozorIzbora
      C.predaj('');
      await tick(40);
      await gesta('povlaci', 14, [0.10, 0.15], [0.22, 0.25], 8);
      await tick(60);
      ok('T7-f3 (N63) prevlacenje bez komande u prazno NE naoruzava prozorIzbora', C.S.prozorIzbora === null,
        'prozorIzbora=' + JSON.stringify(C.S.prozorIzbora));

      // Kontrola: cist dvo-tap u prazno i dalje radi kao okvir izbora
      if (C.S.prozorIzbora || (C.S.izbor && C.S.izbor.length)) C.desniKlik();
      await tick(40);
      await gesta('tap', 15, [0.25, 0.45]);
      await tick(40);
      const ugao = C.S.prozorIzbora;
      await gesta('tap', 16, [0.75, 0.45]);
      await tick(60);
      ok('T7-f4 kontrola: cist dvo-tap u prazno naoruzava i zatvara okvir izbora',
        ugao !== null && C.S.prozorIzbora === null,
        'ugao=' + !!ugao + ', posle=' + C.S.prozorIzbora);
    }
  } catch (e) { out.greska = String((e && e.message) || e); }
  const pre = document.createElement('pre');
  pre.id = 'e2e-regresija-rezultat'; pre.hidden = true;
  pre.textContent = JSON.stringify(out);
  document.body.appendChild(pre);
})();
`;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadlab-e2e-regresija-'));
const wrapPath = path.join(tmpDir, 'wrap.html');
const profil = path.join(tmpDir, 'profil');
fs.mkdirSync(profil, { recursive: true });
const wrap = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#000}iframe{border:0;width:390px;height:844px;display:block}</style></head>
<body><iframe id="studio" src="${STUDIO}"></iframe><script>${WRAP_JS}</scr` + `ipt></body></html>`;
fs.writeFileSync(wrapPath, wrap, 'utf8');

const baza = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--allow-file-access-from-files', `--user-data-dir=${profil}`, '--virtual-time-budget=35000'];

let dom;
try {
  dom = execFileSync(EDGE, [...baza, '--dump-dom', pathToFileURL(wrapPath).href],
    { encoding: 'utf8', timeout: 120000, maxBuffer: 32 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
} finally {
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
}

const m = /<pre id="e2e-regresija-rezultat" hidden="">([\s\S]*?)<\/pre>/.exec(dom);
const rezultat = m
  ? JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'))
  : { greska: 'nema <pre id="e2e-regresija-rezultat"> u --dump-dom izlazu' };
rezultat.statickeBrane = staticki;

console.log('--- STATIČKE BRANE ---');
console.table(staticki);
console.log('--- DOM (Edge, 1 run) ---');
console.table(rezultat.koraci || []);
if (rezultat.greska) console.error('GRESKA:', rezultat.greska);
const svi = [...staticki, ...(rezultat.koraci || [])];
const crveni = svi.filter((k) => !k.ok);
console.log(crveni.length ? `CRVENIH: ${crveni.length} (od ${svi.length})` : `SVE ZELENO (${svi.length}/${svi.length})`);
if (rezultat.greska || !rezultat.koraci || !rezultat.koraci.length) process.exit(2);
if (crveni.length && !DIJAGNOSTIKA) process.exit(1);
process.exit(0);
