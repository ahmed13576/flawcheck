# Report font fallback

`FlawCheckUnicode-Regular.ttf` is a static weight-400 derivative of Noto Sans SC.
It supplies glyphs missing from the report's existing Helvetica/Courier faces;
the normal Latin report design remains in those faces. No font is downloaded
while an inspection report is generated.

Upstream: [Google Fonts Noto Sans SC](https://github.com/google/fonts/tree/a85815a42757630ce188fdad368c2dfc444d4773/ofl/notosanssc).
Source file: `NotoSansSC[wght].ttf`, revision
`a85815a42757630ce188fdad368c2dfc444d4773`.
Source SHA-256:
`a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da`.
Static derivative SHA-256:
`e48db7cbc9694c073d063c56c5c26df02a90f33e144f7bf25180b054553d05e4`.

Copyright 2014–2021 Adobe. Distributed under the SIL Open Font License 1.1,
included in [OFL.txt](OFL.txt). The derivative uses the name FlawCheck Unicode;
the reserved upstream name Source is not used as its family name.

The pinned face includes Han, kana, Cyrillic and Latin coverage. It is not a
universal Unicode font. The export route checks the actual rendered user text
and returns a clear error for missing glyphs instead of silently substituting
unrelated characters. Compatibility aliases sharing one fallback glyph use a
stable canonical encoding; other aliases receive the same clear error before
they can change the shared font cache. `glyph-aliases.json` is generated from
the pinned face's character map by the conversion script. The browser's Print
report control remains available.
CSV data and calculation inputs are unchanged.

To reproduce, download the pinned source file and run the following with
FontTools **4.69.1** in a project-local Python environment:

```text
python scripts/build-report-font.py path/to/NotoSansSC-variable.ttf
```

The script verifies the input digest, pins the weight axis, preserves the
source timestamp, renames the derivative, and reports its output digest. The
conversion tool is not an application or CI runtime dependency. Keep the font
and license in route-specific output-file tracing when packaging the PDF route.
