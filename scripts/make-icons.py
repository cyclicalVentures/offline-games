# /// script
# dependencies = ["cairosvg"]
# ///
"""Render the station artist's full-bleed, mask-safe icon. Run with uv run."""
from pathlib import Path
import sys

import cairosvg

source = Path(__file__).resolve().parents[1] / "src/station-view/station-mark.svg"
out = Path(sys.argv[1]) if len(sys.argv) > 1 else source.parents[2] / "public/icons"
out.mkdir(parents=True, exist_ok=True)
for filename, size in [
    ("icon-192.png", 192),
    ("icon-512.png", 512),
    ("icon-512-maskable.png", 512),
    ("apple-touch-icon.png", 180),
]:
    cairosvg.svg2png(url=str(source), write_to=str(out / filename), output_width=size, output_height=size)
