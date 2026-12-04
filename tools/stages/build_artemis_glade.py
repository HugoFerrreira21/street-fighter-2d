"""
Blender 5.3.0 generator for Artemis Glade (Yu / Artemis sacred forest stage).
Exports:
  - assets_src/stages/artemis_glade_raw.glb
  - public/assets/stages/artemis_glade.webp (960x540 thumbnail)

Contracts:
  - glTF Y-up in meters (Blender X,Y,Z -> glTF X,Z,-Y)
  - StageFloor top surface strictly at Y_gltf = 0.0 (Z_bl = 0.0), X in [-18, +18]
  - Unobstructed combat corridor Z_gltf in [-1.5, +1.5] above Y_gltf = 0.01
  - Total triangle count strictly in [15000, 35000]
"""

import math
import os
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
RAW_GLB = os.path.join(PROJECT_DIR, "assets_src", "stages", "artemis_glade_raw.glb")
OUT_WEBP = os.path.join(PROJECT_DIR, "public", "assets", "stages", "artemis_glade.webp")

os.makedirs(os.path.dirname(RAW_GLB), exist_ok=True)
os.makedirs(os.path.dirname(OUT_WEBP), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(
    name,
    base_rgba,
    emissive_rgb=(0.0, 0.0, 0.0),
    emissive_strength=0.0,
    metallic=0.05,
    roughness=0.6,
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


# Calibrated materials (non-emissive surfaces stay well below bloom threshold 0.88)
MAT_MOSS_EARTH = make_mat("AG_MossEarth", (0.045, 0.11, 0.075, 1.0), metallic=0.0, roughness=0.88)
MAT_FLAGSTONE = make_mat("AG_Flagstone", (0.18, 0.21, 0.22, 1.0), metallic=0.05, roughness=0.72)
MAT_STONE_DARK = make_mat("AG_StoneDark", (0.11, 0.13, 0.15, 1.0), metallic=0.08, roughness=0.78)
MAT_BARK = make_mat("AG_Bark", (0.12, 0.08, 0.055, 1.0), metallic=0.0, roughness=0.88)
MAT_FOLIAGE_DEEP = make_mat("AG_FoliageDeep", (0.035, 0.16, 0.11, 1.0), metallic=0.0, roughness=0.75)
MAT_FOLIAGE_MID = make_mat("AG_FoliageMid", (0.055, 0.24, 0.16, 1.0), metallic=0.0, roughness=0.70)
MAT_TORII_RED = make_mat("AG_ToriiVermilion", (0.58, 0.09, 0.06, 1.0), metallic=0.1, roughness=0.45)
MAT_GOLD = make_mat("AG_SacredGold", (0.78, 0.60, 0.18, 1.0), (0.65, 0.48, 0.12), 0.45, 0.82, 0.25)

MAT_RIVER = make_mat("AG_LuminousRiver", (0.06, 0.74, 0.60, 0.92), (0.06, 0.80, 0.62), 1.05, 0.08, 0.12, alpha=0.92)
MAT_LANTERN_GLOW = make_mat("AG_LanternGlow", (0.98, 0.82, 0.45, 1.0), (0.98, 0.76, 0.34), 1.75, 0.0, 0.25)
MAT_MOON = make_mat("AG_FullMoon", (0.92, 0.96, 0.88, 1.0), (0.88, 0.95, 0.85), 1.55, 0.0, 0.4)
MAT_MOON_HALO = make_mat("AG_MoonHalo", (0.72, 0.92, 0.82, 0.18), (0.65, 0.90, 0.78), 1.15, 0.0, 0.2, alpha=0.18)

# 4 Animal Mask Crests (Bear / Wolf / Eagle / Fox)
MAT_BEAR_CREST = make_mat("AG_BearCrest", (0.74, 0.38, 0.08, 1.0), (0.88, 0.42, 0.08), 1.45, 0.25, 0.3)
MAT_WOLF_CREST = make_mat("AG_WolfCrest", (0.38, 0.56, 0.76, 1.0), (0.35, 0.65, 0.92), 1.45, 0.25, 0.3)
MAT_EAGLE_CREST = make_mat("AG_EagleCrest", (0.85, 0.88, 0.94, 1.0), (0.82, 0.90, 1.0), 1.45, 0.30, 0.25)
MAT_FOX_CREST = make_mat("AG_FoxCrest", (0.96, 0.45, 0.12, 1.0), (0.98, 0.42, 0.10), 1.55, 0.20, 0.28)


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


def add_cone(bm, center, r1, r2, depth, segs=12, rot_euler=(0.0, 0.0, 0.0)):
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
    floor_obj = link_mesh("StageFloor", bm, MAT_MOSS_EARTH, smooth=False)
    bpy.ops.object.select_all(action="DESELECT")
    floor_obj.select_set(True)
    bpy.context.view_layer.objects.active = floor_obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Flush central carved flagstones (Z_bl <= 0.003)
    bm_stone = bmesh.new()
    for row in range(-2, 2):
        for col in range(-7, 8):
            fx = col * 0.96 + (0.24 if row % 2 else 0.0)
            fy = row * 0.78 - 0.15
            if abs(fx) > 7.2 or fy > 1.35:
                continue
            w = 0.84 + ((col * 3 + row) % 3) * 0.04
            d = 0.66 + ((col + row * 2) % 2) * 0.05
            add_box(bm_stone, (fx, fy, -0.012), (w, d, 0.028), bevel=0.01)

    # Central carved stone circle slab (flush Z_bl <= 0.003)
    add_cone(bm_stone, (0.0, -0.1, -0.014), 2.35, 2.30, 0.032, segs=24)
    link_mesh("Glade_Flagstones", bm_stone, MAT_FLAGSTONE, smooth=False)


def build_luminous_river():
    # Winding luminous river ribbon behind combat corridor (Y_bl >= 2.10, Z_bl = +0.006 above StageFloor)
    bm_water = bmesh.new()
    segs = 48
    x0, x1 = -17.5, 17.5
    rows_l, rows_r = [], []
    for i in range(segs + 1):
        t = i / segs
        rx = x0 + (x1 - x0) * t
        center_y = 3.55 + 0.45 * math.sin(rx * 0.28)
        half_w = 0.88 + 0.12 * math.cos(rx * 0.4)
        rows_l.append(bm_water.verts.new((rx, center_y - half_w, 0.006)))
        rows_r.append(bm_water.verts.new((rx, center_y + half_w, 0.006)))
    for i in range(segs):
        # Wind CCW from +Z_bl so normals point strictly upward (+Z_bl / +Y_gltf)
        bm_water.faces.new((rows_l[i], rows_l[i + 1], rows_r[i + 1], rows_r[i]))
    bm_water.normal_update()
    for f in bm_water.faces:
        if f.normal.z < 0.99:
            raise RuntimeError(f"Glade_LuminousRiver face normal not upward: {f.normal}")
    link_mesh("Glade_LuminousRiver", bm_water, MAT_RIVER, smooth=True)

    # Stepping stones across river & mossy bank rocks (strictly Y_bl >= 2.10, sitting above Z_bl = +0.006)
    bm_rocks = bmesh.new()
    for sx in (-2.2, -1.1, 0.0, 1.1, 2.2):
        sy = 3.55 + 0.45 * math.sin(sx * 0.28)
        add_cone(bm_rocks, (sx, sy, 0.05), 0.44, 0.36, 0.14, segs=10)

    for i in range(22):
        rx = -16.0 + i * 1.52
        rad = 0.26 + (i % 4) * 0.09
        front_y = max(2.35, 2.55 + 0.40 * math.sin(rx * 0.28))
        back_y = 4.65 + 0.40 * math.sin(rx * 0.28)
        bank_y = front_y if i % 2 == 0 else back_y
        bmesh.ops.create_icosphere(
            bm_rocks, subdivisions=2, radius=rad,
            matrix=Matrix.Translation((rx, bank_y, rad * 0.35)) @ Matrix.Diagonal((1.3, 1.0, 0.65, 1.0))
        )
    link_mesh("Glade_BankRocks", bm_rocks, MAT_STONE_DARK, smooth=True)


def build_torii_gate():
    bm_red = bmesh.new()
    bm_dark = bmesh.new()
    bm_gold = bmesh.new()
    bm_glow = bmesh.new()

    ty = 5.4
    # Two Hashira pillars at X = +-2.55
    for side in (-1.0, 1.0):
        px = side * 2.55
        # Kamebara dark stone plinth
        add_cone(bm_dark, (px, ty, 0.22), 0.46, 0.38, 0.44, segs=16)
        add_cone(bm_dark, (px, ty, 0.52), 0.36, 0.33, 0.18, segs=16)
        # Main vermilion pillar (slightly inward tilted)
        add_cone(bm_red, (px, ty, 2.55), 0.26, 0.22, 4.1, segs=20, rot_euler=(0.0, side * math.radians(-2.0), 0.0))

    # Nuki crossbeam
    add_box(bm_red, (0.0, ty, 3.65), (6.6, 0.26, 0.32), bevel=0.03)
    # Gakuzuka central plaque & gold crest
    add_box(bm_dark, (0.0, ty, 4.15), (0.68, 0.24, 0.72), bevel=0.03)
    add_cone(bm_gold, (0.0, ty - 0.13, 4.15), 0.20, 0.20, 0.04, segs=16, rot_euler=(math.radians(90), 0, 0))

    # Curved Kasagi & Shimaki top lintels (24 segments across X in [-3.9, +3.9])
    segs = 24
    for i in range(segs):
        t0 = -1.0 + 2.0 * (i / segs)
        t1 = -1.0 + 2.0 * ((i + 1) / segs)
        xm = (t0 + t1) * 0.5 * 3.9
        curve = 0.38 * (abs(xm) / 3.9) ** 2.2
        tilt = math.atan2(0.38 * 2.2 * (abs(xm) / 3.9) ** 1.2 / 3.9, 1.0) * (1 if xm >= 0 else -1)
        w = (7.8 / segs) + 0.03
        add_box(bm_red, (xm, ty, 4.55 + curve), (w, 0.40, 0.28), rot_euler=(0, -tilt, 0), bevel=0.015)
        add_box(bm_dark, (xm, ty, 4.82 + curve), (w * 1.03, 0.52, 0.22), rot_euler=(0, -tilt, 0), bevel=0.015)

    # Two hanging lanterns under Nuki
    for side in (-1.0, 1.0):
        lx = side * 1.55
        add_cone(bm_dark, (lx, ty, 3.42), 0.04, 0.04, 0.22, segs=8)
        add_cone(bm_glow, (lx, ty, 3.12), 0.18, 0.18, 0.38, segs=12)
        add_cone(bm_dark, (lx, ty, 3.32), 0.22, 0.08, 0.08, segs=12)
        add_cone(bm_dark, (lx, ty, 2.92), 0.12, 0.18, 0.06, segs=12)

    link_mesh("Torii_Vermilion", bm_red, MAT_TORII_RED, smooth=True)
    link_mesh("Torii_StoneDark", bm_dark, MAT_STONE_DARK, smooth=True)
    link_mesh("Torii_GoldCrest", bm_gold, MAT_GOLD, smooth=True)
    link_mesh("Torii_Lanterns", bm_glow, MAT_LANTERN_GLOW, smooth=True)


def build_animal_monoliths():
    bm_stone = bmesh.new()
    configs = [
        ("Bear", -7.6, 3.05, 0.22, MAT_BEAR_CREST),
        ("Wolf", -3.8, 3.85, 0.12, MAT_WOLF_CREST),
        ("Eagle", 3.8, 3.85, -0.12, MAT_EAGLE_CREST),
        ("Fox", 7.6, 3.05, -0.22, MAT_FOX_CREST),
    ]

    for animal, mx, my, yaw, crest_mat in configs:
        rot = (0.0, 0.0, yaw)
        # Stepped stone plinth & tapered obelisk (Y_bl >= 2.3)
        add_box(bm_stone, (mx, my, 0.18), (1.35, 1.05, 0.36), rot_euler=rot, bevel=0.04)
        add_box(bm_stone, (mx, my, 1.65), (0.98, 0.72, 2.60), rot_euler=rot, bevel=0.05)
        add_cone(bm_stone, (mx, my, 3.20), 0.56, 0.20, 0.65, segs=4, rot_euler=(0, 0, yaw + math.pi * 0.25))

        # Stylized 3D Animal Mask Relief + Glowing Crest (placed on front face)
        bm_crest = bmesh.new()
        fwd = Vector((math.sin(yaw), -math.cos(yaw), 0.0))
        right = Vector((math.cos(yaw), math.sin(yaw), 0.0))
        mask_c = Vector((mx, my, 2.10)) + fwd * 0.42

        # Base mask shield
        add_cone(bm_crest, mask_c, 0.32, 0.24, 0.12, segs=8, rot_euler=(math.radians(90), 0, yaw))

        if animal == "Bear":
            # Rounded ears + broad snout
            for s in (-1.0, 1.0):
                add_cone(bm_crest, mask_c + right * (s * 0.24) + Vector((0, 0, 0.24)), 0.11, 0.09, 0.08, segs=10, rot_euler=(math.radians(90), 0, yaw))
            add_box(bm_crest, mask_c + fwd * 0.08 + Vector((0, 0, -0.06)), (0.24, 0.14, 0.18), rot_euler=rot, bevel=0.03)
        elif animal == "Wolf":
            # Sharp tall ears + elongated muzzle
            for s in (-1.0, 1.0):
                add_cone(bm_crest, mask_c + right * (s * 0.19) + Vector((0, 0, 0.32)), 0.09, 0.01, 0.26, segs=6, rot_euler=(0, s * -0.15, yaw))
            add_box(bm_crest, mask_c + fwd * 0.11 + Vector((0, 0, -0.05)), (0.16, 0.22, 0.14), rot_euler=rot, bevel=0.02)
        elif animal == "Eagle":
            # Winged brow + hooked beak
            for s in (-1.0, 1.0):
                add_box(bm_crest, mask_c + right * (s * 0.24) + Vector((0, 0, 0.16)), (0.26, 0.08, 0.09), rot_euler=(0, s * 0.35, yaw), bevel=0.015)
            add_cone(bm_crest, mask_c + fwd * 0.12 + Vector((0, 0, -0.04)), 0.10, 0.02, 0.24, segs=6, rot_euler=(math.radians(-70), 0, yaw))
        elif animal == "Fox":
            # Tall sleek ears + pointed snout + cheek tufts
            for s in (-1.0, 1.0):
                add_cone(bm_crest, mask_c + right * (s * 0.20) + Vector((0, 0, 0.36)), 0.09, 0.01, 0.32, segs=6, rot_euler=(0, s * -0.22, yaw))
                add_box(bm_crest, mask_c + right * (s * 0.26) + Vector((0, 0, -0.04)), (0.18, 0.08, 0.08), rot_euler=(0, s * -0.3, yaw), bevel=0.01)
            add_cone(bm_crest, mask_c + fwd * 0.12 + Vector((0, 0, -0.06)), 0.11, 0.02, 0.22, segs=6, rot_euler=(math.radians(90), 0, yaw))

        # Vertical glowing rune bar below mask
        add_box(bm_crest, Vector((mx, my, 1.05)) + fwd * 0.37, (0.09, 0.06, 1.05), rot_euler=rot, bevel=0.015)
        link_mesh(f"Monolith_{animal}_Crest", bm_crest, crest_mat, smooth=True)

    link_mesh("Glade_MonolithsStone", bm_stone, MAT_STONE_DARK, smooth=True)


def build_trees_and_lanterns():
    bm_bark = bmesh.new()
    bm_fol_deep = bmesh.new()
    bm_fol_mid = bmesh.new()

    tree_positions = [
        (-15.5, 4.2, 1.15), (-13.0, 6.2, 1.25), (-10.8, 3.8, 1.05), (-8.8, 8.5, 1.35),
        (-6.2, 7.2, 1.20), (-4.0, 10.5, 1.40), (4.0, 10.5, 1.38), (6.2, 7.2, 1.18),
        (8.8, 8.5, 1.32), (10.8, 3.8, 1.05), (13.0, 6.2, 1.28), (15.5, 4.2, 1.15),
    ]

    for idx, (tx, ty, sc) in enumerate(tree_positions):
        # Trunk
        add_cone(bm_bark, (tx, ty, 1.6 * sc), 0.32 * sc, 0.14 * sc, 3.2 * sc, segs=10)
        # 4 stacked faceted canopy tiers
        tiers = [
            (2.2 * sc, 1.75 * sc, 1.35 * sc, bm_fol_deep),
            (3.2 * sc, 1.45 * sc, 1.25 * sc, bm_fol_mid),
            (4.1 * sc, 1.12 * sc, 1.15 * sc, bm_fol_deep),
            (4.9 * sc, 0.78 * sc, 1.05 * sc, bm_fol_mid),
        ]
        for cz, r_bot, h_tier, target_bm in tiers:
            add_cone(target_bm, (tx, ty, cz), r_bot, 0.12 * sc, h_tier, segs=10, rot_euler=(0, 0, idx * 0.4))

    link_mesh("Glade_TreeTrunks", bm_bark, MAT_BARK, smooth=True)
    link_mesh("Glade_CanopyDeep", bm_fol_deep, MAT_FOLIAGE_DEEP, smooth=False)
    link_mesh("Glade_CanopyMid", bm_fol_mid, MAT_FOLIAGE_MID, smooth=False)

    # 4 Stone Toro Lanterns (Y_bl >= 2.2)
    bm_toro = bmesh.new()
    bm_toro_glow = bmesh.new()
    toro_locs = [(-5.6, 2.35), (-1.95, 4.55), (1.95, 4.55), (5.6, 2.35)]
    for lx, ly in toro_locs:
        add_cone(bm_toro, (lx, ly, 0.12), 0.34, 0.28, 0.24, segs=8)
        add_cone(bm_toro, (lx, ly, 0.60), 0.15, 0.13, 0.72, segs=8)
        add_box(bm_toro, (lx, ly, 1.00), (0.38, 0.38, 0.10), bevel=0.02)
        add_box(bm_toro_glow, (lx, ly, 1.20), (0.24, 0.24, 0.28), bevel=0.02)
        add_cone(bm_toro, (lx, ly, 1.45), 0.44, 0.06, 0.24, segs=6)

    link_mesh("Glade_StoneLanterns", bm_toro, MAT_FLAGSTONE, smooth=True)
    link_mesh("Glade_LanternCores", bm_toro_glow, MAT_LANTERN_GLOW, smooth=True)


def build_full_moon():
    bm_moon = bmesh.new()
    bmesh.ops.create_uvsphere(
        bm_moon, u_segments=32, v_segments=16, radius=2.6,
        matrix=Matrix.Translation((0.0, 22.0, 7.6))
    )
    link_mesh("Glade_FullMoon", bm_moon, MAT_MOON, smooth=True)

    # Subtle outer halo ring
    bm_halo = bmesh.new()
    segs = 36
    r0, r1 = 2.62, 3.75
    v_in, v_out = [], []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        v_in.append(bm_halo.verts.new((math.cos(a) * r0, 22.15, 7.6 + math.sin(a) * r0)))
        v_out.append(bm_halo.verts.new((math.cos(a) * r1, 22.15, 7.6 + math.sin(a) * r1)))
    for i in range(segs):
        j = (i + 1) % segs
        bm_halo.faces.new((v_in[i], v_out[i], v_out[j], v_in[j]))
    bmesh.ops.recalc_face_normals(bm_halo, faces=bm_halo.faces)
    link_mesh("Glade_MoonHalo", bm_halo, MAT_MOON_HALO, smooth=True)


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

    river_obj = bpy.data.objects.get("Glade_LuminousRiver")
    if river_obj is None:
        raise RuntimeError("Missing Glade_LuminousRiver!")
    river_min_z = min((river_obj.matrix_world @ v.co).z for v in river_obj.data.vertices)
    if river_min_z < 0.004:
        raise RuntimeError(f"Glade_LuminousRiver buried below StageFloor: min_z={river_min_z}")

    print(f"[ArtemisGlade] Self-check OK: total_tris={total_tris}, StageFloor X=[{min_x:.2f},{max_x:.2f}] Z_max={max_z:.4f}, River Z_min={river_min_z:.4f}")
    if not (15000 <= total_tris <= 35000):
        raise RuntimeError(f"Triangle count {total_tris} out of [15000, 35000]!")


def render_thumbnail():
    scene = bpy.context.scene
    world = bpy.data.worlds.new("AG_World")
    scene.world = world
    if not world.node_tree:
        world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.012, 0.038, 0.055, 1.0)
        bg.inputs["Strength"].default_value = 1.0

    tgt = bpy.data.objects.new("_ThumbTarget", None)
    tgt.location = (0.0, 3.2, 2.0)
    scene.collection.objects.link(tgt)

    def add_light(name, ltype, loc, color, energy, size=4.0):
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

    add_light("MoonKey", "AREA", (0.0, -7.0, 10.0), (0.76, 0.96, 0.88), 900.0, size=8.0)
    add_light("LanternWarm_L", "AREA", (-6.0, -1.0, 2.8), (1.0, 0.72, 0.35), 260.0, size=2.5)
    add_light("LanternWarm_R", "AREA", (6.0, -1.0, 2.8), (1.0, 0.72, 0.35), 260.0, size=2.5)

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
    print(f"[ArtemisGlade] Thumbnail rendered -> {OUT_WEBP}")


def main():
    build_stage_floor()
    build_luminous_river()
    build_torii_gate()
    build_animal_monoliths()
    build_trees_and_lanterns()
    build_full_moon()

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
    print(f"[ArtemisGlade] Exported raw GLB -> {RAW_GLB}")

    render_thumbnail()


main()
