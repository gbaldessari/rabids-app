"""Fails if a character of any app text has no glyph in the font list of its language.

python scripts/fonts_check.py
"""

import json
import pathlib
import re
import sys
import unicodedata

from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONTS = ROOT / "src" / "fonts"


def span(*pairs):
    return set().union(*(range(a, b + 1) for a, b in pairs))


ARABIC = span((0x0600, 0x06FF), (0x0750, 0x077F), (0x08A0, 0x08FF), (0xFB50, 0xFDFF), (0xFE70, 0xFEFF))
HAN = span((0x3400, 0x4DBF), (0x4E00, 0x9FFF), (0xFF00, 0xFFEF))
SC = HAN | span((0x3000, 0x303F))
JA = HAN | span((0x3000, 0x30FF), (0x31F0, 0x31FF))
KO = span((0x1100, 0x11FF), (0x3000, 0x303F), (0x3130, 0x318F), (0xAC00, 0xD7AF), (0xFF00, 0xFFEF))

# File and the unicode-range of its @font-face in shell.css (None means the whole font).
FACES = {
    "Share Tech Mono": ("ShareTechMono-Regular.ttf", None),
    "Rajdhani": ("Rajdhani-Medium.woff2", None),
    "JetBrains Mono": ("JetBrainsMono.woff2", None),
    "Tektur": ("Tektur.woff2", None),
    "Noto Kufi Arabic": ("NotoKufiArabic.woff2", ARABIC),
    "Noto Sans SC": ("NotoSansSC.woff2", SC),
    "M PLUS 1 Code": ("MPLUS1Code.woff2", JA),
    "Rabids Hangul Coding": ("RabidsHangulCoding-Regular.woff2", KO),
}

SCRIPTS = ["JetBrains Mono", "Tektur", "Noto Kufi Arabic", "Noto Sans SC", "M PLUS 1 Code", "Rabids Hangul Coding", "Rajdhani"]


def scripts(lang):
    if lang == "ja":
        return ["M PLUS 1 Code"] + [f for f in SCRIPTS if f != "M PLUS 1 Code"]
    if lang == "ko":
        return ["Rabids Hangul Coding"] + [f for f in SCRIPTS if f != "Rabids Hangul Coding"]
    return SCRIPTS


def stacks(lang):
    text = ["Share Tech Mono"] + scripts(lang)
    display = ["Rajdhani"] + scripts(lang)
    if lang in ("ru", "tr", "pl"):
        text = ["JetBrains Mono"] + scripts(lang)
    if lang == "ru":
        display = ["Tektur"] + scripts(lang)
    if lang == "hi":
        text = ["Rajdhani", "Share Tech Mono"] + scripts(lang)
    return {"text": text, "display": display}


def strings(source):
    return [json.loads(m) for m in re.findall(r'"(?:[^"\\]|\\.)*"', source)]


def texts():
    out = {}
    i18n = (ROOT / "src" / "commons" / "i18n.tsx").read_text(encoding="utf-8")
    for code in ("es", "en"):
        out[code] = strings(re.search(r"\nconst %s\b[^\n]*= \{\n(.*?)\n\};" % code, i18n, re.S).group(1))
    names = re.search(r"LANG_NAMES[^=]*= \{\n(.*?)\n\};", i18n, re.S).group(1)
    for path in (ROOT / "src" / "commons" / "locales").glob("*.ts"):
        out[path.stem] = strings(path.read_text(encoding="utf-8"))
    langs = re.search(r"const LANGS: \[&str; \d+\] = \[(.*?)\];", (ROOT / "src-tauri" / "src" / "i18n.rs").read_text(encoding="utf-8"), re.S)
    order = strings(langs.group(1))
    rust = (ROOT / "src-tauri" / "src" / "i18n.rs").read_text(encoding="utf-8")
    table = rust[rust.index("const MORE"):rust.index("pub fn tr")]
    for row in re.findall(r"\[(.*?)\]", table, re.S)[1:]:
        cells = strings(row)
        if len(cells) != len(order) - 1:
            continue
        for index, cell in enumerate(cells):
            code = order[0] if index == 0 else order[index + 1]
            out.setdefault(code, []).append(cell)
    # Every language name shows in every language.
    for code in out:
        out[code] += strings(names)
    return out


cmaps = {name: set(TTFont(FONTS / file).getBestCmap()) for name, (file, _) in FACES.items()}


def has(face, char):
    keep = FACES[face][1]
    return ord(char) in cmaps[face] and (keep is None or ord(char) in keep)


missing = []
for lang, items in sorted(texts().items()):
    chars = {c for item in items for c in item if not c.isspace() and unicodedata.category(c) != "Cf"}
    for role, stack in stacks(lang).items():
        for char in sorted(chars):
            if not any(has(face, char) for face in stack):
                missing.append(f"{lang} {role}: {char!r} U+{ord(char):04X}")

print("\n".join(missing) or "every character has a glyph")
sys.exit(1 if missing else 0)
