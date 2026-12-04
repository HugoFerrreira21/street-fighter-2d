"""
Blender 5.3.0 generator for Apollo Studio (Charlotte / Apollon sunlit terrace stage).
Exports:
  - assets_src/stages/apollo_studio_raw.glb
  - public/assets/stages/apollo_studio.webp (960x540 thumbnail)

Contracts:
  - glTF Y-up in meters (Blender X,Y,Z -> glTF X,Z,-Y)
  - StageFloor top surface strictly at Y_gltf = 0.0 (Z_bl = 0.0), X in [-18, +18]
  - Unobstructed combat corridor Z_gltf in [-1.5, +1.5] above Y_gltf = 0.01
  - glTF-compatible sunset sky & translucent light shafts (NO Cycles volume nodes)
  - Total triangle count strictly in [15000, 35000]
"""

import math
import os
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
RAW_GLB = os.path.join(PROJECT_DIR, "assets_src", "stages", "apollo_studio_raw.glb")
OUT_WEBP = os.path.join(PROJECT_DIR, "public", "assets", "stages", "apollo_studio.webp")

os.makedirs(os.path.dirname(RAW_GLB), exist_ok=True)
os.makedirs(os.path.dirname(OUT_WEBP), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(
    name,
    base_rgba,
    emissive_rgb=(0.0, 0.0, 0.0),
    emissive_strength=0.0,
    metallic=0.1,
    roughness=0.4,
    alpha=1.0,
):
    mat = bpy.data.materials.new(name)
    if not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = base_rgba
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Alpha"].default_value = alpha
    if "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (
            emissive_rgb[0],
            emissive_rgb[1],
            emissive_rgb[2],
            1.0,
        )
        bsdf.inputs["Emission Strength"].default_value = emissive_strength

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    if alpha < 0.99 and hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    return mat


# Ivory/cream marble kept <= 0.76 with Emission 0 so UnrealBloomPass(threshold=0.88) never washes it out
MAT_MARBLE = make_mat("AS_MarbleTerrace", (0.72, 0.66, 0.58, 1.0), metallic=0.05, roughness=0.22)
MAT_MARBLE_WARM = make_mat("AS_MarbleWarm", (0.64, 0.56, 0.48, 1.0), metallic=0.05, roughness=0.28)
MAT_BRASS = make_mat("AS_PolishedGold", (0.82, 0.64, 0.24, 1.0), metallic=0.88, roughness=0.20)
MAT_MIRROR = make_mat("AS_MirrorPane", (0.92, 0.85, 0.72, 1.0), (0.85, 0.65, 0.35), 0.18, metallic=0.92, roughness=0.10)

MAT_RIM_AMBER = make_mat("AS_AmberRim", (0.98, 0.72, 0.20, 1.0), (0.98, 0.68, 0.16), 1.35, 0.3, 0.2)
MAT_SUN_DISC = make_mat("AS_SunDisc", (1.0, 0.92, 0.62, 1.0), (1.0, 0.86, 0.45), 2.05, 0.0, 0.2)
MAT_SUN_AURA = make_mat("AS_SunAura", (1.0, 0.78, 0.35, 0.26), (1.0, 0.72, 0.28), 1.25, 0.0, 0.2, alpha=0.26)
MAT_SUNBEAM = make_mat("AS_Sunbeam", (1.0, 0.84, 0.45, 0.12), (1.0, 0.78, 0.35), 1.05, 0.0, 0.15, alpha=0.12)

def make_sunset_sky_mats(n_bands=24):
    # Smooth multi-step emissive gradient (glTF-safe, zero texture dependency, bloom-safe above horizon)
    stops = [
        (0.00, (0.98, 0.78, 0.32), (0.98, 0.75, 0.28), 1.06),
        (0.24, (0.96, 0.66, 0.22), (0.95, 0.62, 0.18), 0.94),
        (0.45, (0.86, 0.40, 0.11), (0.84, 0.36, 0.09), 0.86),
        (0.70, (0.58, 0.20, 0.09), (0.55, 0.18, 0.08), 0.78),
        (1.00, (0.28, 0.10, 0.11), (0.25, 0.09, 0.10), 0.70),
    ]

    def lerp3(a, b, t):
        return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)

    def sample_stop(v):
        for idx in range(len(stops) - 1):
            t0, b0, e0, s0 = stops[idx]
            t1, b1, e1, s1 = stops[idx + 1]
            if v <= t1 or idx == len(stops) - 2:
                u = max(0.0, min(1.0, (v - t0) / max(1e-6, t1 - t0)))
                u = u * u * (3.0 - 2.0 * u)
                return lerp3(b0, b1, u), lerp3(e0, e1, u), s0 + (s1 - s0) * u
        _, b, e, s = stops[-1]
        return b, e, s

    mats = []
    for i in range(n_bands):
        v = (i + 0.5) / n_bands
        base_rgb, em_rgb, em_str = sample_stop(v)
        mats.append(
            make_mat(
                f"AS_SkyBand_{i:02d}",
                (base_rgb[0], base_rgb[1], base_rgb[2], 1.0),
                em_rgb,
                em_str,
                metallic=0.0,
                roughness=0.9,
            )
        )
    return mats


SKY_BAND_MATS = make_sunset_sky_mats(24)


def link_mesh(name, bm, mat, smooth=True):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    return obj


def add_box(bm, center, size, rot_euler=(0.0, 0.0, 0.0), bevel=0.0):
    xf = (
        Matrix.Translation(center)
        @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
        @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    )
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=xf)
    if bevel > 0.0:
        verts = ret["verts"]
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect="EDGES")


def add_cone(bm, center, r1, r2, depth, segs=16, rot_euler=(0.0, 0.0, 0.0)):
    xf = Matrix.Translation(center) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs,
        radius1=r1, radius2=r2, depth=depth, matrix=xf
    )


def build_stage_floor():
    bm = bmesh.new()
    nx, ny = 36, 12
    x0, x1 = -18.0, 18.0
    y0, y1 = -4.0, 6.5
    z_top, z_bot = 0.0, -0.25

    top_grid, bot_grid = [], []
    for iy in range(ny + 1):
        vy = y0 + (y1 - y0) * (iy / ny)
        rt, rb = [], []
        for ix in range(nx + 1):
            vx = x0 + (x1 - x0) * (ix / nx)
            rt.append(bm.verts.new((vx, vy, z_top)))
            rb.append(bm.verts.new((vx, vy, z_bot)))
        top_grid.append(rt)
        bot_grid.append(rb)

    for iy in range(ny):
        for ix in range(nx):
            bm.faces.new((top_grid[iy][ix], top_grid[iy][ix + 1], top_grid[iy + 1][ix + 1], top_grid[iy + 1][ix]))
            bm.faces.new((bot_grid[iy][ix], bot_grid[iy + 1][ix], bot_grid[iy + 1][ix + 1], bot_grid[iy][ix + 1]))

    for ix in range(nx):
        bm.faces.new((bot_grid[0][ix], bot_grid[0][ix + 1], top_grid[0][ix + 1], top_grid[0][ix]))
        bm.faces.new((top_grid[ny][ix], top_grid[ny][ix + 1], bot_grid[ny][ix + 1], bot_grid[ny][ix]))
    for iy in range(ny):
        bm.faces.new((top_grid[iy][0], top_grid[iy + 1][0], bot_grid[iy + 1][0], bot_grid[iy][0]))
        bm.faces.new((bot_grid[iy][nx], bot_grid[iy + 1][nx], top_grid[iy + 1][nx], top_grid[iy][nx]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    floor_obj = link_mesh("StageFloor", bm, MAT_MARBLE, smooth=False)
    bpy.ops.object.select_all(action="DESELECT")
    floor_obj.select_set(True)
    bpy.context.view_layer.objects.active = floor_obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Flush radial brass sun-dial rings & strips (strictly Z_bl <= 0.002)
    bm_brass = bmesh.new()
    segs = 48
    for r_in, r_out in ((1.85, 1.97), (3.45, 3.57), (5.35, 5.47)):
        vin, vout = [], []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            vin.append(bm_brass.verts.new((math.cos(a) * r_in, math.sin(a) * r_in * 0.55 - 0.1, 0.002)))
            vout.append(bm_brass.verts.new((math.cos(a) * r_out, math.sin(a) * r_out * 0.55 - 0.1, 0.002)))
        for i in range(segs):
            j = (i + 1) % segs
            bm_brass.faces.new((vin[i], vout[i], vout[j], vin[j]))

    # Playable boundary brass rails & radial rays (Z_bl <= 0.002)
    for sx in (-6.84, 6.84):
        add_box(bm_brass, (sx, 0.6, -0.004), (0.12, 8.8, 0.012))
    add_box(bm_brass, (0.0, -3.45, -0.004), (15.5, 0.12, 0.012))
    for k in range(12):
        ang = math.radians(k * 30.0)
        rx = math.cos(ang) * 2.7
        ry = math.sin(ang) * 1.45 - 0.1
        add_box(bm_brass, (rx, ry, -0.004), (1.7, 0.06, 0.012), rot_euler=(0, 0, ang))

    bmesh.ops.recalc_face_normals(bm_brass, faces=bm_brass.faces)
    link_mesh("Terrace_BrassInlays", bm_brass, MAT_BRASS, smooth=False)


def build_colonnades_and_balustrade():
    bm_marble = bmesh.new()
    bm_gold = bmesh.new()

    col_xs = [-14.5, -11.8, -9.1, -6.4, -3.7, 3.7, 6.4, 9.1, 11.8, 14.5]
    cy = 4.95
    for cx in col_xs:
        # Stepped marble plinth
        add_box(bm_marble, (cx, cy, 0.14), (1.10, 1.10, 0.28), bevel=0.03)
        add_box(bm_marble, (cx, cy, 0.36), (0.88, 0.88, 0.18), bevel=0.02)
        add_cone(bm_gold, (cx, cy, 0.50), 0.40, 0.34, 0.12, segs=18)

        # Fluted shaft (16-seg main column + 8 vertical flutes)
        add_cone(bm_marble, (cx, cy, 2.55), 0.33, 0.28, 4.0, segs=18)
        for f in range(8):
            ang = 2.0 * math.pi * f / 8.0
            fx = cx + math.cos(ang) * 0.295
            fy = cy + math.sin(ang) * 0.295
            add_cone(bm_gold, (fx, fy, 2.55), 0.035, 0.028, 3.75, segs=6)

        # Capital
        add_cone(bm_gold, (cx, cy, 4.62), 0.29, 0.44, 0.22, segs=18)
        add_box(bm_marble, (cx, cy, 4.82), (1.02, 1.02, 0.20), bevel=0.03)

    # Golden entablature beam across colonnade
    add_box(bm_marble, (0.0, cy, 5.15), (31.2, 1.25, 0.50), bevel=0.04)
    add_box(bm_gold, (0.0, cy - 0.62, 5.15), (31.0, 0.08, 0.16), bevel=0.01)
    add_box(bm_marble, (0.0, cy, 5.52), (31.8, 1.45, 0.26), bevel=0.04)

    # Terrace balustrade along Y_bl = 4.65
    add_box(bm_marble, (0.0, 4.65, 0.10), (30.6, 0.45, 0.20), bevel=0.02)
    add_box(bm_marble, (0.0, 4.65, 0.98), (30.6, 0.40, 0.14), bevel=0.02)
    for i in range(29):
        bx = -14.0 + i * 1.0
        if abs(bx) < 0.4:
            continue
        add_cone(bm_marble, (bx, 4.65, 0.55), 0.11, 0.075, 0.72, segs=10)
        add_cone(bm_gold, (bx, 4.65, 0.55), 0.125, 0.125, 0.08, segs=10)

    link_mesh("Apollo_ColonnadeMarble", bm_marble, MAT_MARBLE_WARM, smooth=True)
    link_mesh("Apollo_ColonnadeGold", bm_gold, MAT_BRASS, smooth=True)


def build_synchronized_mirrors():
    bm_frame = bmesh.new()
    bm_pane = bmesh.new()
    bm_rim = bmesh.new()

    mirror_specs = [
        (0.0, 3.85, 0.0, 2.35, 3.95),
        (-2.95, 3.45, 0.24, 1.95, 3.65),
        (2.95, 3.45, -0.24, 1.95, 3.65),
        (-5.75, 2.75, 0.46, 1.75, 3.35),
        (5.75, 2.75, -0.46, 1.75, 3.35),
    ]

    for mx, my, yaw, mw, mh in mirror_specs:
        rot = (0.0, 0.0, yaw)
        # Beveled golden frame & pedestal base (all vertices Y_bl >= 2.15)
        add_box(bm_frame, (mx, my, 0.16), (mw + 0.34, 0.52, 0.32), rot_euler=rot, bevel=0.03)
        add_box(bm_frame, (mx, my, 0.32 + mh * 0.5), (mw + 0.22, 0.24, mh), rot_euler=rot, bevel=0.04)

        fwd = Vector((math.sin(yaw), -math.cos(yaw), 0.0))
        pane_pos = Vector((mx, my, 0.32 + mh * 0.5)) + fwd * 0.11
        add_box(bm_pane, pane_pos, (mw - 0.16, 0.04, mh - 0.26), rot_euler=rot, bevel=0.01)

        # Warm amber rim trim strips on left/right edges
        right = Vector((math.cos(yaw), math.sin(yaw), 0.0))
        for side in (-1.0, 1.0):
            rim_pos = Vector((mx, my, 0.32 + mh * 0.5)) + fwd * 0.12 + right * (side * (mw * 0.5 + 0.04))
            add_box(bm_rim, rim_pos, (0.06, 0.06, mh - 0.10), rot_euler=rot, bevel=0.01)

    link_mesh("Apollo_MirrorFrames", bm_frame, MAT_BRASS, smooth=True)
    link_mesh("Apollo_MirrorPanes", bm_pane, MAT_MIRROR, smooth=False)
    link_mesh("Apollo_MirrorAmberRims", bm_rim, MAT_RIM_AMBER, smooth=True)


def build_solar_sculptures():
    bm_ped = bmesh.new()
    bm_gold = bmesh.new()
    bm_glow = bmesh.new()

    # 2 Solar Lyre sculptures at X = +-8.6, Y_bl = 2.65
    for side in (-1.0, 1.0):
        lx, ly = side * 8.6, 2.65
        add_cone(bm_ped, (lx, ly, 0.55), 0.56, 0.44, 1.10, segs=16)
        add_box(bm_ped, (lx, ly, 1.16), (0.95, 0.95, 0.14), bevel=0.02)

        # Lyre base + curved golden horns
        add_cone(bm_gold, (lx, ly, 1.38), 0.30, 0.18, 0.30, segs=14)
        for s in (-1.0, 1.0):
            for seg in range(8):
                t = seg / 7.0
                hz = 1.50 + t * 1.45
                hx = lx + s * (0.20 + 0.32 * math.sin(t * math.pi * 0.85))
                add_cone(bm_gold, (hx, ly, hz), 0.055, 0.045, 0.24, segs=8, rot_euler=(0, s * -0.25, 0))
        # Crossbar & 5 lyre strings
        add_box(bm_gold, (lx, ly, 2.85), (0.92, 0.08, 0.09), bevel=0.02)
        for st in range(-2, 3):
            add_cone(bm_glow, (lx + st * 0.12, ly, 2.15), 0.015, 0.015, 1.35, segs=6)
        # Solar orb at crown
        bmesh.ops.create_uvsphere(
            bm_glow, u_segments=16, v_segments=10, radius=0.22,
            matrix=Matrix.Translation((lx, ly, 3.12))
        )

    # 2 Solar Wing pedestals at X = +-11.6, Y_bl = 3.10
    for side in (-1.0, 1.0):
        wx, wy = side * 11.6, 3.10
        add_cone(bm_ped, (wx, wy, 0.50), 0.52, 0.42, 1.00, segs=14)
        for feather in range(5):
            ang = side * math.radians(15 + feather * 11)
            fz = 1.45 + feather * 0.32
            fx = wx + side * (0.18 + feather * 0.12)
            add_box(bm_gold, (fx, wy, fz), (0.95 - feather * 0.08, 0.12, 0.18), rot_euler=(0, -ang, 0), bevel=0.02)

    link_mesh("Apollo_Pedestals", bm_ped, MAT_MARBLE_WARM, smooth=True)
    link_mesh("Apollo_SolarSculptures", bm_gold, MAT_BRASS, smooth=True)
    link_mesh("Apollo_SolarOrbs", bm_glow, MAT_RIM_AMBER, smooth=True)


def build_sunset_sky_and_shafts():
    # Curved 24-band smooth-gradient glTF-compatible sunset backdrop at Y_bl = 24.0
    segs = 28
    n_bands = len(SKY_BAND_MATS)
    z_min, z_max = -1.5, 15.0
    dz = (z_max - z_min) / n_bands
    for bi, mat in enumerate(SKY_BAND_MATS):
        z0 = z_min + bi * dz - (0.01 if bi > 0 else 0.0)
        z1 = z_min + (bi + 1) * dz + (0.01 if bi < n_bands - 1 else 0.0)
        bm = bmesh.new()
        row0, row1 = [], []
        for i in range(segs + 1):
            a = math.radians(-55.0 + 110.0 * (i / segs))
            sx = math.sin(a) * 34.0
            sy = 24.0 - (1.0 - math.cos(a)) * 8.0
            row0.append(bm.verts.new((sx, sy, z0)))
            row1.append(bm.verts.new((sx, sy, z1)))
        for i in range(segs):
            bm.faces.new((row0[i], row0[i + 1], row1[i + 1], row1[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        link_mesh(f"Sky_Band_{bi:02d}", bm, mat, smooth=True)

    # Setting Sun disc (Y_bl = 22.5, Z_bl = 4.6) + soft aura ring
    bm_sun = bmesh.new()
    bmesh.ops.create_uvsphere(
        bm_sun, u_segments=32, v_segments=16, radius=3.2,
        matrix=Matrix.Translation((0.0, 22.5, 4.6)) @ Matrix.Diagonal((1.0, 0.25, 1.0, 1.0))
    )
    link_mesh("Apollo_SettingSun", bm_sun, MAT_SUN_DISC, smooth=True)

    bm_aura = bmesh.new()
    asegs = 36
    v_in, v_out = [], []
    for i in range(asegs):
        a = 2.0 * math.pi * i / asegs
        v_in.append(bm_aura.verts.new((math.cos(a) * 3.15, 22.4, 4.6 + math.sin(a) * 3.15)))
        v_out.append(bm_aura.verts.new((math.cos(a) * 4.85, 22.4, 4.6 + math.sin(a) * 4.85)))
    for i in range(asegs):
        j = (i + 1) % asegs
        bm_aura.faces.new((v_in[i], v_out[i], v_out[j], v_in[j]))
    bmesh.ops.recalc_face_normals(bm_aura, faces=bm_aura.faces)
    link_mesh("Apollo_SunAura", bm_aura, MAT_SUN_AURA, smooth=True)

    # 8 long diagonal golden sunbeam cones radiating from behind colonnade (strictly Y_bl >= 6.8, extending past frame top)
    bm_beams = bmesh.new()
    for i in range(8):
        ang_deg = -32.0 + i * 9.2
        rad = math.radians(ang_deg)
        bx = math.sin(rad) * 8.5
        by = 14.5
        bz = 7.8
        rot = Euler((math.radians(24), rad * 0.85, 0), "XYZ").to_matrix().to_4x4()
        xf = Matrix.Translation((bx, by, bz)) @ rot
        bmesh.ops.create_cone(
            bm_beams, cap_ends=False, cap_tris=False, segments=24,
            radius1=0.45, radius2=2.2, depth=22.0, matrix=xf
        )
    link_mesh("Apollo_Sunbeams", bm_beams, MAT_SUNBEAM, smooth=True)


def self_check_before_export():
    total_tris = 0
    floor_obj = bpy.data.objects.get("StageFloor")
    if floor_obj is None:
        raise RuntimeError("Missing StageFloor!")

    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        me = obj.data
        me.calc_loop_triangles()
        total_tris += len(me.loop_triangles)

        mw = obj.matrix_world
        for v in me.vertices:
            wp = mw @ v.co
            if obj.name != "StageFloor":
                if -1.55 <= wp.y <= 1.55 and wp.z > 0.008:
                    raise RuntimeError(
                        f"Corridor obstruction in {obj.name}: {tuple(round(c, 3) for c in wp)}"
                    )

    floor_pts = [floor_obj.matrix_world @ v.co for v in floor_obj.data.vertices]
    min_x = min(p.x for p in floor_pts)
    max_x = max(p.x for p in floor_pts)
    max_z = max(p.z for p in floor_pts)
    if min_x > -17.9 or max_x < 17.9 or abs(max_z) > 0.005:
        raise RuntimeError(f"StageFloor bounds invalid: min_x={min_x}, max_x={max_x}, max_z={max_z}")

    print(f"[ApolloStudio] Self-check OK: total_tris={total_tris}, StageFloor X=[{min_x:.2f},{max_x:.2f}] Z_max={max_z:.4f}")
    if not (15000 <= total_tris <= 35000):
        raise RuntimeError(f"Triangle count {total_tris} out of [15000, 35000]!")


def render_thumbnail():
    scene = bpy.context.scene
    world = bpy.data.worlds.new("AS_World")
    scene.world = world
    if not world.node_tree:
        world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.22, 0.08, 0.03, 1.0)
        bg.inputs["Strength"].default_value = 1.0

    tgt = bpy.data.objects.new("_ThumbTarget", None)
    tgt.location = (0.0, 3.2, 2.0)
    scene.collection.objects.link(tgt)

    def add_light(name, ltype, loc, color, energy, size=5.0):
        ld = bpy.data.lights.new(name, type=ltype)
        ld.color = color
        ld.energy = energy
        if ltype == "AREA":
            ld.size = size
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        scene.collection.objects.link(lo)
        c = lo.constraints.new("TRACK_TO")
        c.target = tgt
        c.track_axis = "TRACK_NEGATIVE_Z"
        c.up_axis = "UP_Y"

    add_light("GoldenSun", "AREA", (0.0, 14.0, 8.0), (1.0, 0.78, 0.38), 1100.0, size=8.0)
    add_light("TerraceFill", "AREA", (0.0, -9.0, 7.5), (1.0, 0.92, 0.80), 820.0, size=7.0)
    add_light("WarmRim_L", "AREA", (-8.0, -3.0, 4.0), (1.0, 0.62, 0.22), 340.0, size=3.0)
    add_light("WarmRim_R", "AREA", (8.0, -3.0, 4.0), (1.0, 0.62, 0.22), 340.0, size=3.0)

    cam_data = bpy.data.cameras.new("ThumbCam")
    cam_data.lens = 36.0
    cam_obj = bpy.data.objects.new("ThumbCam", cam_data)
    cam_obj.location = (0.0, -17.5, 2.75)
    scene.collection.objects.link(cam_obj)

    cam_tgt = bpy.data.objects.new("_CamTarget", None)
    cam_tgt.location = (0.0, 3.4, 2.25)
    scene.collection.objects.link(cam_tgt)
    ct = cam_obj.constraints.new("TRACK_TO")
    ct.target = cam_tgt
    ct.track_axis = "TRACK_NEGATIVE_Z"
    ct.up_axis = "UP_Y"
    scene.camera = cam_obj

    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 24
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x = 960
    scene.render.resolution_y = 540
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 88
    scene.render.filepath = OUT_WEBP

    bpy.ops.render.render(write_still=True)
    print(f"[ApolloStudio] Thumbnail rendered -> {OUT_WEBP}")


def main():
    build_stage_floor()
    build_colonnades_and_balustrade()
    build_synchronized_mirrors()
    build_solar_sculptures()
    build_sunset_sky_and_shafts()

    self_check_before_export()

    bpy.ops.export_scene.gltf(
        filepath=RAW_GLB,
        export_format="GLB",
        export_materials="EXPORT",
        export_yup=True,
        export_apply=True,
        export_extras=True,
        export_lights=False,
        export_cameras=False,
    )
    print(f"[ApolloStudio] Exported raw GLB -> {RAW_GLB}")

    render_thumbnail()


main()
