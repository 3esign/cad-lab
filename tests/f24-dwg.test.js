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
      spawnSync: () => ({ pid: 4100, status: 0, stdout: 'ok', stderr: '' }),
      ugasiPodstablo: (pid) => ugaseni.push(pid),
    });
    assert.deepEqual(ugaseni, [], 'status 0 ne pokrece gasenje podstabla');

    DWG.pokreniAccoreconsole('fake', [], {
      brava,
      spawnSync: () => ({ pid: 4101, status: null, error: Object.assign(new Error('ETIMEDOUT'), { code: 'ETIMEDOUT' }) }),
      ugasiPodstablo: (pid) => ugaseni.push(pid),
    });
    DWG.pokreniAccoreconsole('fake', [], {
      brava,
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
