#!/bin/bash
# Makes PDFs of exported notes with a real LaTeX, to see that they compile and
# how they look. Not a part of the checks: it needs TeX Live or MiKTeX with
# pdflatex, xelatex and bibtex.
#
#   scripts/try-latex-export.sh <folder> [number of random notes]
#
# The notes are in scripts/latex-notes. Prints what failed, with LaTeX's
# reason; the PDFs are in <folder>.
set -u
here=$(cd "$(dirname "$0")" && pwd)
out=$(mkdir -p "$1" && cd "$1" && pwd)
export ENVFORIO_LATEX_NOTES="$here/latex-notes" ENVFORIO_LATEX_EXAMPLES="$out"
export ENVFORIO_LATEX_RANDOM="${2:-0}"
(cd "$here/../src-tauri" && cargo test --offline --lib write_examples -- --ignored) \
  >"$out/cargo.log" 2>&1 || { tail -20 "$out/cargo.log"; exit 1; }

# A picture, and 30 papers.
python3 - "$out/plot.png" <<'PY'
import struct, sys, zlib
part = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
rows = b"".join(b"\0" + bytes(sum(([x * 2, y * 4, 128] for x in range(120)), [])) for y in range(60))
head = struct.pack(">IIBBBBB", 120, 60, 8, 2, 0, 0, 0)
open(sys.argv[1], "wb").write(
    b"\x89PNG\r\n\x1a\n" + part(b"IHDR", head) + part(b"IDAT", zlib.compress(rows)) + part(b"IEND", b""))
PY
cp "$out/plot.png" "$out/p.png"
cp "$out/plot.png" "$out/My-note-diagram-1.png"
for n in $(seq -w 1 30); do
  printf '@article{key%s,\n  author = {Example, Ada and Beispiel, Bö},\n  title = {A paper with the number %s},\n  journal = {Journal of Examples},\n  year = {20%s}\n}\n' "$n" "$n" "$n"
done >"$out/papers.bib"

cd "$out" || exit 1
compile() {
  local name=${1%.tex} engine=pdflatex
  grep -q '^% !TeX program = xelatex' "$1" && engine=xelatex
  local run=(timeout 120 "$engine" -no-shell-escape -interaction=nonstopmode "$1")
  "${run[@]}" >/dev/null 2>&1
  case $name in
    random-*) ;;
    *) bibtex "$name" >/dev/null 2>&1; "${run[@]}" >/dev/null 2>&1; "${run[@]}" >/dev/null 2>&1 ;;
  esac
  local errors
  errors=$(grep -a -A3 '^!' "$name.log" | head -${LINES_OF_ERROR:-12})
  if [ -n "$errors" ] || [ ! -s "$name.pdf" ]; then
    printf 'FAILED %s (%s)\n%s\n' "$name" "$engine" "$errors"
  else
    echo "ok     $name ($engine)"
  fi
}
export -f compile
find . -maxdepth 1 -name '*.tex' -printf '%f\0' | sort -z | xargs -0 -n1 -P6 bash -c 'compile "$0"'
