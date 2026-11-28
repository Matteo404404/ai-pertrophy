"""Draw the app icons into web/public. Run: python web/scripts/make_icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / "public"
BG, FG = (14, 15, 17), (240, 166, 58)


def glyph(d, size, inset):
    # A loaded barbell seen side-on: two plates each side and a bar.
    s = size - 2 * inset
    u = s / 24
    x0, y0 = inset, inset
    def r(a, b, c, e, rad):
        d.rounded_rectangle([x0 + a * u, y0 + b * u, x0 + c * u, y0 + e * u], radius=rad * u, fill=FG)
    r(2.5, 11, 21.5, 13, 1)
    r(4, 6, 7, 18, 1.2)
    r(17, 6, 20, 18, 1.2)
    r(7.8, 8, 9.8, 16, 1)
    r(14.2, 8, 16.2, 16, 1)


def icon(size, maskable=False):
    img = Image.new("RGB", (size, size), BG)
    d = ImageDraw.Draw(img)
    glyph(d, size, int(size * (0.22 if maskable else 0.14)))
    return img


for size in (192, 512):
    icon(size).save(OUT / f"icon-{size}.png")
icon(512, maskable=True).save(OUT / "icon-maskable-512.png")
(OUT / "icon.svg").write_text(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'
    '<rect width="24" height="24" rx="5" fill="#0e0f11"/>'
    '<g fill="#f0a63a" transform="translate(2.4 2.4) scale(0.8)">'
    '<rect x="2.5" y="11" width="19" height="2" rx="1"/>'
    '<rect x="4" y="6" width="3" height="12" rx="1.2"/><rect x="17" y="6" width="3" height="12" rx="1.2"/>'
    '<rect x="7.8" y="8" width="2" height="8" rx="1"/><rect x="14.2" y="8" width="2" height="8" rx="1"/>'
    '</g></svg>\n')
print("icons written")
