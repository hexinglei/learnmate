"""生成 PWA 图标。纯几何绘制，不依赖字体，避免渲染差异。"""

from pathlib import Path

from PIL import Image, ImageDraw

BG = (11, 13, 16, 255)
ACCENT = (110, 231, 168, 255)
ACCENT_DIM = (46, 107, 76, 255)
OUT = Path(__file__).resolve().parent.parent / "public"

SS = 4  # 超采样倍数

BOLT = [(58, 4), (24, 58), (46, 58), (38, 96), (76, 42), (52, 42)]


def hexagon_ring(d: ImageDraw.ImageDraw, cx: float, cy: float, r: float, w: float) -> None:
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=ACCENT_DIM, width=int(w))


def make(size: int, maskable: bool) -> Image.Image:
    s = size * SS
    img = Image.new("RGBA", (s, s), BG)
    d = ImageDraw.Draw(img)

    # 极淡的同心环，给图标一点纵深，避免纯色块
    hexagon_ring(d, s * 0.5, s * 0.5, s * 0.44, s * 0.012)

    scale = 0.58 if maskable else 0.74  # maskable 需留安全区
    cx, cy = s * 0.5, s * 0.5
    pts = [((x - 50) / 100 * s * scale + cx, (y - 50) / 100 * s * scale + cy) for x, y in BOLT]
    d.polygon(pts, fill=ACCENT)

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    targets = [
        ("icon-192.png", 192, False),
        ("icon-512.png", 512, True),
        ("apple-touch-icon.png", 180, False),
    ]
    for name, size, maskable in targets:
        img = make(size, maskable)
        # iOS 的 apple-touch-icon 不接受透明，铺一层底色
        if name == "apple-touch-icon.png":
            base = Image.new("RGB", img.size, BG[:3])
            base.paste(img, mask=img.split()[3])
            base.save(OUT / name, "PNG")
        else:
            img.save(OUT / name, "PNG")
        print(f"wrote {name} {size}x{size}")


if __name__ == "__main__":
    main()
