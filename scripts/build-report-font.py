"""Reproduce the licensed static PDF fallback; not used during app execution."""
from pathlib import Path
import hashlib
import json
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

source = Path(sys.argv[1])
target = Path(__file__).resolve().parent.parent / "assets/report-fonts/FlawCheckUnicode-Regular.ttf"
expected = "a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da"
if hashlib.sha256(source.read_bytes()).hexdigest() != expected:
    raise ValueError("Input must match the pinned Google Fonts source recorded in assets/report-fonts/README.md")
font = TTFont(source, recalcTimestamp=False)
font = instantiateVariableFont(font, {"wght": 400}, inplace=True, updateFontNames=True)
assert "fvar" not in font and "glyf" in font
for name_id, value in {
    1: "FlawCheck Unicode", 2: "Regular", 3: "FlawCheckUnicode-Regular",
    4: "FlawCheck Unicode Regular", 6: "FlawCheckUnicode-Regular",
    16: "FlawCheck Unicode", 17: "Regular",
}.items():
    font["name"].setName(value, name_id, 3, 1, 0x409)
font.save(target)
print(f"Static font: {target.name}; bytes={target.stat().st_size}; SHA256={hashlib.sha256(target.read_bytes()).hexdigest()}")
coverage = font.getBestCmap()
aliases = {}
for code_point, glyph_name in sorted(coverage.items()):
    aliases.setdefault(glyph_name, []).append(code_point)
groups = sorted(values for values in aliases.values() if len(values) > 1)
(target.parent / "glyph-aliases.json").write_text(json.dumps(groups, indent=2) + "\n", encoding="utf8")
print(json.dumps({text: all(ord(char) in coverage or char.isspace() for char in text) for text in ["田中 明", "Ирина", "検査", "あいう", "😀"]}, ensure_ascii=True))
