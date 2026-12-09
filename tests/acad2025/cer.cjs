'use strict';
// Pad AutoCAD-a pri gasenju (accoreconsole posle QUIT, 0xE0000001 u KERNELBASE.dll) ne menja izlazni status:
// spawnSync i dalje vrati 0. Trag pada je Autodeskov CER: senddmp.exe <pid-roditelja> <adresa>, ciji je roditelj
// pali accoreconsole. Na ovoj masini cer_dialog.exe ne postoji, pa senddmp ostaje otvoren sa prozorom
// "Autodesk CER - System Error" dok ga niko ne zatvori.
// pospremiPad(pid) posle svakog pokretanja: nadje senddmp tog pid-a (roditelj ili prvi argument), zabelezi pad
// i ugasi prozor. Izvestaj u C:\ProgramData\Autodesk\CER\pending_tasks se ne dira.
// Rucno: node tests/acad2025/cer.cjs <pid> [<pid> ...]   — pospremi padove datih pid-ova
const cp = require('child_process');

const spavaj = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function senddmpProcesi() {
  const ps = "Get-CimInstance Win32_Process -Filter \"Name='senddmp.exe'\" | Select ProcessId,ParentProcessId,CommandLine,CreationDate | ConvertTo-Json -Compress";
  const out = cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', windowsHide: true, timeout: 30000 }).trim();
  if (!out) return [];
  const v = JSON.parse(out);
  return (Array.isArray(v) ? v : [v]).map((p) => ({ pid: p.ProcessId, roditelj: p.ParentProcessId, cmd: p.CommandLine || '' }));
}

const argPid = (cmd) => { const m = /senddmp\.exe"?\s+(\d+)/i.exec(cmd); return m ? Number(m[1]) : null; };

/**
 * @param {number|number[]} pidovi  pid(ovi) zavrsenog accoreconsole pokretanja
 * @param {{cekaj?: number}} opcije  koliko ms cekati da se senddmp pojavi (podrazumevano 4000)
 * @returns {{pao: boolean, senddmp: number[], ugaseno: number[], greska?: string}}
 */
function pospremiPad(pidovi, opcije) {
  const trazeni = new Set([].concat(pidovi).filter((p) => p != null).map(Number));
  const rok = Date.now() + ((opcije && opcije.cekaj) != null ? opcije.cekaj : 4000);
  let nadjeni = [];
  try {
    for (;;) {
      nadjeni = senddmpProcesi().filter((p) => trazeni.has(p.roditelj) || trazeni.has(argPid(p.cmd)));
      if (nadjeni.length || Date.now() >= rok) break;
      spavaj(500);
    }
  } catch (e) { return { pao: false, senddmp: [], ugaseno: [], greska: 'pretraga procesa: ' + e.message }; }
  const ugaseno = [];
  let greska;
  for (const p of nadjeni) {
    try { cp.execFileSync('taskkill.exe', ['/PID', String(p.pid), '/F'], { stdio: 'ignore', windowsHide: true }); ugaseno.push(p.pid); }
    catch (e) { greska = (greska ? greska + '; ' : '') + 'taskkill ' + p.pid + ': ' + e.message; }
  }
  const r = { pao: nadjeni.length > 0, senddmp: nadjeni.map((p) => p.pid), ugaseno };
  if (greska) r.greska = greska;
  return r;
}

module.exports = { pospremiPad, senddmpProcesi };

if (require.main === module) {
  const pidovi = process.argv.slice(2).map(Number).filter(Boolean);
  if (!pidovi.length) { console.error('upotreba: node tests/acad2025/cer.cjs <pid> [<pid> ...]'); process.exit(2); }
  const r = pospremiPad(pidovi, { cekaj: 0 });
  console.log(JSON.stringify(r));
  process.exit(r.greska ? 1 : 0);
}
