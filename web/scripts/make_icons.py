"""Draw the app icons: the PWA icons in web/public and the Android launcher icons and splash in web/android. Run: python web/scripts/make_icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / "public"
RES = Path(__file__).resolve().parents[1] / "android/app/src/main/res"
BG, FG = (14, 15, 17), (240, 166, 58)


def glyph(d, size, inset, fill=FG):
    # A loaded barbell seen side-on: two plates each side and a bar.
    s = size - 2 * inset
    u = s / 24
    x0, y0 = inset, inset
    def r(a, b, c, e, rad):
        d.rounded_rectangle([x0 + a * u, y0 + b * u, x0 + c * u, y0 + e * u], radius=rad * u, fill=fill)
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

# --- Android: legacy square and round icons, the adaptive foreground (and a one-colour copy for
# themed icons), the dark background colour, and the splash screen per density. ---
DENSITY = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def layer(px, scale):
    """Glyph on a transparent px x px canvas, sized to the adaptive icon's safe zone."""
    img = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    inset = int(px * (1 - scale) / 2)
    glyph(ImageDraw.Draw(img), px, inset)
    return img


def mono(img):
    out = Image.new("RGBA", img.size, (255, 255, 255, 0))
    out.paste((255, 255, 255, 255), mask=img.getchannel("A"))
    return out


for name, k in DENSITY.items():
    d = RES / f"mipmap-{name}"
    d.mkdir(parents=True, exist_ok=True)
    fg = layer(int(108 * k), 0.56)
    fg.save(d / "ic_launcher_foreground.png")
    mono(fg).save(d / "ic_launcher_monochrome.png")
    px = int(48 * k)
    sq = Image.new("RGBA", (px, px), BG + (255,))
    sq.alpha_composite(layer(px, 0.72))
    mask = Image.new("L", (px, px), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, px - 1, px - 1], radius=px * 0.18, fill=255)
    sq.putalpha(mask)
    sq.save(d / "ic_launcher.png")
    rd = Image.new("RGBA", (px, px), BG + (255,))
    rd.alpha_composite(layer(px, 0.6))
    cm = Image.new("L", (px, px), 0)
    ImageDraw.Draw(cm).ellipse([0, 0, px - 1, px - 1], fill=255)
    rd.putalpha(cm)
    rd.save(d / "ic_launcher_round.png")

(RES / "values/ic_launcher_background.xml").write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0E0F11</color>\n</resources>\n')
(RES / "mipmap-anydpi-v26").mkdir(exist_ok=True)
for n in ("ic_launcher", "ic_launcher_round"):
    (RES / f"mipmap-anydpi-v26/{n}.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n'
        '    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>\n</adaptive-icon>\n')


def splash(w, h):
    img = Image.new("RGB", (w, h), BG)
    s = int(min(w, h) * 0.34)
    g = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    glyph(ImageDraw.Draw(g), s, 0)
    img.paste(g, ((w - s) // 2, (h - s) // 2), g)
    return img


SPLASH = {"mdpi": (320, 480), "hdpi": (480, 800), "xhdpi": (720, 1280), "xxhdpi": (960, 1600), "xxxhdpi": (1280, 1920)}
for name, (w, h) in SPLASH.items():
    splash(w, h).save(RES / f"drawable-port-{name}/splash.png")
    splash(h, w).save(RES / f"drawable-land-{name}/splash.png")
splash(480, 320).save(RES / "drawable/splash.png")
print("icons written")
