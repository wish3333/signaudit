#!/usr/bin/env python3
"""Generate the icon set and the social card from code.

    python3 tools/make-assets.py

Writes icons/icon{16,32,48,128,512}.png and og.png next to the site files.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "icons"

BRAND = (43, 70, 224, 255)       # the indigo of the header
BRAND_DEEP = (24, 38, 132, 255)
MINT = (126, 240, 192, 255)
INK = (13, 21, 38, 255)
PANEL = (19, 29, 51, 255)
LINE = (40, 51, 77, 255)
WHITE = (255, 255, 255, 255)
GREY = (152, 163, 184, 255)
DIM = (124, 135, 157, 255)

FONT_BOLD = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
FONT_REG = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"


def icon(size: int = 512, detail: bool | None = None) -> Image.Image:
    """An indigo tile with a receipt and a check.

    At 16-32px the receipt turns to mush, so the small sizes keep only the
    check, drawn thicker.
    """
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = int(size * 0.22)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=BRAND)

    if detail is None:
        detail = size > 32

    if detail:
        # Receipt card.
        left, top = int(size * 0.24), int(size * 0.16)
        right, bottom = int(size * 0.72), int(size * 0.86)
        d.rounded_rectangle([left, top, right, bottom], radius=int(size * 0.055), fill=WHITE)
        line_w = max(2, int(size * 0.028))
        for i, y in enumerate((0.30, 0.40, 0.50)):
            x2 = right - int(size * (0.10 if i == 2 else 0.16))
            d.line([(left + int(size * 0.07), int(size * y)), (x2, int(size * y))],
                   fill=(203, 210, 224, 255), width=line_w)
        # Total bar.
        d.line([(left + int(size * 0.07), int(size * 0.63)), (right - int(size * 0.07), int(size * 0.63))],
               fill=BRAND, width=max(2, int(size * 0.035)))
        # Check badge.
        cx, cy, cr = int(size * 0.71), int(size * 0.72), int(size * 0.19)
        d.ellipse([cx - cr, cy - cr, cx + cr, cy + cr], fill=(6, 118, 71, 255))
        pts = [
            (cx - int(cr * 0.52), cy + int(cr * 0.02)),
            (cx - int(cr * 0.12), cy + int(cr * 0.42)),
            (cx + int(cr * 0.55), cy - int(cr * 0.38)),
        ]
        d.line(pts, fill=WHITE, width=max(2, int(size * 0.038)), joint="curve")
    else:
        pts = [
            (int(size * 0.26), int(size * 0.52)),
            (int(size * 0.44), int(size * 0.70)),
            (int(size * 0.75), int(size * 0.32)),
        ]
        d.line(pts, fill=WHITE, width=max(2, int(size * 0.15)), joint="curve")

    return img


def social_card() -> Image.Image:
    W, H = 1200, 630
    img = Image.new("RGB", (W, H), INK)
    d = ImageDraw.Draw(img)

    # Vertical wash, a touch lighter at the top.
    for i in range(H):
        t = i / H
        d.line([(0, i), (W, i)],
               fill=(int(13 + 7 * (1 - t)), int(21 + 11 * (1 - t)), int(38 + 20 * (1 - t))))

    f_label = ImageFont.truetype(FONT_BOLD, 23)
    f_h1 = ImageFont.truetype(FONT_BOLD, 53)
    f_num = ImageFont.truetype(FONT_BOLD, 70)
    f_sub = ImageFont.truetype(FONT_REG, 27)
    f_small = ImageFont.truetype(FONT_REG, 22)
    f_tiny = ImageFont.truetype(FONT_BOLD, 18)
    f_row = ImageFont.truetype(FONT_REG, 24)
    f_rowv = ImageFont.truetype(FONT_BOLD, 24)

    d.text((76, 62), "SIGNAUDIT  ·  2026 E-SIGNATURE PRICES", font=f_label, fill=MINT)

    d.text((76, 128), "The quote for three seats:", font=f_h1, fill=(203, 213, 225))
    d.text((76, 196), "$1,080 a year.", font=f_num, fill=WHITE)

    d.text((76, 300), "The bill after the cap:", font=f_h1, fill=(203, 213, 225))
    d.text((76, 368), "$1,944.", font=f_num, fill=MINT)

    d.text((76, 480), "100 envelopes per user a year. Past that, $3.60 each.", font=f_sub, fill=GREY)
    d.text((76, 520), "Work out your own year, and what leaving would save.", font=f_sub, fill=GREY)
    d.text((76, 574), "Free audit  ·  no signup  ·  nothing uploaded", font=f_small, fill=DIM)

    # Receipt panel.
    d.rounded_rectangle([790, 66, 1140, 566], radius=26, fill=PANEL, outline=LINE, width=2)
    d.text((824, 96), "THE RECEIPT", font=f_tiny, fill=GREY)
    d.text((824, 128), "DocuSign Standard", font=ImageFont.truetype(FONT_BOLD, 22), fill=WHITE)
    d.text((824, 158), "3 users · annual, paid monthly", font=ImageFont.truetype(FONT_REG, 19), fill=GREY)

    f_lab = ImageFont.truetype(FONT_REG, 20)
    f_val = ImageFont.truetype(FONT_BOLD, 20)
    f_tot = ImageFont.truetype(FONT_BOLD, 21)

    def right(x_right, y, value, font, fill):
        bbox = d.textbbox((0, 0), value, font=font)
        d.text((x_right - (bbox[2] - bbox[0]), y), value, font=font, fill=fill)

    rows = [
        ("Subscription", "$1,080"),
        ("240 over the cap × $3.60", "$864"),
    ]
    y = 210
    for label, value in rows:
        d.text((824, y), label, font=f_lab, fill=(199, 208, 224))
        right(1108, y, value, f_val, WHITE)
        y += 38

    d.line([(824, 300), (1108, 300)], fill=LINE, width=2)
    d.text((824, 316), "Total for 12 months", font=f_tot, fill=WHITE)
    right(1108, 316, "$1,944", f_tot, WHITE)

    d.line([(824, 370), (1108, 370)], fill=LINE, width=2)
    d.text((824, 390), "BoldSign Growth, same volume", font=f_lab, fill=GREY)
    d.text((824, 420), "$180", font=ImageFont.truetype(FONT_BOLD, 40), fill=MINT)
    d.rounded_rectangle([824, 476, 1024, 508], radius=16, fill=MINT)
    d.text((842, 483), "SAVE $1,764  ·  91%", font=f_tiny, fill=INK)

    mark = icon(52)
    img.paste(mark, (1058, 476), mark)
    return img


def main() -> None:
    ICONS.mkdir(exist_ok=True)
    icon(1024).save(ICONS / "icon512.png")
    for size in (128, 48, 32, 16):
        icon(size * 4, detail=size > 32).resize((size, size), Image.LANCZOS).save(ICONS / f"icon{size}.png")
    card = social_card()
    card.save(ROOT / "og.png", optimize=True)
    print("wrote", ", ".join(str(p.relative_to(ROOT)) for p in sorted(ICONS.glob("*.png"))), "and og.png")


if __name__ == "__main__":
    main()
