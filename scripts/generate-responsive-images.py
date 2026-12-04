"""Generate responsive WebP/AVIF variants and the manifest the site reads (src/responsiveImages.json).

Run from the repository root: python3 scripts/generate-responsive-images.py
Requires Pillow with WebP and AVIF support.
"""
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / 'public'
OUT = PUBLIC / 'assets' / 'responsive'
MANIFEST = ROOT / 'src' / 'responsiveImages.json'
BUDGET = 120 * 1024

# 70px Archive thumbnails: 160w covers 2x screens.
ARCHIVE_THUMBS = [
    '/assets/sourced/radkev-figure-5-comparison.png',
    '/assets/sourced/astro-2026-contouring-uncertainty-poster.webp',
    '/assets/optimized/aapm-2025-tg263-poster.webp',
    '/assets/optimized/uab-presentation.webp',
    '/assets/sourced/organ-segmentation-figure-3.jpg',
    '/assets/sourced/brain-followup-published-figure-5.jpg',
    '/assets/sourced/aapm-2025-lung-6x10x-poster.webp',
    '/assets/software/scout/scout-hero-light-1440.webp',
    '/assets/software/ct-forge-live.webp',
    '/assets/software/protocoliq-reviewed-demo.webp',
    '/assets/software/voxelweave-prepare.webp',
    '/assets/software/medphysbench-reference.webp',
    '/assets/software/rsna-explorer-live.webp',
    '/assets/software/onscout-live.webp',
    '/assets/software/aapm-2026-explorer-live.webp',
]

# Research figures and photographs shown in page columns.
FIGURES = [
    '/assets/sourced/radkev-figure-5-comparison.png',
    '/assets/sourced/astro-2026-contouring-uncertainty-poster.webp',
    '/assets/sourced/aapm-2026-adaptive-poster.jpg',
    '/assets/sourced/organ-segmentation-figure-2.jpg',
    '/assets/sourced/organ-segmentation-figure-3.jpg',
    '/assets/sourced/organ-segmentation-figure-4.jpg',
    '/assets/sourced/brain-followup-published-figure-5.jpg',
    '/assets/sourced/aapm-2025-lung-6x10x-poster.webp',
    '/assets/optimized/aapm-2025-tg263-poster.webp',
    '/assets/sourced/mcmaster-uab-scholar.png',
    '/assets/optimized/uab-presentation.webp',
]
FIGURE_WIDTHS = [400, 800, 1200]


def save_under_budget(image: Image.Image, path: Path, fmt: str) -> int:
    for quality in (80, 72, 64, 56, 48, 40):
        options = {'quality': quality}
        if fmt == 'WEBP':
            options['method'] = 6
        else:
            options['speed'] = 6
        image.save(path, fmt, **options)
        if path.stat().st_size <= BUDGET:
            break
    return path.stat().st_size


def variant(src: str, width: int, ext: str) -> Path:
    return OUT / f'{Path(src).stem}-{width}.{ext}'


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    plan: dict[str, set[int]] = {}
    for src in ARCHIVE_THUMBS:
        plan.setdefault(src, set()).add(160)
    for src in FIGURES:
        plan.setdefault(src, set()).update(FIGURE_WIDTHS)

    stems = [Path(src).stem for src in plan]
    assert len(stems) == len(set(stems)), 'variant names must be unique'

    manifest = {}
    for src, widths in sorted(plan.items()):
        with Image.open(PUBLIC / src.lstrip('/')) as original:
            original = original.convert('RGBA' if original.mode in ('RGBA', 'LA', 'P') else 'RGB')
            width, height = original.size
            made = []
            for target in sorted(widths):
                if target >= width:
                    continue
                resized = original.resize((target, round(height * target / width)), Image.LANCZOS)
                sizes = {ext: save_under_budget(resized, variant(src, target, ext), fmt) for ext, fmt in (('webp', 'WEBP'), ('avif', 'AVIF'))}
                if max(sizes.values()) > BUDGET:
                    # Skip widths that cannot meet the budget; the next smaller width still serves.
                    for ext in sizes:
                        variant(src, target, ext).unlink()
                    print(f'skip {Path(src).name} {target}w (over budget)')
                    continue
                for ext, size in sizes.items():
                    print(f'{variant(src, target, ext).relative_to(PUBLIC)}  {size / 1024:.0f} KB')
                made.append(target)
            manifest[src] = {'width': width, 'height': height, 'widths': made}
    MANIFEST.write_text(json.dumps(manifest, indent=2) + '\n')

    # The Scout hero has no light phone capture; downscale the light desktop capture for small screens.
    scout = PUBLIC / 'assets/software/scout'
    with Image.open(scout / 'scout-hero-light-1440.webp') as light:
        phone = light.resize((780, round(light.height * 780 / light.width)), Image.LANCZOS)
        phone.save(scout / 'scout-hero-light-390.webp', 'WEBP', quality=80, method=6)
        print(f'scout-hero-light-390.webp {phone.size}')


if __name__ == '__main__':
    main()
