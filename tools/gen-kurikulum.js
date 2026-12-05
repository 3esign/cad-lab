#!/usr/bin/env node
'use strict';
// node tools/gen-kurikulum.js  ->  KURIKULUM.md iz katalog/kurikulum.js (test proverava da je aktuelan)
const fs = require('fs'), path = require('path');
const K = require('../katalog/kurikulum');
const { KOMANDE } = require('../studio/komande');
const studio = Object.keys(KOMANDE);
const izlaz = path.join(__dirname, '..', 'KURIKULUM.md');
fs.writeFileSync(izlaz, K.uMarkdown(studio));
const n = K.nesklad(studio);
console.log(`${izlaz}: ${K.NEDELJE.length} nedelja, nesklad ${n.length}${n.length ? ': ' + n.join('; ') : ''}`);
process.exitCode = n.length ? 1 : 0;
