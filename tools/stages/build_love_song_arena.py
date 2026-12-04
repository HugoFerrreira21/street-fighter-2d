"""
Blender 5.3.0 generator for Love Song Arena (Sonya / Aphrodite concert stage).
Exports:
  - assets_src/stages/love_song_arena_raw.glb
  - public/assets/stages/love_song_arena.webp (960x540 thumbnail)

Contracts:
  - glTF Y-up in meters (Blender X,Y,Z -> glTF X,Z,-Y)
  - StageFloor top surface strictly at Y_gltf = 0.0 (Z_bl = 0.0), X in [-18, +18]
  - Unobstructed combat corridor Z_gltf in [-1.5, +1.5] above Y_gltf = 0.01
  - Named anchor Empties: Spot_L, Spot_C, Spot_R
  - Total triangle count strictly in [15000, 35000]
"""

import math
import os
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
RAW_GLB = os.path.join(PROJECT_DIR, "assets_src", "stages", "love_song_arena_raw.glb")
OUT_WEBP = os.path.join(PROJECT_DIR, "public", "assets", "stages", "love_song_arena.webp")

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


# Materials calibrated for UnrealBloomPass(threshold=0.88)
MAT_DECK = make_mat("LSA_StageDeck", (0.045, 0.028, 0.085, 1.0), metallic=0.25, roughness=0.28)
MAT_DECK_INLAY = make_mat("LSA_DeckTrim", (0.14, 0.08, 0.24, 1.0), metallic=0.55, roughness=0.25)
MAT_TRUSS = make_mat("LSA_TrussMetal", (0.14, 0.14, 0.20, 1.0), metallic=0.82, roughness=0.32)
MAT_CABINET = make_mat("LSA_SpeakerCab", (0.05, 0.05, 0.08, 1.0), metallic=0.25, roughness=0.52)
MAT_CONE = make_mat("LSA_WooferCone", (0.12, 0.12, 0.16, 1.0), metallic=0.45, roughness=0.38)
MAT_SCREEN_BG = make_mat("LSA_LedPanel", (0.04, 0.02, 0.09, 1.0), (0.08, 0.02, 0.18), 0.35, 0.15, 0.30)
MAT_CITY_DARK = make_mat("LSA_CityTower", (0.035, 0.03, 0.075, 1.0), metallic=0.2, roughness=0.6)
MAT_CITY_MID = make_mat("LSA_CityTowerMid", (0.055, 0.045, 0.11, 1.0), metallic=0.3, roughness=0.5)

MAT_NEON_PINK = make_mat("LSA_NeonPink", (0.96, 0.35, 0.70, 1.0), (0.96, 0.25, 0.65), 1.65, 0.1, 0.2)
MAT_NEON_CYAN = make_mat("LSA_NeonCyan", (0.22, 0.78, 0.98, 1.0), (0.18, 0.72, 0.98), 1.55, 0.1, 0.2)
MAT_NEON_GOLD = make_mat("LSA_NeonGold", (0.98, 0.78, 0.24, 1.0), (0.98, 0.72, 0.18), 1.45, 0.2, 0.22)
MAT_WIN_WARM = make_mat("LSA_CityWinWarm", (0.85, 0.68, 0.40, 1.0), (0.90, 0.65, 0.30), 0.95, 0.0, 0.3)
MAT_WIN_COOL = make_mat("LSA_CityWinCool", (0.35, 0.72, 0.96, 1.0), (0.30, 0.68, 0.95), 0.95, 0.0, 0.3)

MAT_BEAM_PINK = make_mat("LSA_BeamPink", (0.98, 0.45, 0.78, 0.16), (0.98, 0.35, 0.72), 1.25, 0.0, 0.15, alpha=0.16)
MAT_BEAM_CYAN = make_mat("LSA_BeamCyan", (0.35, 0.85, 0.98, 0.15), (0.25, 0.80, 0.98), 1.20, 0.0, 0.15, alpha=0.15)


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


def join_objects(objs, name, apply_loc=False):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    res = bpy.context.active_object
    res.name = name
    res.data.name = name + "_Mesh"
    bpy.ops.object.transform_apply(location=apply_loc, rotation=True, scale=True)
    return res


def add_box(bm, center, size, bevel=0.0):
    mat = Matrix.Translation(center) @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    if bevel > 0.0:
        verts = ret["verts"]
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect="EDGES")


def add_strut(bm, p0, p1, radius, segs=6):
    v0 = Vector(p0)
    v1 = Vector(p1)
    diff = v1 - v0
    length = diff.length
    if length < 1e-5:
        return
    mid = (v0 + v1) * 0.5
    rot = Vector((0, 0, 1)).rotation_difference(diff.normalized()).to_matrix().to_4x4()
    xform = Matrix.Translation(mid) @ rot
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=radius,
        radius2=radius,
        depth=length,
        matrix=xform,
    )


def build_stage_floor():
    # Primary StageFloor: X in [-18, +18], Y_bl in [-4.0, +6.5], Z_bl in [-0.25, 0.0]
    bm = bmesh.new()
    nx, ny = 36, 12
    x0, x1 = -18.0, 18.0
    y0, y1 = -4.0, 6.5
    z_top, z_bot = 0.0, -0.25

    top_grid = []
    bot_grid = []
    for iy in range(ny + 1):
        vy = y0 + (y1 - y0) * (iy / ny)
        row_t = []
        row_b = []
        for ix in range(nx + 1):
            vx = x0 + (x1 - x0) * (ix / nx)
            row_t.append(bm.verts.new((vx, vy, z_top)))
            row_b.append(bm.verts.new((vx, vy, z_bot)))
        top_grid.append(row_t)
        bot_grid.append(row_b)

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
    floor_obj = link_mesh("StageFloor", bm, MAT_DECK, smooth=False)
    bpy.ops.object.select_all(action="DESELECT")
    floor_obj.select_set(True)
    bpy.context.view_layer.objects.active = floor_obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Flush playable border inlays & footlights strictly Z_bl <= 0.004
    bm_trim = bmesh.new()
    for sx in (-6.84, 6.84):
        add_box(bm_trim, (sx, 1.0, -0.004), (0.14, 9.6, 0.012), bevel=0.002)
    add_box(bm_trim, (0.0, -3.55, -0.004), (16.0, 0.14, 0.012), bevel=0.002)
    add_box(bm_trim, (0.0, 1.55, -0.004), (14.4, 0.12, 0.012), bevel=0.002)

    # Central stage ring inlay (flush Z_bl <= 0.002)
    segs = 48
    r_in, r_out = 2.15, 2.32
    ring_verts_in = []
    ring_verts_out = []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ring_verts_in.append(bm_trim.verts.new((math.cos(a) * r_in, math.sin(a) * r_in * 0.45 + 0.0, 0.002)))
        ring_verts_out.append(bm_trim.verts.new((math.cos(a) * r_out, math.sin(a) * r_out * 0.45 + 0.0, 0.002)))
    for i in range(segs):
        j = (i + 1) % segs
        bm_trim.faces.new((ring_verts_in[i], ring_verts_out[i], ring_verts_out[j], ring_verts_in[j]))

    link_mesh("Deck_NeonInlays", bm_trim, MAT_NEON_PINK, smooth=False)

    # Stage front footlight pods (Z_bl <= 0.004)
    bm_pods = bmesh.new()
    for i in range(-8, 9):
        px = i * 0.9
        add_box(bm_pods, (px, -3.72, -0.012), (0.28, 0.18, 0.032), bevel=0.005)
    link_mesh("Deck_Footlights", bm_pods, MAT_NEON_CYAN, smooth=True)


def build_truss_system():
    bm = bmesh.new()
    # Two vertical lattice towers at X = +-7.8, Y_bl in [2.3, 3.2], Z_bl in [0.0, 6.2]
    for side in (-1.0, 1.0):
        cx = side * 7.8
        cy = 2.75
        hw, hd = 0.42, 0.42
        z_levels = [0.0, 1.25, 2.5, 3.75, 5.0, 6.15]
        corners = [(-hw, -hd), (hw, -hd), (hw, hd), (-hw, hd)]
        for dx, dy in corners:
            add_strut(bm, (cx + dx, cy + dy, 0.0), (cx + dx, cy + dy, 6.15), 0.048, segs=8)
        for zi in range(len(z_levels) - 1):
            z0, z1 = z_levels[zi], z_levels[zi + 1]
            for k in range(4):
                ax, ay = corners[k]
                bx, by = corners[(k + 1) % 4]
                add_strut(bm, (cx + ax, cy + ay, z1), (cx + bx, cy + by, z1), 0.030, segs=6)
                add_strut(bm, (cx + ax, cy + ay, z0), (cx + bx, cy + by, z1), 0.026, segs=6)
        add_box(bm, (cx, cy, 0.14), (1.15, 1.15, 0.28), bevel=0.03)

    # Overhead arched box truss spanning X in [-8.2, +8.2], Y_bl in [2.35, 3.15], Z_bl >= 5.95
    span_steps = 16
    xs = [-8.2 + 16.4 * (i / span_steps) for i in range(span_steps + 1)]

    def arch_z(x):
        t = x / 8.2
        return 6.05 + 0.75 * (1.0 - t * t)

    yc0, yc1 = 2.40, 3.10
    hz = 0.36
    for i in range(span_steps):
        x0, x1 = xs[i], xs[i + 1]
        z0, z1 = arch_z(x0), arch_z(x1)
        pts0 = [(x0, yc0, z0 - hz), (x0, yc1, z0 - hz), (x0, yc1, z0 + hz), (x0, yc0, z0 + hz)]
        pts1 = [(x1, yc0, z1 - hz), (x1, yc1, z1 - hz), (x1, yc1, z1 + hz), (x1, yc0, z1 + hz)]
        for k in range(4):
            add_strut(bm, pts0[k], pts1[k], 0.044, segs=8)
            add_strut(bm, pts0[k], pts1[(k + 1) % 4], 0.024, segs=6)
            add_strut(bm, pts0[k], pts0[(k + 1) % 4], 0.028, segs=6)
    # Final cap ring
    xf = xs[-1]
    zf = arch_z(xf)
    ptsf = [(xf, yc0, zf - hz), (xf, yc1, zf - hz), (xf, yc1, zf + hz), (xf, yc0, zf + hz)]
    for k in range(4):
        add_strut(bm, ptsf[k], ptsf[(k + 1) % 4], 0.028, segs=6)

    link_mesh("Concert_TrussSystem", bm, MAT_TRUSS, smooth=True)


def build_spotlights_and_anchors():
    anchors = [
        ("Spot_L", (-5.2, 2.6, 6.2)),
        ("Spot_C", (0.0, 2.6, 6.6)),
        ("Spot_R", (5.2, 2.6, 6.2)),
    ]
    for name, loc in anchors:
        empty = bpy.data.objects.new(name, None)
        empty.empty_display_type = "PLAIN_AXES"
        empty.empty_display_size = 0.6
        empty.location = loc
        empty["anchor"] = "spotlight"
        bpy.context.scene.collection.objects.link(empty)

    bm_body = bmesh.new()
    bm_lens_pink = bmesh.new()
    bm_lens_cyan = bmesh.new()
    bm_beam_pink = bmesh.new()
    bm_beam_cyan = bmesh.new()

    spot_configs = [
        (-5.6, 2.55, 6.05, 0.25, "pink"),
        (-4.6, 2.55, 6.20, 0.15, "cyan"),
        (-0.7, 2.55, 6.55, -0.08, "pink"),
        (0.7, 2.55, 6.55, 0.08, "cyan"),
        (4.6, 2.55, 6.20, -0.15, "cyan"),
        (5.6, 2.55, 6.05, -0.25, "pink"),
    ]

    for sx, sy, sz, yaw, color_key in spot_configs:
        # Yoke + housing strictly at Y_bl >= 2.15
        add_box(bm_body, (sx, sy, sz + 0.18), (0.36, 0.12, 0.18), bevel=0.02)
        pitch = math.radians(-115)  # aimed down and slightly backward (+Y_bl) so beam stays >= 1.85
        rot = Euler((pitch, 0.0, yaw), "XYZ").to_matrix().to_4x4()
        xf = Matrix.Translation((sx, sy, sz)) @ rot

        bmesh.ops.create_cone(
            bm_body, cap_ends=True, cap_tris=False, segments=18,
            radius1=0.19, radius2=0.14, depth=0.48, matrix=xf
        )
        # Cooling collar rings
        for off in (-0.12, 0.0, 0.12):
            xf_ring = xf @ Matrix.Translation((0, 0, off))
            bmesh.ops.create_cone(
                bm_body, cap_ends=True, cap_tris=False, segments=18,
                radius1=0.205, radius2=0.205, depth=0.04, matrix=xf_ring
            )

        # Emissive lens at front of barrel
        xf_lens = xf @ Matrix.Translation((0, 0, 0.24))
        target_lens = bm_lens_pink if color_key == "pink" else bm_lens_cyan
        bmesh.ops.create_cone(
            target_lens, cap_ends=True, cap_tris=False, segments=16,
            radius1=0.16, radius2=0.16, depth=0.03, matrix=xf_lens
        )

        # Translucent volumetric beam cone (strictly Y_bl >= 1.85!)
        beam_len = 5.4
        xf_beam = xf @ Matrix.Translation((0, 0, 0.25 + beam_len * 0.5))
        target_beam = bm_beam_pink if color_key == "pink" else bm_beam_cyan
        bmesh.ops.create_cone(
            target_beam, cap_ends=False, cap_tris=False, segments=20,
            radius1=0.17, radius2=1.05, depth=beam_len, matrix=xf_beam
        )

    link_mesh("Spot_Housings", bm_body, MAT_TRUSS, smooth=True)
    link_mesh("Spot_LensesPink", bm_lens_pink, MAT_NEON_PINK, smooth=True)
    link_mesh("Spot_LensesCyan", bm_lens_cyan, MAT_NEON_CYAN, smooth=True)
    link_mesh("Spot_BeamsPink", bm_beam_pink, MAT_BEAM_PINK, smooth=True)
    link_mesh("Spot_BeamsCyan", bm_beam_cyan, MAT_BEAM_CYAN, smooth=True)


def build_led_backdrop_and_heart():
    # Riser platform (Y_bl in [3.9, 5.9], Z_bl in [0.0, 0.55])
    bm_riser = bmesh.new()
    add_box(bm_riser, (0.0, 4.9, 0.275), (13.6, 2.0, 0.55), bevel=0.04)
    add_box(bm_riser, (0.0, 4.2, 0.14), (11.2, 0.65, 0.28), bevel=0.03)
    # LED Screen frame
    add_box(bm_riser, (0.0, 5.45, 3.0), (12.8, 0.35, 4.6), bevel=0.06)
    # Flanking side LED wings
    for sx in (-1.0, 1.0):
        add_box(bm_riser, (sx * 7.2, 5.05, 2.75), (1.4, 0.28, 3.9), bevel=0.05)
    link_mesh("Stage_RiserAndFrame", bm_riser, MAT_CABINET, smooth=True)

    # LED screen panel face
    bm_scr = bmesh.new()
    add_box(bm_scr, (0.0, 5.24, 3.0), (12.1, 0.08, 4.0), bevel=0.02)
    link_mesh("Stage_LedScreen", bm_scr, MAT_SCREEN_BG, smooth=False)

    # Giant 3D Glowing Heart Centerpiece (Y_bl = 4.95, Z_bl = 3.15)
    bm_heart = bmesh.new()
    steps = 48
    front_verts = []
    back_verts = []
    y_front, y_back = 4.82, 5.08
    z_center = 3.15
    scale = 0.085
    for i in range(steps):
        t = 2.0 * math.pi * i / steps
        hx = 16.0 * (math.sin(t) ** 3)
        hz = 13.0 * math.cos(t) - 5.0 * math.cos(2 * t) - 2.0 * math.cos(3 * t) - math.cos(4 * t)
        front_verts.append(bm_heart.verts.new((hx * scale, y_front, z_center + hz * scale)))
        back_verts.append(bm_heart.verts.new((hx * scale, y_back, z_center + hz * scale)))
    bm_heart.faces.new(front_verts)
    bm_heart.faces.new(list(reversed(back_verts)))
    for i in range(steps):
        j = (i + 1) % steps
        bm_heart.faces.new((front_verts[i], back_verts[i], back_verts[j], front_verts[j]))
    bmesh.ops.recalc_face_normals(bm_heart, faces=bm_heart.faces)
    edges = [e for e in bm_heart.edges]
    bmesh.ops.bevel(bm_heart, geom=edges, offset=0.04, segments=2, affect="EDGES")
    link_mesh("Stage_GlowingHeart", bm_heart, MAT_NEON_PINK, smooth=True)

    # 16 Equalizer bars (split pink / cyan)
    bm_eq_pink = bmesh.new()
    bm_eq_cyan = bmesh.new()
    heights = [1.2, 1.9, 2.7, 2.2, 3.1, 2.4, 1.6, 1.1, 1.1, 1.6, 2.4, 3.1, 2.2, 2.7, 1.9, 1.2]
    for idx, h in enumerate(heights):
        ex = -5.25 + idx * 0.70
        target = bm_eq_pink if idx % 2 == 0 else bm_eq_cyan
        add_box(target, (ex, 4.95, 0.56 + h * 0.5), (0.34, 0.16, h), bevel=0.03)
    link_mesh("Stage_EqBarsPink", bm_eq_pink, MAT_NEON_PINK, smooth=True)
    link_mesh("Stage_EqBarsCyan", bm_eq_cyan, MAT_NEON_CYAN, smooth=True)


def build_speaker_stacks():
    bm_cab = bmesh.new()
    bm_cone = bmesh.new()
    bm_trim = bmesh.new()

    for side in (-1.0, 1.0):
        bx = side * 9.0
        by = 3.05
        # Dual ground subwoofer cabinets
        for sub_z in (0.6, 1.65):
            add_box(bm_cab, (bx, by, sub_z), (1.7, 1.2, 0.96), bevel=0.04)
            add_box(bm_trim, (bx, by - 0.61, sub_z), (1.56, 0.03, 0.06), bevel=0.008)
            for dx in (-0.42, 0.42):
                xf = Matrix.Translation((bx + dx, by - 0.58, sub_z)) @ Matrix.Rotation(math.radians(90), 4, "X")
                bmesh.ops.create_cone(
                    bm_cone, cap_ends=True, cap_tris=False, segments=20,
                    radius1=0.32, radius2=0.14, depth=0.14, matrix=xf
                )

        # Hanging curved line-array (6 modules, Y_bl in [2.35, 3.35], Z_bl in [2.7, 5.7])
        for m in range(6):
            mz = 2.9 + m * 0.50
            my = 2.75 + (5 - m) * 0.05
            tilt = math.radians(12 - m * 3.0)
            rot = Euler((tilt, 0.0, side * math.radians(-10)), "XYZ").to_matrix().to_4x4()
            xf_cab = Matrix.Translation((bx - side * 0.35, my, mz)) @ rot
            ret = bmesh.ops.create_cube(bm_cab, size=1.0, matrix=xf_cab @ Matrix.Diagonal((1.45, 0.85, 0.42, 1.0)))
            edges = list({e for v in ret["verts"] for e in v.link_edges})
            bmesh.ops.bevel(bm_cab, geom=edges, offset=0.025, segments=2, affect="EDGES")

            # Two mid-range cones per module
            for dx in (-0.36, 0.36):
                xf_c = xf_cab @ Matrix.Translation((dx, -0.43, 0.0)) @ Matrix.Rotation(math.radians(90), 4, "X")
                bmesh.ops.create_cone(
                    bm_cone, cap_ends=True, cap_tris=False, segments=16,
                    radius1=0.14, radius2=0.06, depth=0.08, matrix=xf_c
                )
            # Neon strip accent
            xf_t = xf_cab @ Matrix.Translation((0.0, -0.44, 0.16))
            bmesh.ops.create_cube(bm_trim, size=1.0, matrix=xf_t @ Matrix.Diagonal((1.32, 0.02, 0.04, 1.0)))

    link_mesh("Stage_SpeakerCabinets", bm_cab, MAT_CABINET, smooth=True)
    link_mesh("Stage_SpeakerCones", bm_cone, MAT_CONE, smooth=True)
    link_mesh("Stage_SpeakerNeon", bm_trim, MAT_NEON_GOLD, smooth=True)


def build_night_skyline():
    bm_dark = bmesh.new()
    bm_mid = bmesh.new()
    bm_win_warm = bmesh.new()
    bm_win_cool = bmesh.new()

    # 28 varied skyscrapers across X in [-24, +24], Y_bl in [8.0, 18.0]
    for i in range(28):
        t = i / 27.0
        tx = -23.5 + t * 47.0
        row = i % 3
        ty = 9.0 + row * 3.4 + ((i * 17) % 10) * 0.18
        w = 1.25 + (i % 4) * 0.42
        d = 1.35 + ((i + 1) % 3) * 0.45
        h = 5.0 + ((i * 7) % 11) * 1.15
        # Keep center skyline slightly lower behind the heart screen so silhouette frames the arena
        if abs(tx) < 5.5 and row == 0:
            h *= 0.65

        target_body = bm_dark if i % 2 == 0 else bm_mid
        add_box(target_body, (tx, ty, h * 0.5 - 0.3), (w, d, h), bevel=0.05)

        # Stepped crown / antenna spire on taller buildings
        if i % 3 == 0:
            add_box(target_body, (tx, ty, h - 0.3 + 0.45), (w * 0.6, d * 0.6, 0.9), bevel=0.03)
            add_strut(target_body, (tx, ty, h + 0.5), (tx, ty, h + 1.9), 0.04, segs=6)

        # Emissive window strips on front face
        target_win = bm_win_warm if i % 2 == 0 else bm_win_cool
        floors = max(2, int(h // 1.4))
        for fl in range(1, floors):
            wz = fl * 1.25
            if wz < h - 0.6:
                add_box(target_win, (tx, ty - d * 0.5 - 0.01, wz), (w * 0.72, 0.04, 0.18))

    # Distant glowing horizon bridge arch (Y_bl = 19.0)
    arch_segs = 24
    for s in range(arch_segs):
        a0 = math.pi * s / arch_segs
        a1 = math.pi * (s + 1) / arch_segs
        p0 = (-18.0 * math.cos(a0), 19.5, 1.0 + 9.5 * math.sin(a0))
        p1 = (-18.0 * math.cos(a1), 19.5, 1.0 + 9.5 * math.sin(a1))
        add_strut(bm_win_cool, p0, p1, 0.14, segs=8)

    link_mesh("Skyline_TowersDark", bm_dark, MAT_CITY_DARK, smooth=False)
    link_mesh("Skyline_TowersMid", bm_mid, MAT_CITY_MID, smooth=False)
    link_mesh("Skyline_WindowsWarm", bm_win_warm, MAT_WIN_WARM, smooth=False)
    link_mesh("Skyline_WindowsCool", bm_win_cool, MAT_WIN_COOL, smooth=False)


def self_check_before_export():
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total_tris = 0
    floor_obj = bpy.data.objects.get("StageFloor")
    if floor_obj is None:
        raise RuntimeError("Missing StageFloor object!")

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
                # Corridor guardrail: Y_bl in [-1.55, +1.55] unobstructed above Z_bl = 0.008
                if -1.55 <= wp.y <= 1.55 and wp.z > 0.008:
                    raise RuntimeError(
                        f"Corridor obstruction in {obj.name}: world Blender {tuple(round(c, 3) for c in wp)}"
                    )

    floor_pts = [floor_obj.matrix_world @ v.co for v in floor_obj.data.vertices]
    min_x = min(p.x for p in floor_pts)
    max_x = max(p.x for p in floor_pts)
    max_z = max(p.z for p in floor_pts)
    if min_x > -17.9 or max_x < 17.9 or abs(max_z) > 0.005:
        raise RuntimeError(f"StageFloor bounds invalid: min_x={min_x}, max_x={max_x}, max_z={max_z}")

    for anchor in ("Spot_L", "Spot_C", "Spot_R"):
        if anchor not in bpy.data.objects:
            raise RuntimeError(f"Missing anchor Empty: {anchor}")

    print(f"[LoveSongArena] Self-check OK: total_tris={total_tris}, StageFloor X=[{min_x:.2f},{max_x:.2f}] Z_max={max_z:.4f}")
    if not (15000 <= total_tris <= 35000):
        raise RuntimeError(f"Triangle count {total_tris} out of [15000, 35000]!")


def render_thumbnail():
    scene = bpy.context.scene
    world = bpy.data.worlds.new("LSA_World")
    scene.world = world
    if not world.node_tree:
        world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.015, 0.008, 0.045, 1.0)
        bg.inputs["Strength"].default_value = 1.0

    def add_light(name, ltype, loc, color, energy, size=2.0, target=(0, 2.5, 1.5)):
        ld = bpy.data.lights.new(name, type=ltype)
        ld.color = color
        ld.energy = energy
        if ltype == "AREA":
            ld.size = size
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        scene.collection.objects.link(lo)
        tgt = bpy.data.objects.get("_ThumbTarget")
        if tgt is None:
            tgt = bpy.data.objects.new("_ThumbTarget", None)
            tgt.location = target
            scene.collection.objects.link(tgt)
        c = lo.constraints.new("TRACK_TO")
        c.target = tgt
        c.track_axis = "TRACK_NEGATIVE_Z"
        c.up_axis = "UP_Y"

    add_light("Key_Main", "AREA", (0.0, -8.0, 9.0), (1.0, 0.92, 0.98), 850.0, size=6.0)
    add_light("Fill_Pink", "AREA", (-7.5, -4.0, 4.5), (0.98, 0.32, 0.72), 480.0, size=4.0)
    add_light("Fill_Cyan", "AREA", (7.5, -4.0, 4.5), (0.25, 0.80, 1.0), 460.0, size=4.0)

    cam_data = bpy.data.cameras.new("ThumbCam")
    cam_data.lens = 36.0
    cam_obj = bpy.data.objects.new("ThumbCam", cam_data)
    cam_obj.location = (0.0, -17.5, 2.75)
    scene.collection.objects.link(cam_obj)

    cam_tgt = bpy.data.objects.new("_CamTarget", None)
    cam_tgt.location = (0.0, 3.2, 2.35)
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
    print(f"[LoveSongArena] Thumbnail rendered -> {OUT_WEBP}")


def main():
    build_stage_floor()
    build_truss_system()
    build_spotlights_and_anchors()
    build_led_backdrop_and_heart()
    build_speaker_stacks()
    build_night_skyline()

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
    print(f"[LoveSongArena] Exported raw GLB -> {RAW_GLB}")

    render_thumbnail()


main()
