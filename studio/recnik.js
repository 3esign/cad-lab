/* cad-lab — Rečnik AutoCAD pojmova (studio/recnik.html): podaci, pretraga i samoprovera.
   Isti fajl radi u pregledacu (window.cadRecnik + crtanje strane) i u Node testovima (require). Bez zavisnosti.

   Engleski naziv je onaj koji student vidi u AutoCAD-u 2025 (en-US). Svaki pojam nosi dokaz, a dokaze proverava
   tests/acad2025/meri-recnik.cjs nad pravim AutoCAD-om 2025 i upisuje ih u tests/acad2025/recnik_2025.json:
     ['cuix', tekst]        tekst postoji u acad.cuix (natpisi traka, panela, menija, statusne trake)
     ['komanda', IME]       komanda postoji (getcname "_IME" u accoreconsole)
     ['makro', IME]         komanda prozora (nema je u konzolnom jezgru): makro ^C^C_IME u acad.cuix
     ['prom', IME, vred?]   sistemska promenljiva postoji (getvar), a u acadiso.dwt ima vrednost vred
     ['alias', SKR, KOM]    skracenica iz acad.pgp vodi na komandu
     ['upit', tekst]        tekst se pojavljuje u komandnoj liniji AutoCAD-a 2025 (izlaz accoreconsole)
     ['meri', kljuc]        izmereno u crtezu (koordinate, ponavljanje komande, tip objekta)
     ['precica', TASTERI, KOM] precica iz AcceleratorRoot.cui u acad.cuix pokrece komandu KOM
   Pojam bez dokaza iz programa ima znanje: true (naziv iz poznavanja programa) i na strani nosi oznaku. */
(function (g, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else g.cadRecnik = f(); })(this, function () {
  'use strict';

  var GRUPE = [
    { id: 'ekran', naziv: 'Ekran AutoCAD-a' },
    { id: 'komandna', naziv: 'Komandna linija' },
    { id: 'precizno', naziv: 'Koordinate i precizno crtanje' },
    { id: 'izbor', naziv: 'Izbor i izmena' },
    { id: 'slojevi', naziv: 'Slojevi i svojstva' },
    { id: 'kote', naziv: 'Kote i tekst' },
    { id: 'stampa', naziv: 'Jedinice i štampa' }
  ];

  // en: naziv u AutoCAD-u · sr: kratak prevod · opis: sta je i kako se koristi · kuca: sta se kuca ili pritiska
  // studio: gde je to u Studiju (ako ima) · lekcija: veza na lekcije.html
  var POJMOVI = [
    // ---- ekran
    { id: 'ribbon', grupa: 'ekran', en: 'Ribbon', sr: 'traka sa alatima',
      opis: 'Široka traka na vrhu ekrana. Podeljena je na kartice (Home, Insert, Annotate…), a kartice na panele.',
      kuca: '<code>RIBBON</code> vraća traku ako nestane', dokaz: [['makro', 'RIBBON']] },
    { id: 'tab', grupa: 'ekran', en: 'Tab: Home, Annotate, Output', sr: 'kartica trake',
      opis: 'Natpisi iznad trake. <b>Home</b> ima skoro sve za crtanje i izmenu, <b>Annotate</b> kote i tekst, <b>Output</b> štampu.',
      dokaz: [['cuix', 'Text="Home"'], ['cuix', 'Text="Annotate"'], ['cuix', 'Text="Output"']] },
    { id: 'panel', grupa: 'ekran', en: 'Panel: Draw, Modify, Layers', sr: 'panel, grupa alata',
      opis: 'Deo kartice sa srodnim alatima: <b>Draw</b> (crtanje), <b>Modify</b> (izmena), <b>Layers</b> (slojevi), <b>Annotation</b> (kote i tekst). Strelica u dnu panela otvara još alata. Traka alata u Studiju ima iste panele, sa imenom ispod dugmadi.',
      dokaz: [['cuix', 'Text="Draw"'], ['cuix', 'Text="Modify"'], ['cuix', 'Text="Layers"'], ['cuix', 'Text="Annotation"']] },
    { id: 'commandline', grupa: 'ekran', en: 'Command Line', sr: 'komandna linija',
      opis: 'Red na dnu ekrana. Ovde kucaš komande i čitaš šta AutoCAD traži. Kad ne znaš šta dalje, pogledaj ovde.',
      kuca: '<kbd>Ctrl</kbd>+<kbd>9</kbd> je uključuje i isključuje', studio: 'komandna linija ispod platna; u SR+EN i EN piše kao u AutoCAD-u',
      dokaz: [['cuix', 'Command Line'], ['makro', 'COMMANDLINE'], ['precica', 'CTRL+9', 'COMMANDLINE']] },
    { id: 'statusbar', grupa: 'ekran', en: 'Status Bar', sr: 'statusna traka',
      opis: 'Traka u dnu desno sa prekidačima: Ortho, Polar Tracking, Object Snap, Dynamic Input, debljina linija i razmera.',
      dokaz: [['cuix', 'Status Bar'], ['prom', 'STATUSBAR']] },
    { id: 'qat', grupa: 'ekran', en: 'Quick Access Toolbar', sr: 'traka za brz pristup',
      opis: 'Mala traka na samom vrhu prozora: New, Open, Save, Undo, Redo i Plot.',
      dokaz: [['cuix', 'Quick Access Toolbar']] },
    { id: 'properties', grupa: 'ekran', en: 'Properties', sr: 'svojstva',
      opis: 'Paleta sa svojstvima izabranog objekta: sloj, boja, tip linije, dužina, poluprečnik. Broj u njoj možeš i da prepraviš.',
      kuca: '<kbd>Ctrl</kbd>+<kbd>1</kbd> ili <code>PR</code>', dokaz: [['makro', 'PROPERTIES'], ['alias', 'PR', 'PROPERTIES'], ['precica', 'CTRL+1', 'PROPERTIES']] },
    { id: 'model', grupa: 'ekran', en: 'Model', sr: 'model, prostor za crtanje',
      opis: 'Kartica dole levo. U Modelu se crta 1:1, u stvarnim merama: zid od 5 m je 500 jedinica u cm.',
      lekcija: 'slika', dokaz: [['meri', 'ctab-model']] },
    { id: 'layout', grupa: 'ekran', en: 'Layout', sr: 'list za štampu',
      opis: 'Kartice Layout1 i Layout2 pored Modela. Layout je list papira sa okvirom; model se na njemu vidi kroz viewport.',
      lekcija: 'layout', dokaz: [['meri', 'layout1']] },

    // ---- komandna linija
    { id: 'command', grupa: 'komandna', en: 'Command:', sr: 'komanda:',
      opis: 'AutoCAD čeka komandu. Ukucaj ime ili skraćenicu i pritisni Enter.', studio: 'isto piše u komandnoj liniji u SR+EN i EN',
      dokaz: [['upit', 'Command:']] },
    { id: 'specify', grupa: 'komandna', en: 'Specify …', sr: 'zadaj, navedi',
      opis: 'Početak većine upita: <code>Specify first point</code> (prva tačka), <code>Specify radius of circle</code> (poluprečnik). Odgovor je klik ili broj.',
      studio: 'svi upiti u SR+EN', dokaz: [['upit', 'Specify first point:'], ['upit', 'Specify radius of circle']] },
    { id: 'selectobjects', grupa: 'komandna', en: 'Select objects:', sr: 'izaberi objekte',
      opis: 'Biraš klikom ili okvirom, koliko god puta treba. Izbor završavaš sa Enter, pa komanda ide dalje.',
      studio: 'MOVE, COPY, MIRROR, ERASE', dokaz: [['upit', 'Select objects:']] },
    { id: 'options', grupa: 'komandna', en: '[Options]', sr: 'opcije u uglastim zagradama',
      opis: 'Na primer <code>[Close/Undo]</code>. Ukucaš veliko slovo opcije (<code>C</code> ili <code>U</code>) i Enter, ili klikneš opciju u komandnoj liniji.',
      studio: 'opcije su i dugmad ispod upita', dokaz: [['upit', 'Specify next point or [Close/Undo]:']] },
    { id: 'default', grupa: 'komandna', en: '<default>', sr: 'podrazumevana vrednost',
      opis: 'Vrednost u <code>&lt; &gt;</code> prihvataš samim Enter-om. U <code>Specify radius of circle or [Diameter] &lt;10.0000&gt;:</code> Enter daje poluprečnik 10.',
      dokaz: [['upit', 'Specify radius of circle or [Diameter] <10.0000>:']] },
    { id: 'enter', grupa: 'komandna', en: 'Enter', sr: 'potvrdi, završi',
      opis: 'Završava unos broja, izbor objekata i komandu. Enter na praznoj komandnoj liniji ponavlja poslednju komandu. Razmaknica radi isto, osim dok kucaš tekst.',
      kuca: '<kbd>Enter</kbd> ili razmaknica', studio: 'dugme ↵', dokaz: [['meri', 'enter-ponavlja']] },
    { id: 'esc', grupa: 'komandna', en: 'Esc', sr: 'prekini',
      opis: 'Prekida komandu u toku i skida izbor. Ništa se ne briše: ono što je komanda već nacrtala ostaje.',
      kuca: '<kbd>Esc</kbd>', studio: 'dugme Esc', znanje: true, dokaz: [] },
    { id: 'alias', grupa: 'komandna', en: 'Command alias', sr: 'skraćenica komande',
      opis: '<code>L</code> je LINE, <code>C</code> CIRCLE, <code>TR</code> TRIM, <code>O</code> OFFSET. Spisak je u fajlu acad.pgp.',
      studio: 'iste skraćenice rade u Studiju',
      dokaz: [['alias', 'L', 'LINE'], ['alias', 'C', 'CIRCLE'], ['alias', 'TR', 'TRIM'], ['alias', 'O', 'OFFSET']] },
    { id: 'dyn', grupa: 'komandna', en: 'Dynamic Input', sr: 'dinamički unos',
      opis: 'Polja za brojeve pored kursora, pa ne moraš da gledaš dole. Posle prve tačke broj se čita od poslednje tačke, kao da si kucao <code>@</code>.',
      kuca: '<kbd>F12</kbd>', studio: 'dugme DYN', dokaz: [['cuix', 'Dynamic Input'], ['prom', 'DYNMODE'], ['prom', 'DYNPICOORDS', '0']] },
    { id: 'undo', grupa: 'komandna', en: 'Undo', sr: 'poništi',
      opis: 'Vraća crtež pre poslednje komande. U komandi LINE opcija Undo briše samo poslednji segment.',
      kuca: '<code>U</code> ili <kbd>Ctrl</kbd>+<kbd>Z</kbd>', studio: 'dugme ↶ (u SR+EN ispod piše U)', dokaz: [['komanda', 'U'], ['komanda', 'UNDO']] },

    // ---- koordinate i precizno crtanje
    { id: 'apsolutne', grupa: 'precizno', en: 'Absolute coordinates', sr: 'apsolutne koordinate',
      opis: '<code>x,y</code> mereno od nule crteža: <code>0,0</code>, <code>500,300</code>. Sa uključenim Dynamic Input piše se <code>#500,300</code>, jer bez # posle prve tačke broj znači pomak.',
      dokaz: [['meri', 'apsolutne']] },
    { id: 'relativne', grupa: 'precizno', en: 'Relative coordinates', sr: 'relativne koordinate',
      opis: '<code>@x,y</code> od poslednje tačke: <code>@500,0</code> je 500 udesno, <code>@0,-300</code> je 300 naniže.',
      studio: 'isto se kuca u Studiju', dokaz: [['meri', 'relativne']] },
    { id: 'polarne', grupa: 'precizno', en: 'Polar coordinates', sr: 'polarne koordinate',
      opis: '<code>@dužina&lt;ugao</code> od poslednje tačke: <code>@300&lt;90</code> je 300 naviše. Ugao 0 je udesno i raste suprotno kazaljci na satu.',
      studio: 'isto se kuca u Studiju', dokaz: [['meri', 'polarne']] },
    { id: 'ortho', grupa: 'precizno', en: 'Ortho Mode', sr: 'samo vodoravno i uspravno',
      opis: 'Linije idu samo vodoravno ili uspravno. Tada je dovoljno pokazati smer mišem i ukucati dužinu.',
      kuca: '<kbd>F8</kbd>', studio: 'dugme ORTHO', dokaz: [['cuix', '>Ortho'], ['prom', 'ORTHOMODE']] },
    { id: 'polar', grupa: 'precizno', en: 'Polar Tracking', sr: 'polarno praćenje',
      opis: 'Isprekidana vodilica kad se kursor približi zadatom uglu (90°, 45°, 30°). Ugao se bira desnim klikom na dugme.',
      kuca: '<kbd>F10</kbd>', znanje: true, dokaz: [['prom', 'POLARANG']] },
    { id: 'osnap', grupa: 'precizno', en: 'Object Snap (OSNAP)', sr: 'hvatanje tačaka objekta',
      opis: 'Kursor se lepi za karakteristične tačke: kraj, sredinu, centar, presek. Koje tačke se hvataju bira se u <code>OSNAP</code>.',
      kuca: '<kbd>F3</kbd>', studio: 'dugme OSNAP', dokaz: [['cuix', 'Object Snap'], ['komanda', 'OSNAP'], ['prom', 'OSMODE']] },
    { id: 'endpoint', grupa: 'precizno', en: 'Endpoint', sr: 'krajnja tačka',
      opis: 'Oznaka je kvadratić. Hvata kraj linije ili luka. Jednom, usred komande: <code>END</code>.',
      studio: 'kvadratić na kraju linije', dokaz: [['cuix', 'Endpoint']] },
    { id: 'midpoint', grupa: 'precizno', en: 'Midpoint', sr: 'sredina',
      opis: 'Oznaka je trougao. Hvata sredinu linije ili luka. Jednom: <code>MID</code>.',
      studio: 'trougao na sredini', dokaz: [['cuix', 'Midpoint']] },
    { id: 'intersection', grupa: 'precizno', en: 'Intersection', sr: 'presek',
      opis: 'Oznaka je ×. Hvata tačku gde se dva objekta seku. Jednom: <code>INT</code>.',
      studio: '× na preseku', dokaz: [['cuix', 'Intersection']] },
    { id: 'perpendicular', grupa: 'precizno', en: 'Perpendicular', sr: 'upravno',
      opis: 'Hvata tačku na objektu tako da nova linija bude pod pravim uglom na njega. Jednom: <code>PER</code>.',
      dokaz: [['cuix', 'Perpendicular']] },
    { id: 'snapgrid', grupa: 'precizno', en: 'Snap Mode i Grid', sr: 'korak kursora i mreža',
      opis: 'Grid je mreža tačaka na ekranu, a Snap Mode tera kursor da skače u koracima. Snap Mode nije Object Snap: ako kursor skače i neće na kraj linije, isključi F9.',
      kuca: '<kbd>F9</kbd> Snap, <kbd>F7</kbd> Grid', dokaz: [['cuix', 'Snap Mode'], ['cuix', '>Grid'], ['prom', 'SNAPMODE'], ['prom', 'GRIDMODE']] },

    // ---- izbor i izmena
    { id: 'window', grupa: 'izbor', en: 'Window', sr: 'prozor, okvir sleva nadesno',
      opis: 'Okvir povučen sleva nadesno, plav, puna ivica. Bira samo objekte koji su <b>celi</b> unutra.',
      studio: 'okvir sleva nadesno', dokaz: [['upit', 'Window/Last/Crossing']] },
    { id: 'crossing', grupa: 'izbor', en: 'Crossing', sr: 'presecanje, okvir zdesna nalevo',
      opis: 'Okvir povučen zdesna nalevo, zelen, isprekidana ivica. Bira i objekte koje okvir samo <b>dodiruje</b>.',
      studio: 'okvir zdesna nalevo', dokaz: [['upit', 'Window/Last/Crossing']] },
    { id: 'grips', grupa: 'izbor', en: 'Grips', sr: 'ručke',
      opis: 'Plavi kvadratići na izabranom objektu. Klik na ručku i pomeranje menja objekat bez komande: kraj linije, centar kruga.',
      dokaz: [['cuix', 'Grips']] },
    { id: 'polyline', grupa: 'izbor', en: 'Polyline', sr: 'polilinija',
      opis: 'Više segmenata koji čine jedan objekat. <code>RECTANG</code> crta poliliniju: ceo pravougaonik se bira jednim klikom.',
      kuca: '<code>PL</code>', dokaz: [['komanda', 'PLINE'], ['alias', 'PL', 'PLINE'], ['meri', 'rectang-polilinija']] },
    { id: 'explode', grupa: 'izbor', en: 'Explode', sr: 'razloži',
      opis: 'Razbija poliliniju ili blok na obične linije i lukove, pa svaki deo može posebno da se menja.',
      kuca: '<code>X</code>', dokaz: [['komanda', 'EXPLODE'], ['alias', 'X', 'EXPLODE']] },
    { id: 'extend', grupa: 'izbor', en: 'Extend', sr: 'produži',
      opis: 'Produžava liniju do granice. Suprotno od Trim, koji odseca.',
      kuca: '<code>EX</code>', dokaz: [['komanda', 'EXTEND'], ['alias', 'EX', 'EXTEND']] },
    { id: 'block', grupa: 'izbor', en: 'Block', sr: 'blok',
      opis: 'Imenovana grupa objekata (vrata, prozor, zaglavlje) koja se ubacuje više puta. <code>BLOCK</code> ga pravi, <code>INSERT</code> ubacuje.',
      kuca: '<code>B</code>, <code>I</code>', dokaz: [['komanda', 'BLOCK'], ['komanda', 'INSERT'], ['alias', 'B', 'BLOCK'], ['alias', 'I', 'INSERT']] },
    { id: 'hatch', grupa: 'izbor', en: 'Hatch', sr: 'šrafura',
      opis: 'Popunjava zatvorenu površinu šarom, na primer presečen zid. Klikneš unutar zatvorene konture.',
      kuca: '<code>H</code>', dokaz: [['komanda', 'HATCH'], ['alias', 'H', 'HATCH']] },

    // ---- slojevi i svojstva
    { id: 'layer', grupa: 'slojevi', en: 'Layer', sr: 'sloj',
      opis: 'Svaki objekat leži na jednom sloju, a sloj nosi boju, tip i debljinu linije. Slojevi se prave u Layer Properties Manager-u.',
      kuca: '<code>LA</code>', studio: 'slojevi Visible, Hidden i Center', dokaz: [['komanda', 'LAYER'], ['alias', 'LA', 'LAYER'], ['cuix', 'Layer Properties']] },
    { id: 'currentlayer', grupa: 'slojevi', en: 'Current layer', sr: 'tekući sloj',
      opis: 'Sloj na kome nastaje sve što sada crtaš. U novom crtežu to je sloj <code>0</code>. Pre crtanja proveri koji je tekući.',
      studio: 'istaknuto dugme sloja', dokaz: [['prom', 'CLAYER', '0']] },
    { id: 'linetype', grupa: 'slojevi', en: 'Linetype', sr: 'tip linije: puna, isprekidana, crta-tačka',
      opis: '<code>Continuous</code> je puna linija, <code>HIDDEN</code> isprekidana (nevidljive ivice), <code>CENTER</code> crta-tačka (ose). Učitava se u Layer Properties: Linetype → Load.',
      studio: 'sloj Hidden je isprekidan, Center crta-tačka', dokaz: [['cuix', 'Linetype'], ['meri', 'lin-hidden-center']] },
    { id: 'lineweight', grupa: 'slojevi', en: 'Lineweight', sr: 'debljina linije',
      opis: 'Debljina na štampi, na primer 0.50 mm za vidljive ivice. Na ekranu se vidi tek kad je uključeno prikazivanje debljina.',
      kuca: '<code>LWDISPLAY</code> <code>1</code>', dokaz: [['cuix', 'Lineweight'], ['prom', 'LWDISPLAY']] },
    { id: 'bylayer', grupa: 'slojevi', en: 'ByLayer', sr: 'po sloju',
      opis: 'Objekat uzima boju, tip i debljinu linije sa svog sloja. Ostavi ByLayer, a kad treba druga linija, prebaci objekat na drugi sloj.',
      dokaz: [['cuix', 'ByLayer'], ['prom', 'CECOLOR', 'BYLAYER'], ['prom', 'CELTYPE', 'ByLayer']] },
    { id: 'ltscale', grupa: 'slojevi', en: 'LTSCALE', sr: 'razmera isprekidanih linija',
      opis: 'Koliko su duge crtice isprekidanih linija. Za crtež u cm i 1:100 je <code>5</code> iz Modela, a <code>0.5</code> na Layout-u.',
      lekcija: 'zabune', dokaz: [['prom', 'LTSCALE']] },

    // ---- kote i tekst
    { id: 'dimension', grupa: 'kote', en: 'Dimension', sr: 'kota',
      opis: 'Mera upisana na crtež. Vodoravna ili uspravna kota je <code>DIMLINEAR</code>; ostale su na kartici Annotate.',
      kuca: '<code>DLI</code>', studio: 'dugme Kota (u EN: Linear)', dokaz: [['komanda', 'DIMLINEAR'], ['alias', 'DLI', 'DIMLINEAR']] },
    { id: 'extensionline', grupa: 'kote', en: 'Extension line', sr: 'pomoćna linija kote',
      opis: 'Tanka linija od tačke koja se kotira do kotne linije. Prva dva klika u DIMLINEAR su njeni počeci.',
      studio: 'prva dva klika kote', dokaz: [['upit', 'Specify first extension line origin']] },
    { id: 'dimensionline', grupa: 'kote', en: 'Dimension line', sr: 'kotna linija',
      opis: 'Linija sa strelicama na kojoj stoji broj. Treći klik u DIMLINEAR određuje gde je.',
      studio: 'treći klik kote', dokaz: [['upit', 'Specify dimension line location']] },
    { id: 'dimstyle', grupa: 'kote', en: 'Dimension Style', sr: 'stil kote',
      opis: 'Izgled svih kota: strelice, visina teksta, razmak. U šablonu acadiso.dwt stil je <code>ISO-25</code>. Ukupna veličina je <code>DIMSCALE</code>.',
      kuca: '<code>D</code>', lekcija: 'zabune', dokaz: [['cuix', 'Dimension Style'], ['alias', 'D', 'DIMSTYLE'], ['prom', 'DIMSTYLE', 'ISO-25']] },
    { id: 'textheight', grupa: 'kote', en: 'Text height', sr: 'visina teksta',
      opis: 'Visina slova u jedinicama crteža. U acadiso.dwt je <code>2.5</code>, što je u Modelu premalo: za cm i 1:100 je 25.',
      lekcija: 'razmera', dokaz: [['prom', 'TEXTSIZE', '2.5']] },

    // ---- jedinice i stampa
    { id: 'units', grupa: 'stampa', en: 'Units', sr: 'jedinice crteža',
      opis: 'Dijalog za Precision (broj decimala) i Insertion scale (jedinica za blokove). Ne menja nacrtane mere.',
      kuca: '<code>UN</code>', lekcija: 'jedinice', dokaz: [['makro', 'UNITS'], ['alias', 'UN', 'UNITS'], ['prom', 'INSUNITS', '4']] },
    { id: 'plot', grupa: 'stampa', en: 'Plot', sr: 'štampa',
      opis: 'Dijalog za štampu i PDF: štampač, papir, šta se štampa i u kojoj razmeri.',
      kuca: '<kbd>Ctrl</kbd>+<kbd>P</kbd>', lekcija: 'stampa', dokaz: [['komanda', 'PLOT'], ['precica', 'CTRL+P', 'PLOT'], ['upit', 'Detailed plot configuration?']] },
    { id: 'pagesetup', grupa: 'stampa', en: 'Page Setup', sr: 'podešavanje strane',
      opis: 'Zapamćena podešavanja štampe za jedan Layout: štampač, papir, razmera. Ne moraš ih birati pri svakoj štampi.',
      dokaz: [['komanda', 'PAGESETUP'], ['cuix', 'Page Setup']] },
    { id: 'plotarea', grupa: 'stampa', en: 'Plot area', sr: 'deo crteža za štampu',
      opis: '<b>Display</b> je ono što je sada na ekranu, <b>Extents</b> sve nacrtano, <b>Window</b> okvir koji klikneš. Za tačan list biraj Window.',
      lekcija: 'stampa', dokaz: [['upit', 'Enter plot area [Display/Extents/Limits/View/Window]']] },
    { id: 'plotscale', grupa: 'stampa', en: 'Plot scale · Fit to paper', sr: 'razmera štampe · uklopi u papir',
      opis: 'Isključi Fit to paper i upiši odnos „mm papira = jedinice crteža“: za cm i 1:100 je <code>1</code> mm = <code>10</code> units.',
      lekcija: 'lista', dokaz: [['upit', 'Enter plot scale (Plotted Millimeters=Drawing Units) or [Fit]']] },
    { id: 'plotstyle', grupa: 'stampa', en: 'Plot style table', sr: 'tabela stilova štampe',
      opis: '<code>monochrome.ctb</code> štampa sve linije crno, bez obzira na boju sloja.',
      dokaz: [['upit', 'Enter plot style table name'], ['upit', '"monochrome.ctb"']] },
    { id: 'viewport', grupa: 'stampa', en: 'Viewport', sr: 'prozor u model na listu',
      opis: 'Okvir na Layout-u kroz koji se vidi model. Duplim klikom unutra ulaziš u model, a razmeru daje <code>ZOOM</code> <code>1/10xp</code> (cm, 1:100).',
      kuca: '<code>MV</code>', lekcija: 'layout', dokaz: [['komanda', 'MVIEW'], ['alias', 'MV', 'MVIEW'], ['upit', 'nXP']] },
    { id: 'paperspace', grupa: 'stampa', en: 'Paper space · Model space', sr: 'prostor lista · prostor modela',
      opis: 'Na Layout-u si ili na papiru (crtaš okvir i zaglavlje) ili unutar viewporta (menjaš model). <code>PS</code> i <code>MS</code> prebacuju.',
      dokaz: [['cuix', 'Paper Space'], ['komanda', 'PSPACE'], ['komanda', 'MSPACE']] },
    { id: 'extents', grupa: 'stampa', en: 'Extents', sr: 'sve nacrtano',
      opis: 'Pravougaonik oko svih objekata. <code>ZOOM</code> <code>E</code> prikazuje ceo crtež; izgubljen crtež se tako nađe.',
      kuca: '<code>Z</code> <kbd>Enter</kbd> <code>E</code>', studio: 'dugme Zum E (u EN: Zoom Extents)', dokaz: [['upit', 'Extents/Previous']] }
  ];

  // Samoprovera: odgovor se bira, a pojmovi vode na kartice koje treba ponovo procitati.
  var PITANJA = [
    { id: 'r1', pitanje: 'U komandnoj liniji piše <code>Specify next point or [Close/Undo]:</code>. Kako zatvaraš oblik do prve tačke?',
      odgovori: ['Ukucam <code>C</code> i Enter', 'Pritisnem Esc', 'Ukucam <code>Close</code> pa Esc', 'Kliknem desnim i izaberem Undo'], tacan: 0,
      zasto: 'Opcija se bira velikim slovom iz zagrada: C je Close. Esc prekida komandu, a Undo briše poslednji segment.', pojmovi: ['options'] },
    { id: 'r2', pitanje: 'Šta znači <code>&lt;10.0000&gt;</code> u <code>Specify radius of circle or [Diameter] &lt;10.0000&gt;:</code>?',
      odgovori: ['Najveći dozvoljen poluprečnik', 'Enter prihvata poluprečnik 10', 'Krug mora biti 10', 'Greška u crtežu'], tacan: 1,
      zasto: 'U < > je podrazumevana vrednost, obično poslednja korišćena. Enter je prihvata, a može se ukucati i drugi broj.', pojmovi: ['default'] },
    { id: 'r3', pitanje: 'Povlačiš okvir <b>zdesna nalevo</b> preko pola kuće. Šta je izabrano?',
      odgovori: ['Samo linije koje su cele unutra', 'Ništa, okvir ide samo sleva', 'Sve što okvir dodiruje ili sadrži', 'Ceo crtež'], tacan: 2,
      zasto: 'Zdesna nalevo je Crossing: bira i ono što okvir samo dodiruje. Sleva nadesno je Window: samo celi objekti.', pojmovi: ['crossing', 'window'] },
    { id: 'r4', pitanje: 'Kursor skače u koracima i neće tačno na kraj linije. Šta je verovatno uključeno?',
      odgovori: ['Object Snap (F3)', 'Ortho Mode (F8)', 'Dynamic Input (F12)', 'Snap Mode (F9)'], tacan: 3,
      zasto: 'Snap Mode tera kursor po koracima mreže. Object Snap je ono što hvata kraj linije; uprkos imenu, to su dve različite stvari.', pojmovi: ['snapgrid', 'osnap'] },
    { id: 'r5', pitanje: 'Šta crta <code>@300&lt;90</code> posle prve tačke linije?',
      odgovori: ['300 naviše', '300 udesno', 'Tačku na 300,90', '90 naviše pod uglom 300°'], tacan: 0,
      zasto: 'Polarne koordinate: @dužina<ugao, od poslednje tačke. Ugao 90° je naviše.', pojmovi: ['polarne'] },
    { id: 'r6', pitanje: 'Linija treba da ide 500 udesno od poslednje tačke (Dynamic Input je isključen). Šta kucaš?',
      odgovori: ['<code>500,0</code>', '<code>@500,0</code>', '<code>@0,500</code>', '<code>500&lt;0</code>'], tacan: 1,
      zasto: '@ znači „od poslednje tačke“. Bez @ i bez Dynamic Input-a 500,0 je tačka mereno od nule crteža.', pojmovi: ['relativne', 'apsolutne'] },
    { id: 'r7', pitanje: 'Nestao je red za kucanje komandi na dnu ekrana. Kako ga vraćaš?',
      odgovori: ['<kbd>Ctrl</kbd>+<kbd>9</kbd>', '<kbd>F3</kbd>', 'Komandom <code>RIBBON</code>', 'Restartom AutoCAD-a'], tacan: 0,
      zasto: 'Command Line se uključuje i isključuje sa Ctrl+9. RIBBON vraća traku na vrhu, a F3 je Object Snap.', pojmovi: ['commandline', 'ribbon'] },
    { id: 'r8', pitanje: 'Crtaš vidljive ivice, a linije izlaze isprekidane. Šta je najverovatnije?',
      odgovori: ['LTSCALE je pogrešan', 'Tekući sloj je Hidden', 'Uključen je Ortho Mode', 'Crtež je u cm'], tacan: 1,
      zasto: 'Novo nastaje na tekućem sloju i uzima njegov tip linije (ByLayer). Prebaci tekući sloj na Visible i premesti nacrtano.', pojmovi: ['currentlayer', 'bylayer'] },
    { id: 'r9', pitanje: 'Hoćeš da ose budu crta-tačka. Koji je pravi put?',
      odgovori: ['U Properties svakoj osi menjaš tip linije', 'Ose staviš na sloj čiji je Linetype CENTER, a tip ostaje ByLayer', 'Uključiš Lineweight', 'Ose nacrtaš kao isprekidane kratke linije'], tacan: 1,
      zasto: 'Tip linije nosi sloj. Objekat ostaje ByLayer, pa sve ose odjednom menjaš na sloju.', pojmovi: ['linetype', 'bylayer', 'layer'] },
    { id: 'r10', pitanje: 'U komandi MOVE piše <code>Select objects:</code>. Izabrao si sve što treba. Šta sada?',
      odgovori: ['Esc', 'Klik u prazno', 'Enter', 'Ctrl+Z'], tacan: 2,
      zasto: 'Enter završava izbor i komanda traži baznu tačku. Esc bi prekinuo komandu.', pojmovi: ['selectobjects', 'enter'] },
    { id: 'r11', pitanje: 'U dijalogu Plot treba da odštampaš tačno okvir lista koji si nacrtao. Šta biraš u Plot area?',
      odgovori: ['Display', 'Extents', 'Limits', 'Window'], tacan: 3,
      zasto: 'Window: klikneš dva ugla okvira. Display štampa ono što je trenutno na ekranu, a Extents sve nacrtano.', pojmovi: ['plotarea'] },
    { id: 'r12', pitanje: 'Na Layout-u vidiš kuću kroz pravougaoni okvir. Kako se zove taj okvir?',
      odgovori: ['Viewport', 'Window', 'Block', 'Page Setup'], tacan: 0,
      zasto: 'Viewport je prozor u model na listu. Njegova razmera se zadaje sa ZOOM i xp.', pojmovi: ['viewport', 'layout'] }
  ];

  /** Tekst bez oznaka i bez dijakritika, malim slovima — za pretragu. */
  function cisto(s) {
    return String(s).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
      .toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  }
  /**
   * Pojmovi koji odgovaraju upitu; prazan upit vraca sve. Prvo se trazi u nazivu, prevodu i onome sto se kuca
   * („sloj“ daje Layer, Current layer, ByLayer, a ne i Panel ciji opis pominje slojeve); tek kad tu nema pogotka,
   * trazi se i u opisu i u redu „U Studiju“.
   */
  function trazi(upit) {
    var reci = cisto(upit).split(' ').filter(Boolean);
    if (!reci.length) return POJMOVI.slice();
    var sadrzi = function (polja) {
      return function (p) { var t = cisto(polja(p).join(' ')); return reci.every(function (r) { return t.indexOf(r) >= 0; }); };
    };
    var naziv = POJMOVI.filter(sadrzi(function (p) { return [p.en, p.sr, p.kuca || '']; }));
    return naziv.length ? naziv : POJMOVI.filter(sadrzi(function (p) { return [p.en, p.sr, p.kuca || '', p.opis, p.studio || '']; }));
  }
  var poId = function (id) { for (var i = 0; i < POJMOVI.length; i++) if (POJMOVI[i].id === id) return POJMOVI[i]; return null; };

  return { GRUPE: GRUPE, POJMOVI: POJMOVI, PITANJA: PITANJA, cisto: cisto, trazi: trazi, poId: poId };
});

// ---------- strana (samo u pregledacu) ----------
(function () {
  if (typeof document === 'undefined' || typeof window === 'undefined' || !window.cadRecnik) return;
  var D = window.cadRecnik, $ = function (id) { return document.getElementById(id); };
  var lista = $('recnikLista');
  if (lista) {
    lista.innerHTML = D.GRUPE.map(function (g) {
      var p = D.POJMOVI.filter(function (x) { return x.grupa === g.id; });
      return '<section class="grupa-pojmova" data-grupa="' + g.id + '"><h2 id="g-' + g.id + '">' + g.naziv + ' <span class="sitno broj-grupe">(' + p.length + ')</span></h2>' +
        p.map(function (x) {
          return '<article class="pojam" id="p-' + x.id + '" data-id="' + x.id + '">' +
            '<h3><span class="en" lang="en">' + x.en.replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</span>' + (x.znanje ? '<span class="znanje" title="Naziv iz poznavanja programa, nije pronađen u fajlovima AutoCAD-a">†</span>' : '') +
            ' <span class="prevod">' + x.sr + '</span></h3><p>' + x.opis + '</p>' +
            ((x.kuca || x.studio || x.lekcija) ? '<p class="detalji">' +
              (x.kuca ? '<span><b>Kucaš:</b> ' + x.kuca + '</span>' : '') +
              (x.studio ? '<span><b>U Studiju:</b> ' + x.studio + '</span>' : '') +
              (x.lekcija ? '<span><a href="lekcije.html#' + x.lekcija + '">Lekcija</a></span>' : '') + '</p>' : '') +
            '</article>';
        }).join('') + '</section>';
    }).join('');
    var polje = $('recnikTrazi'), broj = $('recnikBroj');
    var filtriraj = function () {
      var nadjeni = {}; D.trazi(polje.value).forEach(function (x) { nadjeni[x.id] = true; });
      var n = 0;
      Array.prototype.forEach.call(lista.querySelectorAll('.pojam'), function (a) { var da = !!nadjeni[a.dataset.id]; a.hidden = !da; if (da) n++; });
      Array.prototype.forEach.call(lista.querySelectorAll('.grupa-pojmova'), function (s) {
        var vidi = s.querySelectorAll('.pojam:not([hidden])').length;
        s.hidden = !vidi; s.querySelector('.broj-grupe').textContent = '(' + vidi + ')';
      });
      broj.textContent = polje.value.trim() ? (n ? 'Nađeno: ' + n + ' od ' + D.POJMOVI.length + '.' : 'Ništa nije nađeno. Probaj engleski ili srpski naziv.') : D.POJMOVI.length + ' pojmova.';
    };
    polje.addEventListener('input', filtriraj);
    filtriraj();
  }

  var kviz = $('kviz');
  if (!kviz) return;
  var stanje = {};
  kviz.innerHTML = D.PITANJA.map(function (p, i) {
    return '<fieldset class="pitanje-kviz" data-id="' + p.id + '"><legend><span class="broj">' + (i + 1) + '</span>' + p.pitanje + '</legend>' +
      '<div class="odgovori">' + p.odgovori.map(function (o, k) { return '<button type="button" class="dugme odgovor" data-k="' + k + '">' + o + '</button>'; }).join('') + '</div>' +
      '<p class="zasto" hidden></p></fieldset>';
  }).join('');
  var zbir = function () {
    var kljucevi = Object.keys(stanje), tacno = kljucevi.filter(function (k) { return stanje[k]; }).length, svi = D.PITANJA.length;
    var z = $('kvizZbir');
    if (!kljucevi.length) { z.innerHTML = ''; return; }
    var t = 'Tačno iz prvog pokušaja: ' + tacno + ' od ' + svi + (kljucevi.length < svi ? ' (odgovoreno ' + kljucevi.length + ')' : '') + '.';
    if (kljucevi.length === svi) {
      var slabi = [];
      D.PITANJA.forEach(function (p) { if (!stanje[p.id]) p.pojmovi.forEach(function (id) { if (slabi.indexOf(id) < 0) slabi.push(id); }); });
      t += slabi.length ? ' Pročitaj ponovo: ' + slabi.map(function (id) { var x = D.poId(id); return '<a href="#p-' + id + '">' + x.en.replace(/</g, '&lt;') + '</a>'; }).join(', ') + '.' : ' Znaš osnovne pojmove AutoCAD-a.';
    }
    z.innerHTML = t;
  };
  kviz.addEventListener('click', function (e) {
    var d = e.target.closest('.odgovor'); if (!d) return;
    var polje = d.closest('.pitanje-kviz'), p = D.PITANJA.filter(function (x) { return x.id === polje.dataset.id; })[0], k = Number(d.dataset.k);
    var tacno = k === p.tacan;
    if (!(p.id in stanje)) stanje[p.id] = tacno;   // broji se prvi pokusaj
    Array.prototype.forEach.call(polje.querySelectorAll('.odgovor'), function (b) { b.classList.remove('tacno', 'netacno'); b.setAttribute('aria-pressed', 'false'); });
    d.classList.add(tacno ? 'tacno' : 'netacno'); d.setAttribute('aria-pressed', 'true');
    var z = polje.querySelector('.zasto');
    z.hidden = false; z.className = 'zasto ' + (tacno ? 'dobro' : 'lose');
    z.textContent = (tacno ? '✓ Tačno. ' : '✗ Nije. ') + p.zasto;
    zbir();
  });
  $('kvizPonovo').addEventListener('click', function () {
    Object.keys(stanje).forEach(function (k) { delete stanje[k]; });
    Array.prototype.forEach.call(kviz.querySelectorAll('.odgovor'), function (b) { b.classList.remove('tacno', 'netacno'); b.setAttribute('aria-pressed', 'false'); });
    Array.prototype.forEach.call(kviz.querySelectorAll('.zasto'), function (z) { z.hidden = true; });
    zbir();
  });
})();
