#!/usr/bin/env python3
"""
Offline preview / poster renderer for the studio models.

No GPU or OpenGL is needed: the meshes are projected with the *same* camera
the studio opens with (js/views/studio.js → camera-orbit 38deg 74deg), faces
are painter-sorted back-to-front and filled with their PBR base colour, with a
simple Lambert shade. The result doubles as the <model-viewer> poster and as a
plain-image proof for TEST_REPORT.md.

    python3 scripts/render-preview.py
"""
import json
import math
import os

import numpy as np
import trimesh
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(ROOT, "assets", "models")

W, H = 1200, 900
FOV = 30.0
THETA, PHI = 38.0, 74.0
PADDING = 0.86

TARGETS = {
    "knee-joint": "knee-joint-poster.jpg",
    "gojoint-bottle": "gojoint-bottle-poster.jpg",
    "energex-bottle": "energex-bottle-poster.jpg",
}


def camera_frame(centre, radius):
    th, ph = math.radians(THETA), math.radians(PHI)
    eye = np.asarray(centre) + radius * np.array([
        math.sin(ph) * math.sin(th), math.cos(ph), math.sin(ph) * math.cos(th)])
    forward = np.asarray(centre) - eye
    forward /= np.linalg.norm(forward)
    up = np.array([0.0, 1.0, 0.0])
    right = np.cross(up, forward)
    right /= np.linalg.norm(right)
    up = np.cross(forward, right)
    return eye, forward, right, up, np.linalg.norm(np.asarray(centre) - eye)


def project(points, eye, right, up, forward, depth):
    rel = points - eye
    x = rel @ right
    y = rel @ up
    z = rel @ forward
    z = np.clip(z, 1e-4, None)
    f = (H / 2) / math.tan(math.radians(FOV) / 2)
    return np.column_stack([W / 2 + f * x / z * (depth / 1.0) * (1.0 / (depth / 1.0)),
                            H / 2 - f * y / z]), z



def paste_textured(img, tex, tri_xy, tri_uv):
    """Affine-warp one texture triangle into the canvas (per-pixel, not averaged)."""
    tw, th = tex.size
    src = [(u * (tw - 1), v * (th - 1)) for (u, v) in tri_uv]
    dst = list(tri_xy)
    area = ((dst[1][0] - dst[0][0]) * (dst[2][1] - dst[0][1])
            - (dst[2][0] - dst[0][0]) * (dst[1][1] - dst[0][1]))
    if abs(area) < 1e-6:
        return
    # solve dst -> src affine (6 unknowns, 6 equations)
    a = np.array([[dst[0][0], dst[0][1], 1, 0, 0, 0],
                  [dst[1][0], dst[1][1], 1, 0, 0, 0],
                  [dst[2][0], dst[2][1], 1, 0, 0, 0],
                  [0, 0, 0, dst[0][0], dst[0][1], 1],
                  [0, 0, 0, dst[1][0], dst[1][1], 1],
                  [0, 0, 0, dst[2][0], dst[2][1], 1]], dtype=float)
    b = np.array([src[0][0], src[1][0], src[2][0], src[0][1], src[1][1], src[2][1]], dtype=float)
    coef = np.linalg.solve(a, b)

    xs = [p[0] for p in dst]
    ys = [p[1] for p in dst]
    x0, y0 = int(min(xs)), int(min(ys))
    x1, y1 = int(max(xs)) + 1, int(max(ys)) + 1
    if x1 <= x0 or y1 <= y0 or x0 > W or y0 > H or x1 < 0 or y1 < 0:
        return
    cw, ch = x1 - x0, y1 - y0
    data = (coef[0], coef[1], coef[2] - coef[0] * x0 - coef[1] * y0,
            coef[3], coef[4], coef[5] - coef[3] * x0 - coef[4] * y0)
    warped = tex.transform((cw, ch), Image.AFFINE, data, resample=Image.BILINEAR, fillcolor=None)
    mask = Image.new("L", (cw, ch), 0)
    ImageDraw.Draw(mask).polygon([(x - x0, y - y0) for x, y in dst], fill=255)
    img.paste(warped, (x0, y0), mask)


def render(model, out_name, hotspots=None):
    scene = trimesh.load(os.path.join(MODELS, f"{model}.glb"), force="scene")
    parts = [p for p in scene.dump(concatenate=False) if isinstance(p, trimesh.Trimesh)]
    combined = trimesh.util.concatenate(parts)
    centre = combined.bounds.mean(axis=0)
    radius = float(max(combined.extents)) * 2.05 / PADDING
    eye, forward, right, up, depth = camera_frame(centre, radius)

    light = -forward * 0.7 + up * 0.45 + right * 0.3
    light /= np.linalg.norm(light)

    bg_top, bg_bottom = (247, 244, 236), (226, 235, 230)
    img = Image.new("RGB", (W, H), bg_top)
    grad = ImageDraw.Draw(img)
    for row in range(H):
        t = row / H
        grad.line([(0, row), (W, row)], fill=tuple(
            int(bg_top[i] * (1 - t) + bg_bottom[i] * t) for i in range(3)))

    draw = ImageDraw.Draw(img, "RGBA")

    # Two passes: opaque solids first, then translucent shells blended on top.
    def colour_of(part):
        """trimesh returns baseColorFactor scaled 0-255 on load; normalise it."""
        mat = getattr(part.visual, "material", None)
        factor = getattr(mat, "baseColorFactor", None) if mat is not None else None
        if factor is None:
            return (0.75, 0.75, 0.75), 1.0
        vals = [float(v) for v in list(factor)]
        scale = 255.0 if max(vals[:3]) > 1.5 else 1.0
        rgb = tuple(min(1.0, c / scale) for c in vals[:3])
        alpha = (vals[3] / 255.0) if (len(vals) > 3 and scale == 255.0) else (vals[3] if len(vals) > 3 else 1.0)
        return rgb, alpha

    def opacity(part):
        return colour_of(part)[1]

    def faces_total(part):
        return len(getattr(part, "faces", []))

    # Largest solids first, then translucent shells last, so a 16×16 tinted
    # body never paints over the real label artwork.
    def is_artwork(part):
        mat = getattr(part.visual, "material", None)
        return getattr(mat, "name", "") == "label"

    # Solids first, the label shell next (it wraps the body), translucency last.
    ordered_parts = sorted(parts, key=lambda p: (opacity(p) < 0.99, is_artwork(p), -faces_total(p)))
    for part in ordered_parts:
        draw = ImageDraw.Draw(img, "RGBA")
        mat = getattr(part.visual, "material", None)
        base, alpha = colour_of(part)
        tex = None
        if mat is not None and getattr(mat, "baseColorTexture", None) is not None:
            # trimesh 5.x keeps the decoded pixels private on the Image object
            tex = getattr(mat.baseColorTexture, "_im", None) or getattr(mat.baseColorTexture, "image", None)
            if not isinstance(tex, Image.Image):
                tex = Image.Image()._new(tex) if tex is not None else None
            if tex is not None and max(tex.size) <= 32:
                px = np.asarray(tex.convert("RGB"), dtype=float) / 255.0
                base = tuple(px[0, 0])
                tex = None
        if tex is not None:
            base = (1.0, 1.0, 1.0)
            alpha = 1.0

        uv = getattr(part.visual, "uv", None)
        pts2d, z = project(part.vertices, eye, right, up, forward, depth)
        shade = np.clip(part.face_normals @ light, 0, 1) * 0.65 + 0.42
        tri_depth = z[part.faces].mean(axis=1)
        order = np.argsort(tri_depth)[::-1]

        # Each part is composited immediately in back-to-front order, so a
        # textured label always ends up on top of the body it wraps.
        if tex is not None and uv is not None:
            tex_rgb = tex.convert("RGB")
            for i in order:
                tri_xy = [tuple(pts2d[j]) for j in part.faces[i]]
                tri_uv = [tuple(uv[j]) for j in part.faces[i]]
                paste_textured(img, tex_rgb, tri_xy, tri_uv)
            continue

        for i in order:
            f = part.faces[i]
            fill = tuple(int(255 * np.clip(c * shade[i], 0, 1)) for c in base)
            draw.polygon([tuple(pts2d[j]) for j in f], fill=fill + (int(255 * alpha),))

    if hotspots:
        img = img.filter(ImageFilter.SMOOTH)
        draw = ImageDraw.Draw(img, "RGBA")
        for spot in hotspots:
            p3 = np.asarray(spot["position"], float)
            p2, z = project(np.array([p3]), eye, right, up, forward, depth)
            x, y = p2[0]
            r = 13
            draw.ellipse([x - r, y - r, x + r, y + r], fill=(217, 78, 31, 255),
                         outline=(250, 247, 238, 255), width=3)
            draw.text((x + r + 6, y - 6), spot["id"].split("-", 1)[1], fill=(5, 56, 44, 255))

    out = os.path.join(MODELS, out_name)
    img.save(out, quality=88, optimize=True)
    print(f"  {out_name}  {os.path.getsize(out) / 1024:.0f} KB  ({sum(len(p.faces) for p in parts)} faces)")


def main():
    """The knee needs no texture warping, so this renders its poster and the
    calibration proof. Bottle posters are captured from the real WebGL render
    (scripts/capture-posters.py) because the painted label needs perspective-
    correct texture mapping that this simple rasteriser does not do."""
    with open(os.path.join(MODELS, "hotspots.json"), encoding="utf-8") as fh:
        data = json.load(fh)
    render("knee-joint", TARGETS["knee-joint"], data["models"].get("knee-joint"))
    render("knee-joint", "knee-joint-hotspots.jpg", data["models"].get("knee-joint"))


if __name__ == "__main__":
    main()
