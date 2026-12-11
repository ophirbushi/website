#!/usr/bin/env python3
"""Make lighter WebP copies of the images in src/assets/images.

For every .jpg/.jpeg/.png it writes, next to the original:
  <name>.webp        - max 1400px wide (2x the post column), for use inside posts
  <name>-thumb.webp  - 800px wide, for the post cards (400x250 slots, 2x for sharp screens)
and records sizes in src/image-manifest.json, which the build uses to
swap in the WebP files and add width/height to <img> tags.
Originals are left untouched (they are still used for og:image link previews).

Run after adding new images:  python3 scripts/optimize-images.py
Needs Pillow:                 pip3 install Pillow
"""
import json, os, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG_DIR = os.path.join(ROOT, 'src', 'assets', 'images')
MANIFEST = os.path.join(ROOT, 'src', 'image-manifest.json')
SOURCE_EXT = ('.jpg', '.jpeg', '.png')

def make(src, dst, max_w, quality):
    with Image.open(src) as im:
        target_w = min(im.width, max_w)
    if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src):
        with Image.open(dst) as im:
            if im.width == target_w:
                return im.size
    with Image.open(src) as im:
        im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB')
        if im.width > max_w:
            im = im.resize((max_w, round(im.height * max_w / im.width)), Image.LANCZOS)
        im.save(dst, 'WEBP', quality=quality, method=6)
        return im.size

manifest = {}
before = after = 0
for dirpath, dirnames, filenames in os.walk(IMG_DIR):
    # Skip archive and hidden folders
    dirnames[:] = sorted(d for d in dirnames if not d.startswith(('_', '.')))
    for name in sorted(filenames):
        base, ext = os.path.splitext(name)
        if ext.lower() not in SOURCE_EXT or base.endswith('-thumb'):
            continue
        rel = os.path.relpath(os.path.join(dirpath, name), IMG_DIR).replace(os.sep, '/')
        src = os.path.join(dirpath, name)
        with Image.open(src) as im:
            w, h = im.size
        webp_rel = rel.rsplit('.', 1)[0] + '.webp'
        thumb_rel = rel.rsplit('.', 1)[0] + '-thumb.webp'
        full_w, full_h = make(src, os.path.join(dirpath, base + '.webp'), 1400, 80)
        make(src, os.path.join(dirpath, base + '-thumb.webp'), 800, 75)
        before += os.path.getsize(src)
        after += os.path.getsize(os.path.join(dirpath, base + '.webp'))
        manifest['/images/' + rel] = {
            'webp': '/images/' + webp_rel,
            'thumb': '/images/' + thumb_rel,
            'width': full_w,
            'height': full_h,
        }

with open(MANIFEST, 'w', encoding='utf-8') as f:
    json.dump(manifest, f, indent=2, ensure_ascii=False)
    f.write('\n')
print(f'{len(manifest)} images: {before/1e6:.1f} MB originals -> {after/1e6:.1f} MB WebP')
