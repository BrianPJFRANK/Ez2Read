"""Render the Ez2Read app icon: flat black tile, white E2R like a chemical formula."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT_ICO = ROOT / "public" / "icon.ico"
OUT_PNG = ROOT / "public" / "icon.png"
FONT = Path(r"C:\Windows\Fonts\segoeuib.ttf")

INK = (23, 23, 23, 255)  # #171717, same as the app foreground
PAPER = (255, 255, 255, 255)
MASTER = 1024
ICO_SIZES = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]


def draw_mark(size: int) -> Image.Image:
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    # Flat rounded tile. Radius stays modest so the mark still reads at 16px.
    inset = round(size * 0.04)
    radius = round(size * 0.22)
    draw.rounded_rectangle(
        (inset, inset, size - inset - 1, size - inset - 1),
        radius=radius,
        fill=INK,
    )

    letter_size = round(size * 0.42)
    sub_size = round(size * 0.24)
    letter_font = ImageFont.truetype(str(FONT), letter_size)
    sub_font = ImageFont.truetype(str(FONT), sub_size)

    e_box = draw.textbbox((0, 0), "E", font=letter_font)
    two_box = draw.textbbox((0, 0), "2", font=sub_font)
    r_box = draw.textbbox((0, 0), "R", font=letter_font)

    e_w, e_h = e_box[2] - e_box[0], e_box[3] - e_box[1]
    two_w, two_h = two_box[2] - two_box[0], two_box[3] - two_box[1]
    r_w, r_h = r_box[2] - r_box[0], r_box[3] - r_box[1]

    gap = round(size * 0.012)
    total_w = e_w + gap + two_w + gap + r_w
    left = (size - total_w) / 2
    # Optical center: letters sit slightly above geometric middle.
    letter_top = (size - e_h) / 2 - size * 0.02

    e_x = left - e_box[0]
    e_y = letter_top - e_box[1]
    draw.text((e_x, e_y), "E", font=letter_font, fill=PAPER)

    # Subscript: smaller 2, baseline dropped like a chemical formula.
    two_x = left + e_w + gap - two_box[0]
    two_y = letter_top + e_h - two_h + size * 0.045 - two_box[1]
    draw.text((two_x, two_y), "2", font=sub_font, fill=PAPER)

    r_x = left + e_w + gap + two_w + gap - r_box[0]
    r_y = letter_top - r_box[1]
    draw.text((r_x, r_y), "R", font=letter_font, fill=PAPER)
    return image


def main() -> None:
    master = draw_mark(MASTER)
    preview = master.resize((256, 256), Image.Resampling.LANCZOS)
    preview.save(OUT_PNG)
    master.save(OUT_ICO, format="ICO", sizes=ICO_SIZES)
    print(f"wrote {OUT_ICO}")
    print(f"wrote {OUT_PNG}")


if __name__ == "__main__":
    main()
