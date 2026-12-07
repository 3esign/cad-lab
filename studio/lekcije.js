'use strict';
// cad-lab — strana lekcija (studio/lekcije.html): kalkulator razmere i samoprovera. Racun je u razmera.js.
// Nista se ne salje i nista se ne cuva: sve radi u pregledacu, i bez mreze kad je strana vec ucitana.
(function () {
  const R = window.cadRazmera;
  const $ = (id) => document.getElementById(id);
  if (!R) return;

  // ---------- kalkulator ----------
  const polja = ['kJedinica', 'kRazmera', 'kPapir', 'kPolozaj', 'kSirina', 'kDubina', 'kKomada'];
  const metri = (id, rezerva) => { const x = parseFloat(String($(id).value).replace(',', '.')); return x > 0 && isFinite(x) ? Math.min(x, 500) : rezerva; };

  function red(naziv, vrednost, napomena) {
    return `<tr><th scope="row">${naziv}</th><td><b class="vrednost">${vrednost}</b>${napomena ? `<div class="sitno">${napomena}</div>` : ''}</td></tr>`;
  }

  function racunaj() {
    const j = $('kJedinica').value, sk = R.JEDINICE[j].skraceno;
    const r = R.izracunaj({
      jedinica: j, razmera: Number($('kRazmera').value), papir: $('kPapir').value, polozen: $('kPolozaj').value === 'polozen',
      sirinaM: metri('kSirina', 8), dubinaM: metri('kDubina', 5), komada: Math.max(1, Math.min(6, parseInt($('kKomada').value, 10) || 1)),
    });
    const A = R.brojAcad, B = R.broj;
    $('kIshod').innerHTML = '<table class="ishod">' + [
      red('Dok crtaš, kucaš', `${A(r.kucaSirina)} × ${A(r.kucaDubina)}`, `Osnova ${B(r.sirinaM)} × ${B(r.dubinaM)} m (${B(r.povrsina)} m²) u jedinici „${sk}“. Crta se 1:1.`),
      red('Na papiru je', `${B(r.papirSirina)} × ${B(r.papirDubina)} mm`, `Toliko pokazuje lenjir na odštampanom listu u 1:${r.razmera}.`),
      red('Faktor', `${A(r.faktor)}`, `Razmera 1:${r.razmera} podeljena sa ${B(R.JEDINICE[j].mm)} mm u jednoj jedinici. Ovaj broj nosi štampu, tekst, kote i okvir.`),
      red('Štampa iz Modela', `<code>${r.stampa}</code>`, 'PLOT → Plot scale: isključi „Fit to paper“, pa u polja ispod liste Scale upiši ova dva broja.'),
      red('Okvir lista u Modelu', `${A(r.okvir.sirina)} × ${A(r.okvir.visina)}`, `Pravougaonik te veličine je ceo ${r.papir} u ovoj razmeri. Crtež složi unutar njega.`),
      red('Viewport na Layout-u', `<code>${r.viewport.lista}</code> · <code>ZOOM</code> ↵ <code>${r.viewport.xp}</code>`, 'List na Layout-u je u milimetrima, pa razmera viewporta zavisi od jedinice crteža.' + (r.viewportUListi ? '' : ` Razmere ${r.viewport.lista} nema u listi AutoCAD-a: kucaj <code>ZOOM</code> ↵ <code>${r.viewport.xp}</code>.`)),
      red('Visina teksta u Modelu', `<code>${A(r.tekst)}</code>`, `Na papiru ${B(R.TEKST_MM)} mm. Tekst pisan na Layout-u je ${B(R.TEKST_MM)}.`),
      red('Kote u Modelu', `<code>DIMSCALE</code> ↵ <code>${A(r.dimscale)}</code>`, 'Isto je Dimension Style → Modify → Fit → „Use overall scale of“.'),
      red('Isprekidane linije', `<code>LTSCALE</code> ↵ <code>${A(r.ltscale)}</code>`, `Za štampu iz Modela: pola faktora. Na Layout-u je <code>LTSCALE</code> ↵ <code>${A(r.ltscaleLayout)}</code>, jer AutoCAD tamo sam množi razmerom viewporta.`),
    ].join('') + '</table>';
    const rs = r.raspored;
    $('kSlika').innerHTML = R.slikaLista(r);
    $('kStaje').className = 'status ' + (rs.staje ? 'dobro' : 'lose');
    $('kStaje').textContent = rs.staje
      ? `Staje: ${rs.polja.length} × osnova ${B(r.papirSirina)} × ${B(r.papirDubina)} mm na ${r.papir} (${r.list.sirina} × ${r.list.visina} mm), sa mestom za kote.`
      : `Ne staje na ${r.papir} u 1:${r.razmera}. Na list staje najviše ${B(r.staje.sirinaM)} × ${B(r.staje.visinaM)} m stvarnog prostora. Probaj veći papir, drugi položaj ili sitniju razmeru.`;
    $('kProvera').textContent = `Provera lenjirom: stranica od ${B(r.dubinaM)} m mora da meri ${B(r.papirDubina)} mm.`;
  }

  if ($('kalkulator')) {
    for (const id of polja) { $(id).addEventListener('input', racunaj); $(id).addEventListener('change', racunaj); }
    racunaj();
  }

  // ---------- samoprovera ----------
  const kviz = $('kviz');
  if (kviz) {
    const stanje = {};
    const NAZIV = { jedinice: 'Jedinice', razmera: 'Razmera', stampa: 'Štampa' };
    kviz.innerHTML = R.PITANJA.map((p, i) => `
      <fieldset class="pitanje-kviz" data-id="${p.id}">
        <legend><span class="broj">${i + 1}</span>${p.pitanje}</legend>
        <div class="odgovori">${p.odgovori.map((o, k) => `<button type="button" class="dugme odgovor" data-k="${k}">${o}</button>`).join('')}</div>
        <p class="zasto" hidden></p>
      </fieldset>`).join('');
    const zbir = () => {
      const odg = Object.keys(stanje).length, tacno = Object.values(stanje).filter(Boolean).length;
      $('kvizZbir').textContent = odg ? `Tačno iz prvog pokušaja: ${tacno} od ${R.PITANJA.length}${odg < R.PITANJA.length ? ` (odgovoreno ${odg})` : ''}.` : '';
      if (odg === R.PITANJA.length) {
        const slabe = [...new Set(R.PITANJA.filter((p) => !stanje[p.id]).map((p) => p.lekcija))];
        $('kvizZbir').textContent += slabe.length ? ' Pročitaj ponovo: ' + slabe.map((l) => NAZIV[l]).join(', ') + '.' : ' Spreman si za štampu.';
      }
    };
    kviz.addEventListener('click', (e) => {
      const d = e.target.closest('.odgovor'); if (!d) return;
      const polje = d.closest('.pitanje-kviz'), p = R.PITANJA.find((x) => x.id === polje.dataset.id), k = Number(d.dataset.k);
      const tacno = k === p.tacan;
      if (!(p.id in stanje)) stanje[p.id] = tacno;   // broji se prvi pokusaj; posle toga se moze probati dalje
      for (const b of polje.querySelectorAll('.odgovor')) { b.classList.remove('tacno', 'netacno'); b.setAttribute('aria-pressed', 'false'); }
      d.classList.add(tacno ? 'tacno' : 'netacno'); d.setAttribute('aria-pressed', 'true');
      const z = polje.querySelector('.zasto');
      z.hidden = false; z.className = 'zasto ' + (tacno ? 'dobro' : 'lose');
      z.textContent = (tacno ? '✓ Tačno. ' : '✗ Nije. ') + p.zasto;
      zbir();
    });
    $('kvizPonovo').addEventListener('click', () => {
      for (const k of Object.keys(stanje)) delete stanje[k];
      for (const b of kviz.querySelectorAll('.odgovor')) { b.classList.remove('tacno', 'netacno'); b.setAttribute('aria-pressed', 'false'); }
      for (const z of kviz.querySelectorAll('.zasto')) z.hidden = true;
      zbir();
    });
  }
})();
