#!/usr/bin/env python3
"""
GLB → USDZ exporter for iOS AR Quick Look.

model-viewer's `ios-src` must point at a .usdz file. Nothing in the repo
generated one, so this script converts each GLB into a single-file USDZ:

  · geometry is baked (node transforms applied) with trimesh
  · one USD mesh per source material so label textures survive
  · UVs are flipped V (glTF is top-left, USD is bottom-left)
  · the zip is stored uncompressed with 64-byte aligned data offsets,
    which is what AR Quick Look requires

Usage:  python3 scripts/export-usdz.py
"""
import io
import json
import os
import struct
import zipfile
from pathlib import Path

import numpy as np
import trimesh

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "assets" / "models"
NAMES = ["knee-joint", "gojoint-bottle", "energex-bottle"]


# --------------------------------------------------------------------- usda


def _fmt(values, per_line=6):
    values = [f"{v:.6f}" if isinstance(v, (float, np.floating)) else str(int(v)) for v in values]
    lines = []
    for i in range(0, len(values), per_line):
        lines.append("            " + ", ".join(values[i:i + per_line]))
    return ",\n".join(lines)


def mesh_block(name, geom, texture_path, uv):
    v = geom.vertices
    f = geom.faces.flatten()
    counts = np.full(len(geom.faces), 3)
    normals = geom.vertex_normals

    points = _fmt([c for p in v for c in p])
    norms = _fmt([c for n in normals for c in n])
    idx = _fmt(list(f), per_line=18)
    cnt = _fmt(list(counts), per_line=18)

    mat_ref = ""
    material = ""
    if texture_path:
        uv_usd = [(u, 1.0 - t) for (u, t) in uv]
        st = _fmt([c for p in uv_usd for c in p])
        mat_ref = f'            rel material:binding = </Root/Materials/Mat_{name}>\n'
        material = f"""
            def Material "Mat_{name}"
            {{
                token outputs:surface.connect = </Root/Materials/Mat_{name}/Surface.outputs:surface>

                def Shader "Surface"
                {{
                    uniform token info:id = "UsdPreviewSurface"
                    color3f inputs:diffuseColor.connect = </Root/Materials/Mat_{name}/Diffuse.outputs:rgb>
                    float inputs:roughness = 0.55
                    float inputs:metallic = 0.0
                    token outputs:surface
                }}

                def Shader "UVReader"
                {{
                    uniform token info:id = "UsdPrimvarReader_float2"
                    token inputs:varname = "st"
                    float2 outputs:result
                }}

                def Shader "Diffuse"
                {{
                    uniform token info:id = "UsdUVTexture"
                    asset inputs:file = @{texture_path}@
                    float2 inputs:st.connect = </Root/Materials/Mat_{name}/UVReader.outputs:result>
                    token inputs:wrapS = "repeat"
                    token inputs:wrapT = "repeat"
                    float3 outputs:rgb
                }}
            }}
"""
    else:
        material = f"""
            def Material "Mat_{name}"
            {{
                token outputs:surface.connect = </Root/Materials/Mat_{name}/Surface.outputs:surface>

                def Shader "Surface"
                {{
                    uniform token info:id = "UsdPreviewSurface"
                    color3f inputs:diffuseColor = (0.62, 0.64, 0.66)
                    float inputs:roughness = 0.6
                    token outputs:surface
                }}
            }}
"""

    st_attr = ""
    if texture_path:
        st_attr = f"""
                texCoord2f[] primvars:st = (
{_fmt([c for p in uv_usd for c in p])}
                ) (
                    interpolation = "vertex"
                )"""

    return f"""
        def Mesh "{name}"
        {{
{mat_ref}            int[] faceVertexCounts = [
{cnt}
            ]
            int[] faceVertexIndices = [
{idx}
            ]
{st_attr}
            point3f[] points = [
{points}
            ]
            normal3f[] primvars:normals = [
{norms}
            ] (
                interpolation = "vertex"
            )
            uniform token subdivisionScheme = "none"
        }}
""", material


def build_usda(scene, mesh_name):
    parts, materials = [], []
    baked = scene.dump(concatenate=False)

    for i, geom in enumerate(baked):
        if not isinstance(geom, trimesh.Trimesh) or len(geom.faces) == 0:
            continue
        tex = f"texture_{i}.jpg"
        uv = geom.visual.uv if getattr(geom.visual, "uv", None) is not None else None
        has_tex = uv is not None and len(uv) == len(geom.vertices)
        if not has_tex:
            tex = None
        block, mat = mesh_block(f"{mesh_name}_{i}", geom, tex, uv if has_tex else None)
        parts.append(block)
        if mat not in materials:
            materials.append(mat)

    return f"""#usda 1.0
(
    defaultPrim = "Root"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Root"
{{
    def Scope "Materials"
    {{""" + "".join(materials) + """
    }
""" + "".join(parts) + "}\n"


# ------------------------------------------------------------------- zip usdz


def write_usdz(target, files):
    """files = [(arcname, bytes)] — uncompressed, 64-byte aligned payloads.

    zipfile appends its own extra fields, so the padding is solved
    iteratively: build, measure the real data offset, correct, repeat.
    """
    pad = {name: 0 for name, _ in files}
    for _ in range(6):
        with zipfile.ZipFile(target, "w", zipfile.ZIP_STORED) as zf:
            for arcname, data in files:
                info = zipfile.ZipInfo(arcname)
                info.compress_type = zipfile.ZIP_STORED
                info.date_time = (2026, 12, 13, 0, 0, 0)
                info.external_attr = 0o644 << 16
                info.extra = b"\0" * pad[arcname] if pad[arcname] else b""
                zf.writestr(info, data)

        offsets = {}
        with open(target, "rb") as fh:
            with zipfile.ZipFile(target) as zf:
                for info in zf.infolist():
                    fh.seek(info.header_offset)
                    raw = fh.read(30)
                    name_len = struct.unpack("<H", raw[26:28])[0]
                    extra_len = struct.unpack("<H", raw[28:30])[0]
                    offsets[info.filename] = info.header_offset + 30 + name_len + extra_len

        fixed = True
        for arcname in pad:
            miss = offsets[arcname] % 64
            if miss:
                add = (64 - miss) % 64
                if 0 < add < 4:
                    add += 64
                pad[arcname] += add
                fixed = False
        if fixed:
            return


def check_alignment(path):
    bad = []
    with zipfile.ZipFile(path) as zf:
        for info in zf.infolist():
            with open(path, "rb") as fh:
                fh.seek(info.header_offset)
                raw = fh.read(30)
                name_len = struct.unpack("<H", raw[26:28])[0]
                extra_len = struct.unpack("<H", raw[28:30])[0]
                data_start = info.header_offset + 30 + name_len + extra_len
            if data_start % 64 != 0:
                bad.append((info.filename, data_start))
    return bad


# --------------------------------------------------------------------- main


def main():
    report = []
    for name in NAMES:
        glb = MODELS / f"{name}.glb"
        scene = trimesh.load(glb, force="scene")
        usda = build_usda(scene, name)

        files = []
        # Textures must be written out first so we know whether they exist.
        for i, geom in enumerate(scene.dump(concatenate=False)):
            if not isinstance(geom, trimesh.Trimesh):
                continue
            img = getattr(geom.visual, "material", None)
            img = getattr(img, "image", None) if img is not None else None
            uv = getattr(geom.visual, "uv", None)
            if img is None or uv is None:
                continue
            buf = io.BytesIO()
            img.convert("RGB").save(buf, format="JPEG", quality=88)
            files.append((f"texture_{i}.jpg", buf.getvalue()))

        files.insert(0, (f"{name}.usda", usda.encode("utf-8")))

        out = MODELS / f"{name}.usdz"
        write_usdz(out, files)
        bad = check_alignment(out)
        report.append({
            "model": name,
            "usdz": str(out.relative_to(ROOT)),
            "kb": round(out.stat().st_size / 1024, 1),
            "files": len(files),
            "misaligned": bad,
        })
        if bad:
            raise SystemExit(f"alignment failed for {name}: {bad}")
        # sanity: the archive re-opens and contains the usda
        with zipfile.ZipFile(out) as zf:
            assert zf.testzip() is None
            assert f"{name}.usda" in zf.namelist()

    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
