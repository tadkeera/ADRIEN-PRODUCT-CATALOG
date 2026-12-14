#!/usr/bin/env python3
"""
Generate the three production GLB models for the Adrien Gagnon 3D studio.

Everything is built procedurally from real geometry — no placeholders, no
external downloads — so the assets are licensed cleanly (they are ours) and the
whole pipeline is reproducible:

    python3 scripts/generate-models.py

Outputs (glTF 2.0 binary, PBR materials, mobile-sized):
    assets/models/knee-joint.glb
    assets/models/gojoint-bottle.glb
    assets/models/energex-bottle.glb

The knee model is an ILLUSTRATIVE educational visualisation, not a medical
device or a validated anatomical simulation. The bottle models carry only the
label artwork supplied by the owner; no claims are invented.
"""

import json
import os
import struct
import sys

import numpy as np
import trimesh
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "models")
os.makedirs(OUT, exist_ok=True)


# --------------------------------------------------------------------------
# colour helpers
# --------------------------------------------------------------------------

def rgba(hexstr, alpha=255):
    hexstr = hexstr.lstrip("#")
    return [int(hexstr[i:i + 2], 16) for i in (0, 2, 4)] + [alpha]


BONE = "#F2EAD8"
BONE_DARK = "#E4D8C0"
CARTILAGE = "#7FC9D8"
MENISCUS = "#4FA8BC"
LIGAMENT = "#C9D9C2"
TENDON = "#E8D3A9"
SYNOVIUM = "#BFE3EC"


def paint(mesh, colour, alpha=255, metallic=0.0, roughness=0.85):
    """Vertex colours alone are ignored by most glTF viewers, and the exporter
    does not write COLOR_0 — so every part also needs a real PBR material."""
    mesh.visual = trimesh.visual.ColorVisuals(
        mesh=mesh, face_colors=np.tile(rgba(colour, alpha), (len(mesh.faces), 1))
    )
    tint = np.array(rgba(colour, alpha), dtype=float) / 255.0
    mesh.visual.material = trimesh.visual.material.PBRMaterial(
        name=f"m_{hex_colour(colour)}",
        baseColorFactor=[float(tint[0]), float(tint[1]), float(tint[2]), float(tint[3])],
        metallicFactor=metallic,
        roughnessFactor=roughness,
        alphaMode="BLEND" if alpha < 255 else "OPAQUE",
        doubleSided=False,
    )
    return mesh


def hex_colour(colour):
    return colour.lstrip("#").lower()


def shade(mesh, colour, alpha=255, roughness=0.85):
    """Colour a part with a *baked texture* instead of a flat base colour.

    The studio environment map in model-viewer turns a plain white/ivory
    material into a blown-out white cylinder, while the label keeps its
    contrast — the bottle reads as empty. Baking the colour into a small
    texture keeps the render stable under any lighting, and costs ~2 KB.
    """
    rgb = rgba(colour, alpha)[:3]
    canvas = Image.new("RGB", (16, 16), tuple(rgb))
    mesh.visual = trimesh.visual.TextureVisuals(
        uv=np.zeros((len(mesh.vertices), 2)),
        material=trimesh.visual.material.PBRMaterial(
            name=f"m_{hex_colour(colour)}",
            baseColorTexture=canvas,
            baseColorFactor=[1.0, 1.0, 1.0, 1.0],
            metallicFactor=0.0,
            roughnessFactor=roughness,
            doubleSided=False,
        ),
    )
    return mesh


# --------------------------------------------------------------------------
# 4A — anatomical knee joint (procedural, recognisable structures)
# --------------------------------------------------------------------------

def capsule_between(a, b, radius, sections=24):
    """A smooth tube from point a to point b — used for ligaments/tendons."""
    a = np.asarray(a, dtype=float)
    b = np.asarray(b, dtype=float)
    vec = b - a
    length = float(np.linalg.norm(vec))
    cyl = trimesh.creation.cylinder(radius=radius, height=length, sections=sections)
    # cylinder is built along +Z, centred at the origin
    z = np.array([0.0, 0.0, 1.0])
    axis = np.cross(z, vec / length)
    if np.linalg.norm(axis) < 1e-8:
        rot = np.eye(4)
    else:
        angle = np.arccos(np.clip(np.dot(z, vec / length), -1, 1))
        rot = trimesh.transformations.rotation_matrix(angle, axis / np.linalg.norm(axis))
    cyl.apply_transform(rot)
    cyl.apply_translation(a + vec / 2.0)
    # rounded ends so ligaments do not look like cut pipes
    for end, pt in (("a", a), ("b", b)):
        cap = trimesh.creation.icosphere(subdivisions=2, radius=radius)
        cap.apply_translation(pt)
        cyl = trimesh.util.concatenate([cyl, cap]) if end else cyl
    return cyl


def build_knee():
    parts = []

    # --- distal femur: shaft + two condyles -------------------------------
    shaft = trimesh.creation.cylinder(radius=0.030, height=0.16, sections=40)
    shaft.apply_translation([0, 0, 0.20])
    parts.append(paint(shaft, BONE))

    for side in (-1, 1):
        condyle = trimesh.creation.uv_sphere(radius=1.0, count=[32, 24])
        condyle.apply_scale([0.034, 0.048, 0.038])
        condyle.apply_translation([side * 0.030, 0.0, 0.127])
        parts.append(paint(condyle, BONE))
        # articular cartilage shell over each condyle
        cart = trimesh.creation.uv_sphere(radius=1.0, count=[28, 20])
        cart.apply_scale([0.0365, 0.0505, 0.0405])
        cart.apply_translation([side * 0.030, 0.0, 0.127])
        cart = cart.difference(trimesh.creation.uv_sphere(radius=1.0, count=[20, 16]).apply_scale(
            [0.0330, 0.0470, 0.0370]).apply_translation([side * 0.030, 0.0, 0.127]))
        parts.append(paint(cart, CARTILAGE))

    # --- proximal tibia: plateau + shaft ---------------------------------
    plateau = trimesh.creation.cylinder(radius=0.046, height=0.022, sections=44)
    plateau.apply_translation([0, 0, 0.068])
    parts.append(paint(plateau, BONE))
    plateau_cart = trimesh.creation.cylinder(radius=0.044, height=0.006, sections=44)
    plateau_cart.apply_translation([0, 0, 0.080])
    parts.append(paint(plateau_cart, CARTILAGE))

    tibia_shaft = trimesh.creation.cylinder(radius=0.026, height=0.13, sections=36)
    tibia_shaft.apply_translation([0, 0, 0.0])
    parts.append(paint(tibia_shaft, BONE))

    # --- fibula head ------------------------------------------------------
    fibula = trimesh.creation.cylinder(radius=0.010, height=0.10, sections=24)
    fibula.apply_translation([0.046, 0.010, 0.008])
    fibula_head = trimesh.creation.icosphere(subdivisions=2, radius=0.014)
    fibula_head.apply_translation([0.046, 0.010, 0.062])
    parts.extend([paint(fibula, BONE_DARK), paint(fibula_head, BONE_DARK)])

    # --- patella ----------------------------------------------------------
    patella = trimesh.creation.icosphere(subdivisions=3, radius=1.0)
    patella.apply_scale([0.026, 0.014, 0.030])
    patella.apply_translation([0, -0.052, 0.118])
    parts.append(paint(patella, BONE))

    # --- menisci (medial + lateral, rings on the plateau) ----------------
    for side in (-1, 1):
        ring = trimesh.creation.annulus(r_min=0.022, r_max=0.052, height=0.009, sections=64)
        ring.apply_scale([1.0, 0.70, 1.0])
        ring.apply_translation([side * 0.026, 0.0, 0.0855])
        parts.append(paint(ring, MENISCUS))

    # --- cruciate + collateral ligaments ---------------------------------
    acl = capsule_between([-0.014, -0.030, 0.075], [0.016, 0.026, 0.150], 0.0045)
    pcl = capsule_between([0.014, 0.026, 0.075], [-0.016, -0.026, 0.150], 0.0045)
    mcl = capsule_between([-0.050, 0.0, 0.070], [-0.044, 0.0, 0.140], 0.004)
    lcl = capsule_between([0.058, 0.012, 0.062], [0.050, 0.006, 0.132], 0.0035)
    for lig in (acl, pcl, mcl, lcl):
        parts.append(paint(lig, LIGAMENT))

    # --- patellar tendon --------------------------------------------------
    tendon = capsule_between([0, -0.056, 0.098], [0, -0.040, 0.030], 0.006)
    parts.append(paint(tendon, TENDON))

    # --- synovial capsule (subtle, translucent) --------------------------
    capsule = trimesh.creation.uv_sphere(radius=1.0, count=[36, 26])
    capsule.apply_scale([0.082, 0.070, 0.052])
    capsule.apply_translation([0, -0.004, 0.100])
    capsule.visual = trimesh.visual.ColorVisuals(
        mesh=capsule, face_colors=np.tile(rgba(SYNOVIUM, 38), (len(capsule.faces), 1))
    )

    knee = trimesh.util.concatenate(parts)
    knee = trimesh.util.concatenate([knee, capsule])

    # Centre on the joint line and scale to a 0.30 m tall display model.
    knee.apply_translation(-np.array([0, 0, 0.14]))
    extents = knee.extents
    scale = 0.30 / float(max(extents))
    knee.apply_scale(scale)

    knee.apply_transform(trimesh.transformations.rotation_matrix(np.radians(-90), [1, 0, 0]))
    knee.apply_transform(trimesh.transformations.rotation_matrix(np.radians(18), [0, 0, 1]))

    # Clean up: merge vertices, smooth normals, drop degenerate faces.
    knee.merge_vertices()
    knee.update_faces(knee.nondegenerate_faces())
    knee.fix_normals()

    # The knee is a single geometry, so keep the palette in material groups
    # rather than one flat material: split the faces by their painted colour
    # and re-add them as separate scene nodes sharing one transform.
    face_colours = knee.visual.face_colors.copy()
    groups = {}
    for f_index, fc in enumerate(face_colours):
        key = tuple(int(c) for c in fc)
        groups.setdefault(key, []).append(f_index)

    scene = trimesh.Scene()
    for key, face_ids in groups.items():
        part = knee.submesh([face_ids], append=True) if hasattr(knee, "submesh") else None
        if part is None or len(part.faces) == 0:
            continue
        part = trimesh.Trimesh(vertices=knee.vertices.copy(), faces=knee.faces[face_ids].copy(), process=False)
        part.merge_vertices()
        part.fix_normals()
        colour = "#%02x%02x%02x" % key[:3]
        alpha = key[3] if len(key) > 3 else 255
        part = paint(part, colour, alpha=alpha,
                     roughness=0.35 if key[:3] == rgba(SYNOVIUM)[:3] else 0.62)
        scene.add_geometry(part, geom_name=f"knee-{hex_colour(colour)}-{len(part.faces)}")
    return scene


# --------------------------------------------------------------------------
# 4B / 4C — bottle builder (lathe profile + cylindrical label)
# --------------------------------------------------------------------------

def lathe_profile(height, radius, neck_ratio=0.62, shoulder=0.72):
    """Half-profile (r, z) for a bottle: base fillet, body, shoulder, neck."""
    h = height
    r = radius
    pts = [(0.0, 0.0)]
    # rounded base
    for i in range(1, 5):
        a = (np.pi / 2) * (i / 4.0)
        pts.append((r * 0.92 * np.sin(a) + r * 0.08, r * 0.10 * (1 - np.cos(a))))
    pts.append((r, h * 0.03))
    pts.append((r, h * shoulder))
    # shoulder curve
    for i in range(1, 6):
        t = i / 5.0
        zz = h * (shoulder + (neck_ratio - shoulder) * t * 0.55)
        rr = r - (r - r * neck_ratio) * (t ** 0.85)
        pts.append((rr, zz))
    neck_r = r * neck_ratio
    pts.append((neck_r, h * (neck_ratio + 0.02)))
    pts.append((neck_r, h * 0.93))
    return np.array(pts)


def build_cap(height, radius, ribs=18):
    cap_h = height * 0.09
    cap = trimesh.creation.cylinder(radius=radius * 0.70, height=cap_h, sections=48)
    cap.apply_translation([0, 0, height * 0.93 + cap_h / 2])
    ribs_mesh = [cap]
    for i in range(ribs):
        a = 2 * np.pi * i / ribs
        rib = trimesh.creation.box(extents=[radius * 0.035, radius * 0.035, cap_h * 0.86])
        rib.apply_translation([np.cos(a) * radius * 0.70, np.sin(a) * radius * 0.70, height * 0.93 + cap_h / 2])
        ribs_mesh.append(rib)
    rims = trimesh.creation.cylinder(radius=radius * 0.71, height=cap_h * 0.16, sections=48)
    rims.apply_translation([0, 0, height * 0.93 + cap_h * 0.08])
    ribs_mesh.append(rims)
    return trimesh.util.concatenate(ribs_mesh)


def build_bottle(height, radius, label_image, label_start=0.20, label_end=0.66,
                 cap_colour="#F4F2EC", glass_colour="#F7F5EF", name="bottle",
                 label_spin=0.0):
    body = trimesh.creation.revolve(lathe_profile(height, radius), sections=64)
    body.merge_vertices()
    body.fix_normals()

    cap = build_cap(height, radius)
    cap = shade(cap, cap_colour)

    # --- cylindrical label: a slightly larger open-ended shell ----------
    label_h = height * (label_end - label_start)
    label = trimesh.creation.cylinder(radius=radius * 1.055, height=label_h, sections=128, cap=False)
    label.apply_translation([0, 0, height * (label_start + label_end) / 2])

    # UVs: u wraps once around the circumference, v maps the label height.
    uv = []
    verts = label.vertices
    zs = verts[:, 2]
    z_min, z_max = zs.min(), zs.max()
    angles = np.arctan2(verts[:, 1], verts[:, 0])
    # The lathe's +Y maps to screen-right for a camera on +Z, so u runs against
    # the angle; glTF samples v downward from the top-left, so v grows with the
    # lathe's z (trimesh flips V on both import and export, so it cancels out).
    u = (angles + np.pi) / (2 * np.pi)
    v = (zs - z_min) / max(z_max - z_min, 1e-9)
    uv = np.column_stack([u, v]).astype(np.float64)

    # The right-hand seam column needs u = 1.0 rather than 0.0 to avoid a
    # backwards texture wrap on the last quad.
    # the duplicate seam vertices must take u = 1.0, otherwise the last quad
    # samples the whole label backwards
    uv[np.isclose(u, 0.0, atol=1e-6)] = [1.0, 0.0]

    # Body keeps a plain material; the label shell carries the artwork.
    body = shade(body, glass_colour)

    image = Image.open(label_image).convert("RGB")
    # Flat, non-metallic label: a glossy label picks up the studio environment
    # map and turns the artwork into a white glare under model-viewer's IBL.
    material = trimesh.visual.material.PBRMaterial(
        name="label",
        baseColorTexture=image,
        metallicFactor=0.0,
        roughnessFactor=0.96,
        doubleSided=False,
    )
    label.visual = trimesh.visual.TextureVisuals(uv=uv, material=material)

    scene = trimesh.Scene()
    scene.add_geometry(body, geom_name=f"{name}-body")
    scene.add_geometry(label, geom_name=f"{name}-label")
    scene.add_geometry(cap, geom_name=f"{name}-cap")

    # Turn the artwork so the product name faces the studio camera (azimuth 0).
    if label_spin:
        label.apply_transform(trimesh.transformations.rotation_matrix(
            np.radians(label_spin), [0, 0, 1]))

    # glTF / model-viewer / AR are Y-up. The lathe profile above is built
    # Z-up, so rotate the whole scene into glTF space — otherwise the bottle
    # arrives lying on its side (this is geometry, not a calibration guess).
    scene.apply_transform(trimesh.transformations.rotation_matrix(np.radians(-90), [1, 0, 0]))
    return scene


# --------------------------------------------------------------------------
# validation + export
# --------------------------------------------------------------------------

def validate(path, name, max_bytes=5 * 1024 * 1024):
    size = os.path.getsize(path)
    with open(path, "rb") as f:
        head = f.read(12)
    if head[:4] != b"glTF":
        raise SystemExit(f"{name}: not a GLB (magic={head[:4]!r})")
    version, length = struct.unpack("<II", head[4:12])
    if version != 2:
        raise SystemExit(f"{name}: glTF version {version} != 2")
    if length != size:
        raise SystemExit(f"{name}: header length {length} != file size {size}")
    if size > max_bytes:
        raise SystemExit(f"{name}: {size/1e6:.2f} MB exceeds the 5 MB budget")
    print(f"  {name:<22} {size/1024:8.1f} KB  glTF v{version}  OK")
    return size


def scene_stats(scene_or_mesh):
    if isinstance(scene_or_mesh, trimesh.Scene):
        geom = scene_or_mesh.to_mesh()
    else:
        geom = scene_or_mesh
    b = geom.bounds
    return {
        "bounds": b.round(4).tolist(),
        "centre": ((b[0] + b[1]) / 2).round(4).tolist(),
        "extents": (b[1] - b[0]).round(4).tolist(),
        "triangles": int(len(geom.faces)),
    }


def main():
    print("Building knee-joint.glb …")
    knee = build_knee()
    knee_path = os.path.join(OUT, "knee-joint.glb")
    knee.export(knee_path)
    print(" ", scene_stats(knee))

    print("Building gojoint-bottle.glb …")
    go = build_bottle(
        height=0.19, radius=0.036,
        label_image=os.path.join(OUT, "label-gojoint.jpg"),
        label_start=0.22, label_end=0.68,
        cap_colour="#FAFAF7", glass_colour="#F6F4EE", name="gojoint",
        label_spin=-150.0,
    )
    go_path = os.path.join(OUT, "gojoint-bottle.glb")
    go.export(go_path)
    print(" ", scene_stats(go))

    print("Building energex-bottle.glb …")
    en = build_bottle(
        height=0.11, radius=0.028,
        label_image=os.path.join(OUT, "label-energex.jpg"),
        label_start=0.16, label_end=0.72,
        cap_colour="#12362B", glass_colour="#143B30", name="energex",
        label_spin=-120.0,
    )
    en_path = os.path.join(OUT, "energex-bottle.glb")
    en.export(en_path)
    print(" ", scene_stats(en))

    print("\nValidating …")
    total = 0
    for path, name in ((knee_path, "knee-joint.glb"), (go_path, "gojoint-bottle.glb"), (en_path, "energex-bottle.glb")):
        total += validate(path, name)
    print(f"  total {total/1024:.1f} KB")


if __name__ == "__main__":
    sys.exit(main())
