"""Gera o ícone do Atlas Test a partir do símbolo oficial (0.5.3 — Developer Edition).

O desenho do símbolo NÃO muda (ver branding/README.md): o script só recolore o "A" e o
globo numa paleta roxo-azulada (mantendo luminância, contorno e transparência) e acrescenta
uma faixa "TEST". Saída: branding/atlas-mark-test/atlas-mark-test.png (1024 px) e a
miniatura public/atlas-mark-test.png (128 px) usada na barra lateral do Atlas Test.

Depois rode:  npx tauri icon branding/atlas-mark-test/atlas-mark-test.png -o src-tauri/icons-test
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "branding" / "atlas-mark" / "atlas-mark.png"
OUT_DIR = ROOT / "branding" / "atlas-mark-test"
OUT = OUT_DIR / "atlas-mark-test.png"
OUT_SMALL = ROOT / "public" / "atlas-mark-test.png"
SIZE = 1024

# Paleta duotone: sombra (índigo profundo) → luz (lavanda clara).
DARK = (30, 20, 90)
MID = (106, 76, 230)
LIGHT = (196, 186, 255)


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def tone(lum: float):
    if lum < 0.5:
        return lerp(DARK, MID, lum / 0.5)
    return lerp(MID, LIGHT, (lum - 0.5) / 0.5)


def main() -> None:
    src = Image.open(SOURCE).convert("RGBA")
    # Margem para a faixa não cobrir o símbolo inteiro.
    side = max(src.size)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(src, ((side - src.width) // 2, (side - src.height) // 2))
    img = canvas.resize((SIZE, SIZE), Image.LANCZOS)

    px = img.load()
    for y in range(SIZE):
        for x in range(SIZE):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
            if lum < 0.12:  # contorno preto continua preto
                px[x, y] = (12, 8, 32, a)
                continue
            # O "A" (vermelho) fica um pouco mais claro que o globo, preservando a leitura.
            boost = 0.18 if (r > g + 40 and r > b + 40) else 0.0
            px[x, y] = (*tone(min(1.0, lum + boost)), a)

    draw = ImageDraw.Draw(img)
    band_h = int(SIZE * 0.24)
    top = SIZE - band_h - int(SIZE * 0.02)
    draw.rounded_rectangle(
        (int(SIZE * 0.06), top, int(SIZE * 0.94), top + band_h),
        radius=int(band_h * 0.32),
        fill=(88, 56, 214, 255),
        outline=(255, 255, 255, 255),
        width=int(SIZE * 0.018),
    )
    font = None
    for name in ("arialbd.ttf", "segoeuib.ttf", "DejaVuSans-Bold.ttf"):
        try:
            font = ImageFont.truetype(name, int(band_h * 0.78))
            break
        except OSError:
            continue
    if font is None:
        font = ImageFont.load_default()
    text = "TEST"
    box = draw.textbbox((0, 0), text, font=font)
    tw, th = box[2] - box[0], box[3] - box[1]
    draw.text(
        ((SIZE - tw) / 2 - box[0], top + (band_h - th) / 2 - box[1]),
        text,
        font=font,
        fill=(255, 255, 255, 255),
    )

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    img.save(OUT)
    img.resize((128, 128), Image.LANCZOS).save(OUT_SMALL)
    print(f"ok: {OUT} e {OUT_SMALL}")


if __name__ == "__main__":
    main()
