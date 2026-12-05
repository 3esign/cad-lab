#!/bin/bash
# f19_run.sh <varijanta>: AutoCAD 2025 accoreconsole bez prozora, nov crtez, izolovan profil (recept 62_F17_blok/f17_run.sh)
D='C:/Svemir/data/sessions/c1796079100542mk99/64_F19_atribut'
cd /c/Svemir/data/sessions/c1796079100542mk99/64_F19_atribut
A="/c/Program Files/Autodesk/AutoCAD 2025/accoreconsole.exe"
n="v01_attr_$1"
{ grep -Ev '^[[:space:]]*(;|$)' f19.lsp; printf '(v01a "%s")\n_.DXFOUT "%s/izlaz/%s_2018.dxf" 16\n_.DXFOUT "%s/izlaz/%s_R12.dxf" _V R12 16\n_.QUIT _Y\n' "$1" "$D" "$n" "$D" "$n"; } > "$n.scr"
MSYS2_ARG_CONV_EXCL="*" timeout ${T:-120} "$A" /s "${D}/$n.scr" /l en-US /isolate svemirproba 'C:/Svemir/data/sessions/c1796079100542mk99/23_acad_proba/iso' < /dev/null > "izlaz/$n.raw" 2>&1
echo "$n exit=$?"
tr -d '\000\r' < "izlaz/$n.raw" > "izlaz/$n.txt"; rm -f "izlaz/$n.raw"
grep -a "REZ\|error\|; error\|Invalid\|Nevaz" "izlaz/$n.txt" | head -20
