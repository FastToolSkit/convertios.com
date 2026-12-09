"""Render fixed synthetic OCR fixtures for eng/spa/por/ara. Usage: python make-ocr-fixtures.py OUT_DIR
Writes <lang>-clean.png (36 px text), <lang>-medium.png (28 px) and <lang>-small.jpg (22 px text, JPEG quality 60) plus truth.json."""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, features

TEXT = {
    "eng": ["The quick brown fox jumps over the lazy dog.", "Invoice 2026 total 1,234.56 paid in full."],
    "spa": ["El pingüino comió una tarta de piña en la ciudad.", "Año 2026: la señal número quince llegó tarde."],
    "por": ["A promoção começa às nove horas da manhã.", "Informações sobre a conversão de arquivos."],
    "ara": ["مرحبا بكم في محول الملفات المجاني.", "هذا نص تجريبي للتعرف الضوئي على الحروف."],
}
FONT = "C:/Windows/Fonts/arial.ttf"
RAQM = features.check("raqm")


def visual(line, lang):
    if lang != "ara" or RAQM:
        return line
    import arabic_reshaper
    from bidi.algorithm import get_display
    return get_display(arabic_reshaper.reshape(line))


def render(lang, size):
    font = ImageFont.truetype(FONT, size, layout_engine=ImageFont.Layout.RAQM if RAQM else ImageFont.Layout.BASIC)
    image = Image.new("RGB", (int(size * 30), int(size * 1.8 * len(TEXT[lang]) + size * 2)), "white")
    draw = ImageDraw.Draw(image)
    for i, line in enumerate(TEXT[lang]):
        kwargs = {"direction": "rtl", "language": "ar"} if lang == "ara" and RAQM else {}
        x = image.width - size - draw.textlength(visual(line, lang), font=font, **kwargs) if lang == "ara" else size
        draw.text((x, size + i * size * 1.8), visual(line, lang), fill="black", font=font, **kwargs)
    return image


out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
for lang in TEXT:
    render(lang, 36).save(out / f"{lang}-clean.png")
    render(lang, 28).save(out / f"{lang}-medium.png")
    render(lang, 22).save(out / f"{lang}-small.jpg", quality=60)
(out / "truth.json").write_text(json.dumps({"raqm": RAQM, "text": TEXT}, ensure_ascii=False, indent=1), encoding="utf-8")
print("raqm" if RAQM else "basic+reshaper", "fixtures written to", out)
