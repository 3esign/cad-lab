'use strict';
// F24: DWG uvoz pored DXF u predaji (predaja/dwg.js). .dwg se konvertuje u DXF preko AutoCAD
// accoreconsole (_.OPEN + _.DXFOUT 2018), pa isti proveriDxf ocenjuje kao DXF predaju.
// Testovi ne zovu pravi AutoCAD: pokreni se zamenjuje stub-om koji "konvertuje" tako sto upise
// pravi AutoCAD DXF fiksuru (tests/acad2025/v01_tacno_R12.dxf, ocena 100) na mesto gde skripta
// pise DXFOUT izlaz. Putanja do accoreconsole-a se testira nad privremenim korenom (ne zavisi od tela).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const DWG = require('../predaja/dwg');

const FIXTURA = path.join(__dirname, 'acad2025', 'v01_tacno_R12.dxf');
const RADNI = path.join(__dirname, '..', 'artifacts', 'dwg-test');

// stub "accoreconsole": cita .scr iz args, iz njega izvadi DXFOUT izlaz i upise fiksuru kao da ga je AutoCAD napravio
function stubPokreni(cmd, args) {
  const scr = args[args.indexOf('/s') + 1];
  const tekst = fs.readFileSync(scr, 'utf8');
  const m = tekst.match(/\(dwg2dxf "([^"]+)" "([^"]+)"\)/);
  assert.ok(m, 'skripta ima dwg2dxf poziv: ' + tekst);
  fs.writeFileSync(m[2], fs.readFileSync(FIXTURA, 'utf8'));
  return 'REZ otvoren ' + m[1] + '\nREZ dxfout ' + m[2];
}

test('skriptaZaKonverziju: OPEN dwg + DXFOUT 2018 + QUIT, putanje sa kosim crtama (i kad dodju sa nazadnim)', () => {
  const s = DWG.skriptaZaKonverziju('D:\\Projekti\\x\\v01.dwg', 'C:\\tmp\\v01.dwg.dxf');
  assert.ok(s.includes('(command "_.OPEN" dwg)'));
  assert.ok(s.includes('(command "_.DXFOUT" dxf "16")'), 'DXFOUT 2018 kao u F22 (preciznost 16)');
  assert.ok(s.includes('(dwg2dxf "D:/Projekti/x/v01.dwg" "C:/tmp/v01.dwg.dxf")'), s);
  assert.ok(s.trim().endsWith('_.QUIT _Y'));
});

test('nadjiAccoreconsole: nad bogus korenom vraca null; env CADLAB_ACCORECONSOLE ima prednost; nova verzija prva', () => {
  assert.equal(DWG.nadjiAccoreconsole(path.join(RADNI, 'nema-ovde')), null);
  // privremeni koren sa laznim accoreconsole-ima
  const lazni = path.join(RADNI, 'autodesk-root');
  fs.mkdirSync(path.join(lazni, 'Autodesk', 'AutoCAD 2025'), { recursive: true });
  fs.mkdirSync(path.join(lazni, 'Autodesk', 'AutoCAD 2027'), { recursive: true });
  fs.writeFileSync(path.join(lazni, 'Autodesk', 'AutoCAD 2025', 'accoreconsole.exe'), 'MZ');
  fs.writeFileSync(path.join(lazni, 'Autodesk', 'AutoCAD 2027', 'accoreconsole.exe'), 'MZ');
  const p = DWG.nadjiAccoreconsole(lazni);
  assert.ok(p.endsWith('AutoCAD 2027/accoreconsole.exe'), p);
  const stari = process.env.CADLAB_ACCORECONSOLE;
  process.env.CADLAB_ACCORECONSOLE = path.join(lazni, 'Autodesk', 'AutoCAD 2025', 'accoreconsole.exe');
  assert.ok(DWG.nadjiAccoreconsole(lazni).endsWith('AutoCAD 2025/accoreconsole.exe'));
  if (stari === undefined) delete process.env.CADLAB_ACCORECONSOLE; else process.env.CADLAB_ACCORECONSOLE = stari;
});

test('dwgDoDxf: pise .scr u radni folder, zove pokreni, cita nazad DXF koji je "napravio"', () => {
  fs.rmSync(RADNI, { recursive: true, force: true });
  fs.mkdirSync(RADNI, { recursive: true });
  const fakeExe = path.join(RADNI, 'accoreconsole.exe');
  fs.writeFileSync(fakeExe, 'MZ');
  const r = DWG.dwgDoDxf(path.join(RADNI, 'v01.dwg'), RADNI, { accoreconsole: fakeExe, pokreni: stubPokreni });
  assert.ok(fs.existsSync(r.scrPutanja));
  assert.ok(r.dxfPutanja.endsWith('v01.dwg.dxf'));
  assert.ok(r.dxf.includes('SECTION'), 'vracen je DXF tekst');
  assert.ok(r.log.includes('REZ dxfout'));
});

test('proveriDwg: DWG (stub konverzija na pravi AutoCAD DXF) = isti rezultat kao proveriDxf — ocena 100, ispravan, izvor dwg', () => {
  fs.rmSync(RADNI, { recursive: true, force: true });
  fs.mkdirSync(RADNI, { recursive: true });
  const fakeExe = path.join(RADNI, 'accoreconsole.exe');
  fs.writeFileSync(fakeExe, 'MZ');
  const r = DWG.proveriDwg(path.join(RADNI, 'v01_tacno.dwg'), { accoreconsole: fakeExe, pokreni: stubPokreni, radniFolder: RADNI });
  assert.equal(r.izvor, 'dwg');
  assert.deepEqual(r.greske, []);
  assert.equal(r.ispravan, true);
  assert.equal(r.indeks, '2024/0123');
  assert.equal(r.vezba, 'V01');
  assert.equal(r.ocena.poeni, 100);
  assert.ok(r.upozorenja.some((u) => u.includes('DWG konvertovan u DXF')), JSON.stringify(r.upozorenja));
  // mutacija: kad "AutoCAD" ne napravi DXF -> jasan pad, ne tiho preskakanje
  const bezIzlaza = () => { throw new Error('nema izlaza'); };
  const r2 = DWG.proveriDwg(path.join(RADNI, 'v01.dwg'), { accoreconsole: fakeExe, pokreni: bezIzlaza, radniFolder: RADNI });
  assert.equal(r2.ispravan, false);
  assert.ok(r2.greske[0].includes('DWG uvoz nije uspeo'), r2.greske[0]);
});

test('proveriDwg bez accoreconsole-a na telu: greska kaze da DWG uvoz zahteva AutoCAD', () => {
  const r = DWG.proveriDwg(path.join(RADNI, 'bilo.dwg'), { accoreconsole: path.join(RADNI, 'nema-me.exe'), radniFolder: RADNI });
  assert.equal(r.ispravan, false);
  assert.ok(r.greske[0].includes('accoreconsole nije nadjen'), r.greske[0]);
});

test('saBravomAccoreconsole: dva paralelna procesa se strogo serijski izvrsavaju (nikad 2 accoreconsole odjednom)', async () => {
  const cp = require('child_process');
  const os = require('os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadlab-brava-test-'));
  const brava = path.join(dir, 'accore.lock');
  const dwgMod = path.join(__dirname, '..', 'predaja', 'dwg.js').replace(/\\/g, '/');
  const skript = `
    const DWG = require(${JSON.stringify(dwgMod)});
    const arr = new Int32Array(new SharedArrayBuffer(4));
    const res = DWG.saBravomAccoreconsole(() => {
      const a = Date.now();
      Atomics.wait(arr, 0, 0, 220);
      const b = Date.now();
      return { a, b };
    }, { brava: ${JSON.stringify(brava)}, korakMs: 25, cekanjeMs: 5000 });
    process.stdout.write(JSON.stringify(res));
  `;
  const pusti = () => new Promise((resolve, reject) => {
    const p = cp.spawn(process.execPath, ['-e', skript], { encoding: 'utf8' });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => code === 0 ? resolve(JSON.parse(out)) : reject(new Error('exit ' + code + ': ' + err)));
  });
  try {
    const [r1, r2] = await Promise.all([pusti(), pusti()]);
    const [prvi, drugi] = r1.a <= r2.a ? [r1, r2] : [r2, r1];
    assert.ok(drugi.a >= prvi.b - 5, `preklapanje brave: prvi [${prvi.a}, ${prvi.b}], drugi [${drugi.a}, ${drugi.b}]`);
    assert.equal(fs.existsSync(brava), false, 'brava se brise posle izvrsenja');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('saBravomAccoreconsole: zastarela brava mrtvog PID-a se automatski oslobadja', () => {
  const os = require('os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadlab-brava-mrtav-'));
  const brava = path.join(dir, 'accore.lock');
  try {
    fs.writeFileSync(brava, JSON.stringify({ pid: 99999999, at: Date.now() }));
    const v = DWG.saBravomAccoreconsole(() => 'ok', { brava, pidZiv: () => false, cekanjeMs: 1000 });
    assert.equal(v, 'ok');
    assert.equal(fs.existsSync(brava), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pokreniAccoreconsole i ugasiPodstablo: gasi podstablo i sirocad na timeout/pad, ne dira cist izlaz 0', () => {
  const os = require('os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadlab-tree-test-'));
  const brava = path.join(dir, 'accore.lock');
  try {
    const ugaseni = [];
    DWG.pokreniAccoreconsole('fake', [], {
      brava,
      kapija: () => {},
      spawnSync: () => ({ pid: 4100, status: 0, stdout: 'ok', stderr: '' }),
      ugasiPodstablo: (pid) => ugaseni.push(pid),
    });
    assert.deepEqual(ugaseni, [], 'status 0 ne pokrece gasenje podstabla');

    DWG.pokreniAccoreconsole('fake', [], {
      brava,
      kapija: () => {},
      spawnSync: () => ({ pid: 4101, status: null, error: Object.assign(new Error('ETIMEDOUT'), { code: 'ETIMEDOUT' }) }),
      ugasiPodstablo: (pid) => ugaseni.push(pid),
    });
    DWG.pokreniAccoreconsole('fake', [], {
      brava,
      kapija: () => {},
      spawnSync: () => ({ pid: 4102, status: -536870911, stdout: '', stderr: '' }),
      ugasiPodstablo: (pid) => ugaseni.push(pid),
    });
    assert.deepEqual(ugaseni, [4101, 4102], 'timeout i pad moraju ugasiti procesno podstablo');

    const pozivi = [];
    DWG.ugasiPodstablo(4101, { platform: 'win32', izvrsi: (cmd, args) => { pozivi.push([cmd, args]); } });
    assert.equal(pozivi.length, 2);
    assert.equal(pozivi[0][0], 'taskkill');
    assert.deepEqual(pozivi[0][1], ['/F', '/T', '/PID', '4101']);
    assert.equal(pozivi[1][0], 'powershell');
    assert.ok(pozivi[1][1].join(' ').includes('ParentProcessId=4101'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// Kapija (2026-12-10): telo se 08. i 09.12. zamrzlo nocu na iscrpljenom commitu dok su radila 2-3 accoreconsole.
const DUBOKO = () => ({ commitMB: 20000, fizickaMB: 4000 });
const lokalno = (h, m = 0) => new Date(2026, 11, 10, h, m);

test('kapija: nocni prozor 01-05 h po lokalnom vremenu odbija, granice 00:59 i 05:00 prolaze, CADLAB_ACCORE_NOC=1 dozvoljava', () => {
  for (const [h, m] of [[1, 0], [2, 10], [4, 59]]) {
    const r = DWG.razlogZabraneAccore({ env: {}, sada: lokalno(h, m), memorija: DUBOKO });
    assert.ok(typeof r === 'string' && r.includes('nocnom prozoru'), h + ':' + m + ' -> ' + r);
  }
  for (const [h, m] of [[0, 59], [5, 0], [13, 30], [23, 59]]) {
    assert.equal(DWG.razlogZabraneAccore({ env: {}, sada: lokalno(h, m), memorija: DUBOKO }), false, h + ':' + m);
  }
  assert.equal(DWG.razlogZabraneAccore({ env: { CADLAB_ACCORE_NOC: '1' }, sada: lokalno(2, 10), memorija: DUBOKO }), false);
});

test('kapija: slobodan commit ispod praga odbija; neizmeren ne zabranjuje; prag iz CADLAB_ACCORE_MIN_COMMIT_MB', () => {
  const dan = lokalno(13, 0);
  const malo = DWG.razlogZabraneAccore({ env: {}, sada: dan, memorija: () => ({ commitMB: DWG.MIN_COMMIT_MB - 1 }) });
  assert.ok(typeof malo === 'string' && malo.includes('slobodan commit'), String(malo));
  assert.equal(DWG.razlogZabraneAccore({ env: {}, sada: dan, memorija: () => ({ commitMB: DWG.MIN_COMMIT_MB }) }), false);
  assert.equal(DWG.razlogZabraneAccore({ env: {}, sada: dan, memorija: () => null }), false, 'neizmereno: brava i dalje drzi 1 instancu');
  assert.ok(DWG.razlogZabraneAccore({ env: { CADLAB_ACCORE_MIN_COMMIT_MB: '30000' }, sada: dan, memorija: DUBOKO }));
  assert.equal(DWG.MIN_COMMIT_MB, 8192, 'jedna instanca do ~7 GB + 1 GB rezerve');
});

test('kapija: pokreniAccoreconsole ne pokrece proces kad kapija odbije i oslobadja bravu', () => {
  const os = require('os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadlab-kapija-'));
  const brava = path.join(dir, 'accore.lock');
  try {
    let pokrenut = 0;
    assert.throws(() => DWG.pokreniAccoreconsole('fake', [], {
      brava, env: {}, sada: lokalno(3, 0), memorija: DUBOKO,
      spawnSync: () => { pokrenut++; return { pid: 1, status: 0 }; },
    }), (e) => e.code === 'CADLAB_ACCORE_KAPIJA');
    assert.throws(() => DWG.pokreniAccoreconsole('fake', [], {
      brava, env: {}, sada: lokalno(13, 0), memorija: () => ({ commitMB: 3000 }),
      spawnSync: () => { pokrenut++; return { pid: 1, status: 0 }; },
    }), (e) => e.code === 'CADLAB_ACCORE_KAPIJA');
    assert.equal(pokrenut, 0, 'odbijena kapija ne sme da pokrene accoreconsole');
    assert.equal(fs.existsSync(brava), false, 'brava se oslobadja i posle odbijanja');
    const r = DWG.pokreniAccoreconsole('fake', [], { brava, env: {}, sada: lokalno(13, 0), memorija: DUBOKO, spawnSync: () => { pokrenut++; return { pid: 2, status: 0 }; } });
    assert.equal(r.status, 0);
    assert.equal(pokrenut, 1, 'danju i sa dovoljno commita proces se pokrece');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('kapija: slobodnaMemorijaMB cita FreeVirtualMemory/FreePhysicalMemory (KB) i vraca null kad ne moze da izmeri', () => {
  assert.deepEqual(DWG.slobodnaMemorijaMB({ platform: 'win32', izvrsi: () => ({ stdout: '13175372 951460' + String.fromCharCode(13, 10) }) }), { commitMB: 12867, fizickaMB: 929 });
  assert.equal(DWG.slobodnaMemorijaMB({ platform: 'linux' }), null);
  assert.equal(DWG.slobodnaMemorijaMB({ platform: 'win32', izvrsi: () => ({ stdout: '' }) }), null);
  assert.equal(DWG.slobodnaMemorijaMB({ platform: 'win32', izvrsi: () => { throw new Error('nema powershell'); } }), null);
});

test('kapija u testovima: odbijanje pri pokretanju (CADLAB_ACCORE_KAPIJA) postaje skip sa razlogom; svaka druga greska ostaje pad', async () => {
  const { kapijaKaoSkip } = require('./acad-kapija.cjs');
  const os = require('os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadlab-kapija-skip-'));
  const brava = path.join(dir, 'accore.lock');
  const lazniT = () => { const t = { razlog: null, skip: (m) => { t.razlog = m; } }; return t; };
  try {
    // pravi put: kapija odbija u pokreniAccoreconsole (commit pao posle ucitavanja testa), proces se ne pokrece
    let pokrenut = 0, posle = 0;
    const t1 = lazniT();
    const r1 = kapijaKaoSkip(() => {
      DWG.pokreniAccoreconsole('fake', [], { brava, env: {}, sada: lokalno(13, 0), memorija: () => ({ commitMB: 8090 }), spawnSync: () => { pokrenut++; return { pid: 1, status: 0 }; } });
      posle++;
    })(t1);
    assert.equal(r1, undefined);
    assert.match(t1.razlog, /slobodan commit 8090 MB < 8192 MB/);
    assert.equal(pokrenut, 0, 'odbijena kapija ne pokrece accoreconsole');
    assert.equal(posle, 0, 'posle odbijanja test ne nastavlja proveru');
    // druge greske se ne gutaju: neuspela provera i bilo koja greska ostaju pad
    const t2 = lazniT();
    assert.throws(() => kapijaKaoSkip(() => assert.equal(50, 5, 'zid od 5 m nije 50 mm'))(t2), /zid od 5 m nije 50 mm/);
    const t3 = lazniT();
    assert.throws(() => kapijaKaoSkip(() => { const e = new Error('drugo'); e.code = 'ENOENT'; throw e; })(t3), /drugo/);
    assert.equal(t2.razlog, null); assert.equal(t3.razlog, null);
    // prolaz ostaje prolaz; async test radi isto
    const t4 = lazniT();
    assert.equal(kapijaKaoSkip(() => 7)(t4), 7); assert.equal(t4.razlog, null);
    const t5 = lazniT();
    await kapijaKaoSkip(async () => { const e = new Error('noc'); e.code = 'CADLAB_ACCORE_KAPIJA'; throw e; })(t5);
    assert.equal(t5.razlog, 'noc');
    await assert.rejects(kapijaKaoSkip(async () => { throw new Error('pad'); })(lazniT()), /pad/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('kapija: pri pokretanju vidi process.env spojen sa env-om pozivaoca (CADLAB_ACCORE_NOC=1 vazi i kad test salje svoj env)', () => {
  const os = require('os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadlab-kapija-env-'));
  const brava = path.join(dir, 'accore.lock');
  const staro = process.env.CADLAB_ACCORE_NOC;
  try {
    let viden = null;
    const spawnSync = (cmd, args, o) => { viden = o.env; return { pid: 3, status: 0 }; };
    // bez odobrenja: u 03 h odbija i kad pozivalac salje svoj env
    delete process.env.CADLAB_ACCORE_NOC;
    assert.throws(() => DWG.pokreniAccoreconsole('fake', [], { brava, env: { MSYS2_ARG_CONV_EXCL: '*' }, sada: lokalno(3, 0), memorija: DUBOKO, spawnSync }), (e) => e.code === 'CADLAB_ACCORE_KAPIJA');
    // izricito odobrenje iz process.env vazi i pri pokretanju
    process.env.CADLAB_ACCORE_NOC = '1';
    const r = DWG.pokreniAccoreconsole('fake', [], { brava, env: { MSYS2_ARG_CONV_EXCL: '*' }, sada: lokalno(3, 0), memorija: DUBOKO, spawnSync });
    assert.equal(r.status, 0);
    assert.equal(viden.MSYS2_ARG_CONV_EXCL, '*', 'proces i dalje dobija env pozivaoca');
    assert.equal(viden.CADLAB_ACCORE_NOC, '1');
  } finally {
    if (staro === undefined) delete process.env.CADLAB_ACCORE_NOC; else process.env.CADLAB_ACCORE_NOC = staro;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
