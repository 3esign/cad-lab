'use strict';
// node tools/gen-katalog.js [indeks] -> katalog/izlaz/<ID>.json + <ID>.svg + katalog.json
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { VEZBE } = require('../katalog/vezbe');
const P = require('../katalog/projekcije');
const { listZadatka } = require('../katalog/svg');
const indeks = process.argv[2] || 'primer';
const dir = path.join(__dirname, '..', 'katalog', 'izlaz');
fs.mkdirSync(dir, { recursive: true });
const pregled = [];
for (const v of VEZBE) {
  const p = P.parametriZa(v, indeks), telo = P.teloZa(v, p), T = P.triProjekcije(telo);
  const j = { schema: 'cad-lab-vezba/v1', id: v.id, nivo: v.nivo, naziv: v.naziv, cilj: v.cilj, komande: v.komande,
    indeks, parametri: p, telo, metoda: T.metoda, raspored: T.raspored, resenje: T.pogledi };
  const json = JSON.stringify(j, null, 1), svg = listZadatka(v, telo, { indeks });
  fs.writeFileSync(path.join(dir, v.id + '.json'), json);
  fs.writeFileSync(path.join(dir, v.id + '.svg'), svg);
  const br = Object.values(T.pogledi).reduce((s, q) => [s[0] + q.vidljive.length, s[1] + q.nevidljive.length], [0, 0]);
  pregled.push({ id: v.id, nivo: v.nivo, naziv: v.naziv, vidljive: br[0], nevidljive: br[1],
    sha256: crypto.createHash('sha256').update(json).digest('hex').slice(0, 16) });
}
fs.writeFileSync(path.join(dir, 'katalog.json'), JSON.stringify({ indeks, vezbe: pregled }, null, 1));
console.table(pregled);
