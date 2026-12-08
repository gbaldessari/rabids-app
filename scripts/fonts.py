"""Downloads the fonts for scripts that Share Tech Mono and Rajdhani lack and writes them as woff2 in src/fonts.

python -m pip install fonttools brotli
python scripts/fonts.py
"""

import io
import pathlib
import urllib.request

from fontTools import subset
from fontTools.ttLib import TTFont

OFL = "https://github.com/google/fonts/raw/main/ofl"
OUT = pathlib.Path(__file__).resolve().parent.parent / "src" / "fonts"

BASIC = set(range(0x20, 0x7F)) | set(range(0xA0, 0x100)) | set(range(0x2000, 0x2070))
CJK_MARKS = set(range(0x3000, 0x3040)) | set(range(0xFF00, 0xFFF0))
HANGUL = set(range(0xAC00, 0xD7A4)) | set(range(0x1100, 0x1200)) | set(range(0x3130, 0x3190))


def gb2312():
    """The 6763 hanzi of GB2312, the common simplified set."""
    chars = set()
    for high in range(0xB0, 0xF8):
        for low in range(0xA1, 0xFF):
            try:
                chars.add(ord(bytes([high, low]).decode("gb2312")))
            except UnicodeDecodeError:
                pass
    return chars


# ponytail: Chinese keeps GB2312 and Korean keeps Hangul only; rarer hanzi and hanja fall back to the Windows font.
FONTS = {
    "JetBrainsMono.woff2": ("jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf", None),
    "Tektur.woff2": ("tektur/Tektur%5Bwdth,wght%5D.ttf", None),
    "Rajdhani-Medium.woff2": ("rajdhani/Rajdhani-Medium.ttf", None),
    "NotoKufiArabic.woff2": ("notokufiarabic/NotoKufiArabic%5Bwght%5D.ttf", None),
    "MPLUS1Code.woff2": ("mplus1code/MPLUS1Code%5Bwght%5D.ttf", None),
    "NotoSansSC.woff2": ("notosanssc/NotoSansSC%5Bwght%5D.ttf", BASIC | CJK_MARKS | gb2312()),
    "RabidsHangulCoding-Regular.woff2": ("nanumgothiccoding/NanumGothicCoding-Regular.ttf", BASIC | CJK_MARKS | HANGUL),
    "RabidsHangulCoding-Bold.woff2": ("nanumgothiccoding/NanumGothicCoding-Bold.ttf", BASIC | CJK_MARKS | HANGUL),
}

for name, (path, keep) in FONTS.items():
    folder = path.split("/")[0]
    license = urllib.request.urlopen(f"{OFL}/{folder}/OFL.txt").read()
    (OUT / f"OFL-{folder}.txt").write_bytes(license)
    data = urllib.request.urlopen(f"{OFL}/{path}").read()
    font = TTFont(io.BytesIO(data))
    if keep is not None:
        options = subset.Options()
        options.layout_features = ["*"]
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=keep)
        subsetter.subset(font)
    if folder == "nanumgothiccoding":
        # The OFL bars a modified copy from using the reserved name Nanum.
        for record in font["name"].names:
            if record.nameID not in (1, 3, 4, 6, 16, 17):
                continue
            text = record.toUnicode().replace("Nanum Gothic Coding", "Rabids Hangul Coding")
            record.string = text.replace("NanumGothicCoding", "RabidsHangulCoding")
    font.flavor = "woff2"
    font.save(OUT / name)
    print(f"{name}: {(OUT / name).stat().st_size // 1024} KB")
