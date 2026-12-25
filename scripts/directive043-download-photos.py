#!/usr/bin/env python3
"""Download four Pexels stock photographs for Directive 043 isolated visual release.
Editorial illustrations, never proof of genuine VEGANFARM activities.
Sources: https://www.pexels.com/license/
"""
from io import BytesIO
from pathlib import Path
from PIL import Image, ImageOps
import time
from urllib.request import Request, urlopen

SOURCES = {
    "fund-grant-rupees.jpg": ("33813215", "Shantanu Kumar", "Indian rupee banknotes", "https://www.pexels.com/photo/indian-rupees-in-hands-symbolizing-wealth-33813215/"),
    "volunteer-welfare.jpg": ("6646877", "RDNE Stock project", "Volunteers wearing light shirts loading relief supply boxes", "https://www.pexels.com/photo/volunteer-people-in-white-shirts-6646877/"),
    "social-food.jpg": ("6995220", "Julia M Cameron", "Community food supply distribution", "https://www.pexels.com/photo/people-donating-food-to-a-charity-6995220/"),
    "social-stationery.jpg": ("8363564", "Pavel Danilyuk", "Children holding colored pencils (educational supplies)", "https://www.pexels.com/photo/kid-holding-color-pencils-8363564/"),
}
target = Path("assets/directive043/photos")
target.mkdir(parents=True, exist_ok=True)
manifest = ["# Directive 043 — illustration photography credits", "", "These are licensed Pexels **stock** photographs, not evidence of VEGANFARM operations.", "No model pictured is identified as an actual VEGANFARM volunteer or beneficiary.", "The separate VEGANFARM T-shirt illustration is only a graphic apparel concept.", "", "License: https://www.pexels.com/license/", ""]
for filename, (photo_id, author, subject, source_page) in SOURCES.items():
    url = f"https://images.pexels.com/photos/{photo_id}/pexels-photo-{photo_id}.jpeg?auto=compress&cs=tinysrgb&w=1500"
    for attempt in range(3):
        try:
            request = Request(url, headers={"User-Agent":"VEGANFARM-Movement-web-visual-build/1.0","Accept":"image/jpeg,image/*"})
            with urlopen(request, timeout=35) as resp:
                data = resp.read()
            image = Image.open(BytesIO(data)).convert("RGB")
            image = ImageOps.exif_transpose(image)
            image.thumbnail((1440, 1020), Image.Resampling.LANCZOS)
            image.save(target / filename, "JPEG", quality=81, optimize=True, progressive=True)
            if (target / filename).stat().st_size > 850_000:
                image.save(target / filename, "JPEG", quality=68, optimize=True, progressive=True)
            print(f"Saved {filename}: {image.size}, {(target / filename).stat().st_size:,} bytes")
            break
        except Exception as exc:
            print(f"Download error {filename} attempt {attempt + 1}/3: {exc}")
            if attempt == 2:
                raise
            time.sleep(3 * (attempt + 1))
    manifest.extend([f"## {filename}", f"- Author: {author}", f"- Subject: {subject}", f"- Source: {source_page}", "- Use: illustrative only, not genuine project evidence", ""])
(target / "SOURCES.md").write_text("\n".join(manifest), encoding="utf-8")
