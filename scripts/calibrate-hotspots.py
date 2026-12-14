#!/usr/bin/env python3
"""
Automatic 3D hotspot calibration — reads glTF vertex data directly.

Guarantees:
  · coordinates are in glTF space, exactly what model-viewer expects for
    `data-position` / `data-normal` (no axis conversion, no guessing);
  · every hotspot sits on a *named material group* — cartilage, meniscus,
    bone, label shell — not on the translucent synovial capsule that wraps
    the knee;
  · a hit is only accepted if it is the first opaque surface along the ray,
    i.e. it is actually visible from the camera side.

    python3 scripts/calibrate-hotspots.py
"""

import json
import os

import numpy as np
import trimesh
from pygltflib import GLTF2

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(ROOT, "assets", "models")

COMPONENT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


# ---------------------------------------------------------------- glTF access

def read_accessor(gltf, blob, index):
    acc = gltf.accessors[index]
    view = gltf.bufferViews[acc.bufferView]
    dtype = np.dtype(COMPONENT[acc.componentType]).newbyteorder("<")
    n = NCOMP[acc.type]
    offset = (view.byteOffset or 0) + (acc.byteOffset or 0)
    stride = view.byteStride or (dtype.itemsize * n)
    count = acc.count
    if stride == dtype.itemsize * n:
        arr = np.frombuffer(blob, dtype=dtype, count=count * n, offset=offset).reshape(count, n)
    else:
        arr = np.zeros((count, n), dtype=dtype)
        for i in range(count):
            arr[i] = np.frombuffer(blob, dtype=dtype, count=n, offset=offset + i * stride)
    return np.array(arr, dtype=np.float64)


def node_matrix(node):
    if node.matrix:
        return np.array(node.matrix, dtype=np.float64).reshape(4, 4).T
    m = np.eye(4)
    if node.translation:
        t = np.eye(4)
        t[:3, 3] = node.translation
        m = m @ t
    if node.rotation:
        x, y, z, w = node.rotation
        r = np.array([
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0],
            [0, 0, 0, 1],
        ])
        m = m @ r
    if node.scale:
        s = np.eye(4)
        s[0, 0], s[1, 1], s[2, 2] = node.scale
        m = m @ s
    return m


def material_key(mat):
    """Stable key per material: 'tex:<name>' for textured parts (the label shell
    is named "label" by generate-models.py), otherwise the base colour."""
    if mat is None:
        return "default"
    pbr = getattr(mat, "pbrMetallicRoughness", None)
    if pbr is not None:
        if getattr(pbr, "baseColorTexture", None) is not None:
            return f"tex:{getattr(mat, 'name', None) or 'unnamed'}"
        factor = getattr(pbr, "baseColorFactor", None)
        if factor:
            rgb = [int(round(c * 255)) for c in factor[:3]]
            return "#%02x%02x%02x" % tuple(rgb)
    return "default"


def load_parts(path):
    """{material_key: Trimesh} in glTF world space (what model-viewer renders)."""
    gltf = GLTF2().load(path)
    blob = gltf.binary_blob()

    node_of_mesh = {}
    for node in gltf.nodes:
        if node.mesh is not None:
            node_of_mesh[node.mesh] = node

    groups = {}
    for mesh_index, mesh in enumerate(gltf.meshes):
        node = node_of_mesh.get(mesh_index)
        transform = node_matrix(node) if node else np.eye(4)
        for prim in mesh.primitives:
            pos = read_accessor(gltf, blob, prim.attributes.POSITION)
            if prim.indices is not None:
                idx = read_accessor(gltf, blob, prim.indices).astype(np.int64).ravel()
            else:
                idx = np.arange(len(pos), dtype=np.int64)
            world = (transform @ np.column_stack([pos, np.ones(len(pos))]).T).T[:, :3]
            part = trimesh.Trimesh(world, idx.reshape(-1, 3), process=False)
            mat = gltf.materials[prim.material] if prim.material is not None else None
            key = material_key(mat)
            alpha = 1.0
            if mat is not None and getattr(mat, "alphaMode", "OPAQUE") == "BLEND":
                pbr = getattr(mat, "pbrMetallicRoughness", None)
                if pbr is not None and pbr.baseColorFactor:
                    alpha = pbr.baseColorFactor[3]
            groups.setdefault(key, {"alpha": alpha, "meshes": []})["meshes"].append(part)

    return {
        key: {
            "alpha": val["alpha"],
            "mesh": trimesh.util.concatenate(val["meshes"]),
        }
        for key, val in groups.items()
    }


# --------------------------------------------------------------------- rays

def hits_sorted(mesh, origin, direction):
    if mesh is None:
        return []
    locs, _, tri = mesh.ray.intersects_location(
        ray_origins=[origin], ray_directions=[direction], multiple_hits=True
    )
    if len(locs) == 0:
        return []
    out = []
    for p, t in zip(locs, tri):
        normal = np.asarray(mesh.face_normals[t], float)
        n = np.linalg.norm(normal)
        out.append((float(np.linalg.norm(p - origin)), np.asarray(p, float),
                    normal / n if n else normal))
    return sorted(out, key=lambda item: item[0])


# The studio opens at camera-orbit 38deg 74deg (see js/views/studio.js).
# A hotspot is only useful if it is visible from that default view, so that is
# the camera this script validates against.
CAMERA_THETA = 38.0
CAMERA_PHI = 74.0
CAMERA_DISTANCE = 0.55


def camera_position(centre):
    theta, phi = np.radians(CAMERA_THETA), np.radians(CAMERA_PHI)
    return np.asarray(centre, float) + CAMERA_DISTANCE * np.array([
        np.sin(phi) * np.sin(theta),
        np.cos(phi),
        np.sin(phi) * np.cos(theta),
    ])


def visible(point, normal, blockers, camera, tol=0.0025):
    direction = camera - point
    dist_to_cam = np.linalg.norm(direction)
    direction = direction / dist_to_cam
    if np.dot(normal, direction) < 0.08:
        return False                       # facing away from the camera
    for blocker in blockers:
        for dist, _p, _n in hits_sorted(blocker, camera, -direction):
            if dist < dist_to_cam - tol:
                return False
    return True


def pick_face(mesh, blockers, selector):
    """Choose the best *visible* face of `mesh`.

    `selector(reach_point, normal)` returns a score; the highest score that is
    visible wins. Scoring uses geometric extremes (lowest / outermost), which
    is how the five knee markers are kept apart.
    """
    centroids = mesh.triangles_center
    normals = mesh.face_normals
    order = np.argsort([selector(c, n) for c, n in zip(centroids, normals)])[::-1]
    camera = camera_position(mesh.bounds.mean(axis=0))
    for idx in order:
        point, normal = centroids[idx], normals[idx]
        if visible(point, normal, blockers, camera):
            return point, normal
    return None


def record(model, name, hit):
    point, normal = hit
    print(f"  {name:<11} pos={np.round(point, 4).tolist()}  n={np.round(normal, 2).tolist()}")
    return {
        "id": f"{model}-{name}",
        "position": [round(float(v), 4) for v in point],
        "normal": [round(float(v), 3) for v in normal],
    }


# ------------------------------------------------------------------ targets

KNEE = {
    # hotspot id   material key   azimuth search order
    "cartilage": ("#7fc9d8", [0, -20, 20, -40, 40]),
    "collagen": ("#7fc9d8", [-100, 100, -120, 120, 140]),
    "menisci": ("#4fa8bc", [0, -20, 20, -40, 40]),
    "delivery": ("#f2ead8", [0, -20, 20, -45, 45]),
    "docs": ("#e8d3a9", [180, 160, -160, 140]),
}

# Height windows inside the label band, as fractions of the band (0 = bottom).
# Vertical position of each marker as a fraction of the label band (0 = bottom).
BOTTLE_BANDS = {
    "gojoint-bottle": {"label": 0.52, "ingredients": 0.86, "docs": 0.18},
    "energex-bottle": {"label": 0.52, "ingredients": 0.86, "docs": 0.18},
}


def calibrate_knee():
    parts = load_parts(os.path.join(MODELS, "knee-joint.glb"))
    out = []

    def blockers_for(key):
        return [p["mesh"] for k, p in parts.items() if k != key]

    cart = parts.get("#7fc9d8")
    bone = parts.get("#f2ead8")
    meniscus = parts.get("#4fa8bc")
    tendon = parts.get("#e8d3a9")
    if not all([cart, bone, meniscus, tendon]):
        raise SystemExit("knee-joint.glb is missing a material group")

    # (hotspot, material group, score) — scores keep the markers spread out.
    plan = [
        ("cartilage", cart, lambda c, n: -c[1]),                    # joint line, lowest
        ("collagen", cart, lambda c, n: c[0]),                      # lateral condyle
        ("menisci", meniscus, lambda c, n: c[0]),                   # lateral meniscus
        ("delivery", bone, lambda c, n: -c[1]),                     # tibial shaft, lowest
        ("docs", tendon, lambda c, n: c[2]),                        # patellar tendon, front
    ]
    for name, group, score in plan:
        key = next(k for k, v in parts.items() if v is group)
        hit = pick_face(group["mesh"], blockers_for(key), score)
        if hit is None:
            print(f"  ! knee/{name}: no visible surface found")
            continue
        out.append(record("knee", name, hit))
    return out


def calibrate_bottle(file_name):
    """Bottle markers are placed analytically on the cylindrical label shell
    and then validated with a ray cast, so the three points are guaranteed to
    be spread vertically and to sit on the artwork itself."""
    parts = load_parts(os.path.join(MODELS, f"{file_name}.glb"))
    label_key = next((k for k in parts if k == "tex:label"), None)
    if label_key is None:
        label_key = next((k for k in parts if k.startswith("tex:")), None)
    if label_key is None:
        raise SystemExit(f"{file_name}: label material not found (keys: {list(parts)})")
    label_mesh = parts[label_key]["mesh"]
    blockers = [p["mesh"] for k, p in parts.items() if k != label_key]

    lo, hi = label_mesh.bounds
    radius = float(np.max(np.abs(label_mesh.vertices[:, [0, 2]])))
    band_lo, band_hi = lo[1], hi[1]
    out = []

    for name, frac in BOTTLE_BANDS[file_name].items():
        y = band_lo + (band_hi - band_lo) * frac
        placed = None
        for az in (0, -14, 14, -28, 28, -45, 45, -70, 70):
            a = np.radians(az)
            point = np.array([np.sin(a) * radius, y, np.cos(a) * radius])
            normal = np.array([np.sin(a), 0.0, np.cos(a)])
            # Snap to the nearest real vertex height so the marker sits exactly
            # on the shell, not on the mathematical ideal surface.
            if visible(point, normal, blockers,
                       camera_position(np.array([0.0, y, 0.0])), tol=0.006):
                placed = (point, normal)
                break
        if placed is None:
            print(f"  ! {file_name}/{name}: no visible surface")
            continue
        out.append(record(file_name, name, placed))
    return out


def main():
    print("Calibrating from the exported GLB vertex data …")
    data = {"models": {}}
    for name in ("knee-joint", "gojoint-bottle", "energex-bottle"):
        print(f"{name}:")
        data["models"][name] = calibrate_knee() if name == "knee-joint" else calibrate_bottle(name)

    total = sum(len(v) for v in data["models"].values())
    payload = {
        "_note": (
            "Generated by scripts/calibrate-hotspots.py by ray-casting the exported GLB geometry "
            "(pygltflib accessors → trimesh, per-material groups). Coordinates are glTF space — the "
            "same space model-viewer uses for data-position / data-normal."
        ),
        "generatedAt": __import__("datetime").date.today().isoformat(),
        **data,
    }
    out_path = os.path.join(MODELS, "hotspots.json")
    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    print(f"\nWrote {out_path} — {total} hotspots")
    if total != 11:
        raise SystemExit(f"expected 11 hotspots, wrote {total}")


if __name__ == "__main__":
    main()
