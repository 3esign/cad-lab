#!/bin/bash
# F22: AutoCAD 2025 accoreconsole (isti motor kao pun prozor; GUI nema ekrana na ovom telu — dokaz gui_probe.raw).
# Otvara crtez.dxf iz .cadpack paketa, menja IME atribut bloka ZAGLAVLJE (entmod grupa 1 + entupd = upis EATTEDIT
# dijaloga; uz to poziva i pravu _.EATTEDIT komandu da se vidi ponašanje), cuva DWG 2018 + DXF 2018/R12,
# ponovo otvara i cita atribute. Recept: 65_F20_zaglavlje/f20_run.sh
D='C:/Svemir/data/sessions/c1796079100542mk99/66_F22_eattedit'
cd "$D"
mkdir -p izlaz
A="/c/Program Files/Autodesk/AutoCAD 2025/accoreconsole.exe"
{ grep -Ev '^[[:space:]]*(;|$)' f22.lsp
  printf '(f22 "%s/v01_cadpack.dxf" "%s/izlaz/v01_eattedit.dwg" "%s/izlaz/v01_eattedit_2018.dxf" "%s/izlaz/v01_eattedit_R12.dxf")\n' "$D" "$D" "$D" "$D"
  printf '(proba-eattedit-komanda)\n'
  printf '_.QUIT _Y\n'
} > f22c.scr
MSYS2_ARG_CONV_EXCL="*" timeout ${T:-200} "$A" /s "$D/f22c.scr" /l en-US /isolate svemirproba 'C:/Svemir/data/sessions/c1796079100542mk99/23_acad_proba/iso' < /dev/null > izlaz/f22c.raw 2>&1
echo "f22c exit=$?"
tr -d '\000\r' < izlaz/f22c.raw > izlaz/f22c.txt; rm -f izlaz/f22c.raw
echo "--- REZ:"; grep -a "REZ" izlaz/f22c.txt | head -40
echo "--- greske:"; grep -a "; error\|Invalid\|Nevaz\|error:" izlaz/f22c.txt | head -10
ls -la izlaz/
