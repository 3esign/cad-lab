'use strict';
/**
 * cad-lab / katalog / svg.js
 * List zadatka: tri pogleda (metoda E) sa lancima kota + izometrijska skica tela.
 * Bez zavisnosti; izlaz je samostalan SVG (mm koordinate, viewBox).
 */
const { triProjekcije, opseg, OSA_PREPUST, ugloviSvet } = require('./projekcije');
const { OSA_SLOBODNO } = require('./grader');

const f = (n) => +n.toFixed(2);

function linije(segs, ox, oy, klasa) {
  return segs.map((s) => `<line class="${klasa}" x1="${f(ox + s.x1)}" y1="${f(oy - s.y1)}" x2="${f(ox + s.x2)}" y2="${f(oy - s.y2)}"/>`).join('');
}

/** Ose (crta-tacka): na listu produzene za 1 mm preko najmanjeg prepusta, pa prepust ispada 3 mm (sredina dozvoljenog 2-5). */
const OSA_NA_LISTU = 1;
function ose(segs, ox, oy) {
  return linije((segs || []).map((s) => {
    const L = Math.hypot(s.x2 - s.x1, s.y2 - s.y1), ux = (s.x2 - s.x1) / L, uy = (s.y2 - s.y1) / L, d = OSA_NA_LISTU;
    return { x1: s.x1 - ux * d, y1: s.y1 - uy * d, x2: s.x2 + ux * d, y2: s.y2 + uy * d };
  }), ox, oy, 'osa');
}

/** Krug ili luk (a, b u radijanima, CCW u koordinatama crteza; na ekranu je y obrnut, pa sweep-flag 0). */
function krugovi(lukovi, ox, oy, klasa) {
  return (lukovi || []).map((l) => {
    if (!('a' in l)) return `<circle class="${klasa}" fill="none" cx="${f(ox + l.cx)}" cy="${f(oy - l.cy)}" r="${f(l.r)}"/>`;
    const ugao = (((l.b - l.a) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const t = (u) => `${f(ox + l.cx + l.r * Math.cos(u))} ${f(oy - l.cy - l.r * Math.sin(u))}`;
    return `<path class="${klasa}" fill="none" d="M${t(l.a)}A${f(l.r)} ${f(l.r)} 0 ${ugao > Math.PI ? 1 : 0} 0 ${t(l.b)}"/>`;
  }).join('');
}

/** Oznaka zaobljenja i zakosenja u tlocrtu: jednom po vrsti i meri ("4×R8", "2×10×45°"), kod prvog takvog ugla. */
function oznakeUglova(telo, ox, oy) {
  const grupe = [];
  for (const u of ugloviSvet(telo)) {
    const g = grupe.find((q) => q.tip === u.tip && q.r === u.r);
    if (g) g.n++; else grupe.push({ ...u, n: 1 });
  }
  return grupe.map((u) => {
    const m = u.tip === 'zaobli' ? 1 - Math.SQRT1_2 : 0.5;   // tacka na sredini luka ili kose duzi
    const px = ox + u.X0 + u.sx * u.r * m, py = oy - (u.Y0 + u.sy * u.r * m);
    const qx = px - u.sx * 6, qy = py + u.sy * 6;            // pomocna linija koso van tela
    const tekst = (u.n > 1 ? u.n + '×' : '') + (u.tip === 'zaobli' ? 'R' + f(u.r) : f(u.r) + '×45°');
    return `<line class="kl" x1="${f(px)}" y1="${f(py)}" x2="${f(qx)}" y2="${f(qy)}"/><text class="kota" x="${f(qx - u.sx * 5)}" y="${f(qy + (u.sy > 0 ? 3 : -0.8))}">${tekst}</text>`;
  }).join('');
}

/** Oznaka precnika: kosa pomocna linija od kruga do van najveceg kruga istog centra, pa tekst. */
function precnici(lukovi, ox, oy) {
  let out = '';
  const centri = [];
  for (const l of lukovi) {
    if ('a' in l) continue;   // luk zaobljenja nosi oznaku R (oznakeUglova), ne precnik
    let g = centri.find((c) => Math.hypot(c.cx - l.cx, c.cy - l.cy) < 1e-9);
    if (!g) { g = { cx: l.cx, cy: l.cy, r: [] }; centri.push(g); }
    if (!g.r.includes(l.r)) g.r.push(l.r);
  }
  for (const g of centri) {
    const rmax = Math.max(...g.r);
    g.r.sort((a, b) => b - a).forEach((r, i) => {
      const u = Math.PI / 4 + i * Math.PI, c = Math.cos(u), sn = Math.sin(u);
      const x1 = ox + g.cx + r * c, y1 = oy - g.cy - r * sn, x2 = ox + g.cx + (rmax + 6) * c, y2 = oy - g.cy - (rmax + 6) * sn;
      out += `<line class="kl" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/><text class="kota" x="${f(x2 + (c > 0 ? 4 : -4))}" y="${f(y2 + (sn > 0 ? -0.8 : 3))}">Ø${f(2 * r)}</text>`;
    });
  }
  return out;
}

/** Lanac kota: koraci duz ose; horizontalno (ispod) ili vertikalno (levo/desno). */
function lanac(koraci, x0, y0, horiz, odmak) {
  let out = '', t = 0;
  const T = (x, y, tekst, rot) => `<text class="kota" x="${f(x)}" y="${f(y)}"${rot ? ` transform="rotate(-90 ${f(x)} ${f(y)})"` : ''}>${tekst}</text>`;
  const pts = [0]; koraci.forEach((d) => { t += d; pts.push(t); });
  if (horiz) {
    const y = y0 + odmak;
    out += `<line class="kl" x1="${f(x0)}" y1="${f(y)}" x2="${f(x0 + t)}" y2="${f(y)}"/>`;
    pts.forEach((p) => { out += `<line class="pom" x1="${f(x0 + p)}" y1="${f(y0 + 1)}" x2="${f(x0 + p)}" y2="${f(y + 2)}"/><line class="kv" x1="${f(x0 + p - 1)}" y1="${f(y + 1)}" x2="${f(x0 + p + 1)}" y2="${f(y - 1)}"/>`; });
    koraci.forEach((d, i) => { out += T(x0 + pts[i] + d / 2, y - 1.2, f(d)); });
  } else {
    const x = x0 - odmak;
    out += `<line class="kl" x1="${f(x)}" y1="${f(y0)}" x2="${f(x)}" y2="${f(y0 - t)}"/>`;
    pts.forEach((p) => { out += `<line class="pom" x1="${f(x0 - 1)}" y1="${f(y0 - p)}" x2="${f(x - 2)}" y2="${f(y0 - p)}"/><line class="kv" x1="${f(x - 1)}" y1="${f(y0 - p + 1)}" x2="${f(x + 1)}" y2="${f(y0 - p - 1)}"/>`; });
    koraci.forEach((d, i) => { out += T(x - 1.2, y0 - pts[i] - d / 2, f(d), true); });
  }
  return out;
}

/** Izometrijska skica: izlozene stranice celija, slikarski redosled. */
function izometrija(telo, ox, oy, mera) {
  const X = [0], Y = [0], Z = [0];
  telo.dx.forEach((d) => X.push(X[X.length - 1] + d));
  telo.dy.forEach((d) => Y.push(Y[Y.length - 1] + d));
  telo.dz.forEach((d) => Z.push(Z[Z.length - 1] + d));
  const c30 = Math.cos(Math.PI / 6) * mera, s30 = 0.5 * mera;
  // x ide udesno-dole (ka posmatracu), y udesno-gore (u dubinu): vide se lica +x, -y, +z
  const P = (x, y, z) => [ox + (x + y) * c30, oy - z * mera - (y - x) * s30];
  const pun = (i, j, k) => k >= 0 && k < telo.slojevi.length && j >= 0 && j < telo.slojevi[k].length && i >= 0 && i < telo.slojevi[k][j].length && telo.slojevi[k][j][i] === '#';
  // zaobljeni i zakoseni uglovi: tacke konture ugla od strane x (B) do strane y (C)
  const U = ugloviSvet(telo);
  const kontura = (u) => {
    if (u.tip === 'zakosi') return [[u.X0 + u.sx * u.r, u.Y0], [u.X0, u.Y0 + u.sy * u.r]];
    const cx = u.X0 + u.sx * u.r, cy = u.Y0 + u.sy * u.r;
    return Array.from({ length: 13 }, (_, n) => { const t = (n / 12) * Math.PI / 2; return [cx - u.sx * u.r * Math.sin(t), cy - u.sy * u.r * Math.cos(t)]; });
  };
  const uglaCelije = (i, j) => U.filter((u) => u.i === i && u.j === j);
  const lica = [];
  for (let k = 0; k < telo.dz.length; k++) for (let j = 0; j < telo.dy.length; j++) for (let i = 0; i < telo.dx.length; i++) {
    if (!pun(i, j, k)) continue;
    const [x0, x1, y0, y1, z0, z1] = [X[i], X[i + 1], Y[j], Y[j + 1], Z[k], Z[k + 1]];
    const red = i - j + k; // blize posmatracu = veci x, manji y, veci z; dalje se crta prvo
    const uc = uglaCelije(i, j), ug = (ime) => uc.find((u) => u.ugao === ime);
    const r = (ime) => (ug(ime) ? ug(ime).r : 0);
    if (!pun(i, j, k + 1)) {
      // gornja stranica: teme ugla tela zamenjuje kontura ugla
      const gore = [];
      for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
        const u = uc.find((q) => q.X0 === x && q.Y0 === y);
        if (!u) { gore.push([x, y]); continue; }
        const kt = kontura(u), pre = gore.length ? gore[gore.length - 1] : [x0, y1];
        const d = (q) => Math.hypot(q[0] - pre[0], q[1] - pre[1]);
        gore.push(...(d(kt[0]) <= d(kt[kt.length - 1]) ? kt : kt.slice().reverse()));
      }
      lica.push({ r: red + 0.3, c: 'gore', p: gore.map(([x, y]) => P(x, y, z1)) });
    }
    if (!pun(i, j - 1, k)) { const a = x0 + r('PL'), b = x1 - r('PD'); lica.push({ r: red + 0.2, c: 'spreda', p: [P(a, y0, z0), P(b, y0, z0), P(b, y0, z1), P(a, y0, z1)] }); }
    if (!pun(i + 1, j, k)) { const a = y0 + r('PD'), b = y1 - r('ZD'); lica.push({ r: red + 0.1, c: 'desno', p: [P(x1, a, z0), P(x1, b, z0), P(x1, b, z1), P(x1, a, z1)] }); }
    // povrs ugla (vidljive su PL, PD i ZD): traka izmedju konture na z0 i z1
    for (const u of uc) if (u.ugao !== 'ZL') {
      // samo deo povrsi okrenut posmatracu (normala . (1, -1) >= 0); zadnji deo luka bi izasao van obrisa tela
      const cx = u.X0 + u.sx * u.r, cy = u.Y0 + u.sy * u.r;
      const kt = u.tip === 'zakosi' ? kontura(u) : kontura(u).filter(([x, y]) => (x - cx) - (y - cy) >= -1e-9);
      if (kt.length < 2) continue;
      lica.push({ r: red + 0.15, c: u.ugao === 'PL' ? 'spreda' : 'desno', p: [...kt.map(([x, y]) => P(x, y, z1)), ...kt.slice().reverse().map(([x, y]) => P(x, y, z0))] });
    }
  }
  lica.sort((a, b) => a.r - b.r);
  const poli = (klasa, pts) => `<polygon class="iso-${klasa}" points="${pts.map((q) => q.map(f).join(',')).join(' ')}"/>`;
  let out = lica.map((l) => poli(l.c, l.p)).join('');
  const kr = (c, z) => Array.from({ length: 48 }, (_, i) => P(c.x + c.r * Math.cos(i * Math.PI / 24), c.y + c.r * Math.sin(i * Math.PI / 24), z));
  const Zc = Z[Z.length - 1];
  const rupe = (gore) => (telo.valjci || []).filter((c) => c.tip === 'rupa' && (c.z1 > Zc + 1e-9) === gore).map((c) => poli('rupa', kr(c, c.z1))).join('');
  out += rupe(false);
  for (const c of telo.valjci || []) if (c.tip === 'valjak') out += poli('desno', omotac([...kr(c, c.z0), ...kr(c, c.z1)])) + poli('gore', kr(c, c.z1));
  return out + rupe(true);
}

/** Konveksni omotac tacaka (monotoni lanac). */
function omotac(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const x = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const d = [], g = [];
  for (const q of p) { while (d.length > 1 && x(d[d.length - 2], d[d.length - 1], q) <= 0) d.pop(); d.push(q); }
  for (const q of p.reverse()) { while (g.length > 1 && x(g[g.length - 2], g[g.length - 1], q) <= 0) g.pop(); g.push(q); }
  return d.slice(0, -1).concat(g.slice(0, -1));
}

function listZadatka(vezba, telo, opts = {}) {
  const raz = opts.razmak || 20;
  const T = triProjekcije(telo, raz);
  const { nacrt, tlocrt, bokocrt } = T.pogledi;
  const marg = 22;
  const W = nacrt.sirina + raz + bokocrt.sirina + 2 * marg + 70;
  const H = nacrt.visina + raz + tlocrt.visina + 2 * marg + 14;
  // sidro nacrta (donji levi ugao) u SVG koordinatama
  const ax = marg, ay = marg + 14 + nacrt.visina;
  const tl = { x: ax + T.raspored.tlocrt.x, y: ay - T.raspored.tlocrt.y }; // donji levi ugao tlocrta
  const bk = { x: ax + T.raspored.bokocrt.x, y: ay };
  const crtaj = (v, o) => linije(v.vidljive, o.x, o.y, 'vid') + linije(v.nevidljive, o.x, o.y, 'nev')
    + (v.lukovi ? krugovi(v.lukovi.vidljive, o.x, o.y, 'vid') + krugovi(v.lukovi.nevidljive, o.x, o.y, 'nev') : '') + ose(v.ose, o.x, o.y);
  const imaOse = [nacrt, tlocrt, bokocrt].some((v) => v.ose && v.ose.length);
  // kote: celije, a za telo sa valjcima jos visina valjka iznad celija, polozaj centara i precnici
  const E = opseg(telo), V = telo.valjci || [], Zc = telo.dz.reduce((a, b) => a + b, 0);
  const kx = telo.dx.length ? telo.dx : [E.x], ky = telo.dy.length ? telo.dy : [E.y];
  const kz = telo.dz.length ? telo.dz.slice() : [E.z];
  if (telo.dz.length && E.z > Zc) kz.push(E.z - Zc);
  const centri = (osa, ukupno) => { const t = [...new Set(V.map((c) => c[osa]))].filter((x) => x > 0 && x < ukupno).sort((a, b) => a - b); return [...t, ukupno].map((x, i, a) => x - (i ? a[i - 1] : 0)); };
  const poCentru = V.length && telo.dx.length ? lanac(centri('x', E.x), tl.x, tl.y, true, 14) + lanac(centri('y', E.y), tl.x, tl.y, false, 7) : '';
  const fi = V.length ? precnici(tlocrt.lukovi.vidljive.concat(tlocrt.lukovi.nevidljive), tl.x, tl.y) : '';
  const naslov = `${vezba.id} · ${vezba.naziv}${opts.indeks ? ' · indeks ' + String(opts.indeks).replace(/[<&>"]/g, '') : ''}`;
  const isoMera = Math.min(1, 55 / (E.x + E.y));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(W)} ${f(H)}" width="${f(W * 4)}" height="${f(H * 4)}" font-family="sans-serif">
<style>.vid{stroke:#111;stroke-width:.5;stroke-linecap:round}.nev{stroke:#111;stroke-width:.3;stroke-dasharray:2.4 1.2}.kl,.pom,.kv{stroke:#2a6fb0;stroke-width:.18}${imaOse ? '.osa{stroke:#111;stroke-width:.2;stroke-dasharray:6 1 .5 1}' : ''}.kota{font-size:2.8px;fill:#2a6fb0;text-anchor:middle}.nas{font-size:4px;fill:#111}.mal{font-size:2.6px;fill:#555}.iso-gore{fill:#e8eef6;stroke:#444;stroke-width:.25}.iso-spreda{fill:#c9d6e6;stroke:#444;stroke-width:.25}.iso-desno{fill:#a9bcd3;stroke:#444;stroke-width:.25}${V.some((c) => c.tip === 'rupa') ? '.iso-rupa{fill:#4a5566;stroke:#444;stroke-width:.25}' : ''}</style>
<rect x="0" y="0" width="${f(W)}" height="${f(H)}" fill="#fff"/>
<text class="nas" x="${marg}" y="9">${naslov}</text>
<text class="mal" x="${marg}" y="13">Metoda E (ISO 5456-2): osnova ispod prednjeg izgleda, bočni izgled (pogled s leva) desno. Mere u mm.${imaOse ? ` Ose: crta-tačka, sloj OSE, prelaze konturu ${OSA_PREPUST}–${OSA_PREPUST + OSA_SLOBODNO} mm.` : ''}</text>
${crtaj(nacrt, { x: ax, y: ay })}${crtaj(tlocrt, tl)}${crtaj(bokocrt, bk)}
${oznakeUglova(telo, tl.x, tl.y)}${lanac(kx, tl.x, tl.y, true, 7)}${lanac(kz, ax, ay, false, 7)}${lanac(ky.slice().reverse(), bk.x, bk.y, true, 7)}${poCentru}${fi}
<g>${izometrija(telo, bk.x + bokocrt.sirina + 12, ay + raz + tlocrt.visina * 0.6, isoMera)}</g>
</svg>`;
}

module.exports = { listZadatka, izometrija, lanac };
