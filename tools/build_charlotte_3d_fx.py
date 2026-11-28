"""
Generateur Blender 5.3 d'assets FX 3D temps reel pour Charlotte (Apollon - Twin-Blade Dancer).

Sculpte et exporte un pack complet de 12 meshes 3D cel-shaded / emissifs dans :
  assets/models/charlotte_fx.glb

Conventions d'axes (identiques a sonya_fx.glb, export glTF Y-up) :
  - Blender +X -> glTF +X (avant 2D)
  - Blender +Z -> glTF +Y (haut)
  - Blender -Y -> glTF +Z (axe du poing VRM rightHand / profondeur camera)

Assets generes (noms exacts requis) :
  1. FX_BladeHalfA     : Demi-lame croissant courbe (~0.78m, origine centre du manche, lame sur glTF +Z courbe +X)
  2. FX_BladeHalfB     : 2e demi-lame croissant assortie (courbe miroir -X, origine centre du manche, lame sur glTF +Z)
  3. FX_BladeCombined  : Double-lame complete reunie (~1.50m, centree mi-manche sur glTF Z, +X/+Z et -X/-Z)
  4. FX_SlashArc       : Lame d'energie croissant 3D torsadee (bleu ciel / blanc / encre noire, r~1.0m, ~170 deg)
  5. FX_PierceLance    : Lance/cone d'estoc brise-garde 3D a spirales (bleu ciel + coeur blanc + eclat or/cyan)
  6. FX_CounterCross   : Croix X lumineuse + anneau losange de parade (Special Bas Contre)
  7. FX_BladeSpinRing  : Halo circulaire de vitesse autour des lames lancees (Boomerang / Lame Celeste)
  8. FX_LockReticle    : Etoile/losange 4 branches de verrouillage celeste (sommet Lame Celeste)
  9. FX_DuoAuraRing    : Anneau choregraphique plat au sol + etoiles (Super Art Duo 10s)
 10. FX_WingOrnament   : Ornement nuage/aile blanc stylise (charme Charlotte / Duo / bursts)
 11. FX_ImpactBurst    : Etoile d'impact 3D herissee anime bleu ciel / blanc
 12. FX_Star4          : Etoile 3D anime a 4 branches (bleu ciel / blanc)
"""

import math
import os
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
OUT_GLB = os.path.join(PROJECT_DIR, "assets", "models", "charlotte_fx.glb")
PREVIEW_PNG = os.path.join(SCRIPT_DIR, "charlotte_fx_3d_preview.png")

bpy.ops.wm.read_factory_settings(use_empty=True)


# =========================================================
# MATERIAUX PBR / EMISSIFS ANIME 3D (PALETTE CHARLOTTE)
# =========================================================
def make_mat(
    name,
    base_rgba,
    emissive_rgb=(0.0, 0.0, 0.0),
    emissive_strength=1.0,
    metallic=0.1,
    roughness=0.30,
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
    if alpha < 0.99:
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "OPAQUE"
    return mat


# Palette Character Sheet Charlotte :
# Acier blanc/argent, carbone sombre #18181b, bleu ciel pastel #60a5fa / #38bdf8, cristal saphir, nuage blanc
MAT_STEEL = make_mat("FX_SteelWhite", (0.93, 0.96, 1.0, 1.0), (0.68, 0.78, 0.92), 0.55, 0.72, 0.16)
MAT_STEEL_EDGE = make_mat("FX_SteelEdge", (0.98, 0.99, 1.0, 1.0), (0.86, 0.95, 1.0), 1.35, 0.35, 0.12)
MAT_STEEL_SHADOW = make_mat("FX_SteelSlate", (0.56, 0.64, 0.76, 1.0), (0.28, 0.38, 0.55), 0.35, 0.80, 0.24)
MAT_CARBON = make_mat("FX_CarbonGrip", (0.095, 0.095, 0.115, 1.0), (0.03, 0.04, 0.07), 0.25, 0.35, 0.38)
MAT_INK = make_mat("FX_DarkInk", (0.055, 0.06, 0.095, 1.0), (0.02, 0.03, 0.06), 0.25, 0.30, 0.32)
MAT_SKY_NEON = make_mat("FX_SkyNeon", (0.22, 0.74, 0.98, 1.0), (0.18, 0.68, 1.0), 1.55, 0.12, 0.18)
MAT_SKY_PASTEL = make_mat("FX_SkyPastel", (0.52, 0.80, 1.0, 1.0), (0.42, 0.74, 1.0), 1.25, 0.08, 0.22)
MAT_CRYSTAL_BLUE = make_mat("FX_CrystalBlue", (0.15, 0.54, 0.98, 1.0), (0.16, 0.62, 1.0), 1.75, 0.25, 0.08)
MAT_WHITE_CORE = make_mat("FX_WhiteCore", (0.97, 0.99, 1.0, 1.0), (0.90, 0.97, 1.0), 2.0, 0.0, 0.14)
MAT_CLOUD_WHITE = make_mat("FX_CloudWhite", (0.98, 0.985, 1.0, 1.0), (0.76, 0.84, 0.94), 0.65, 0.0, 0.42)
MAT_GOLD_GLINT = make_mat("FX_GoldGlint", (1.0, 0.86, 0.34, 1.0), (1.0, 0.82, 0.22), 1.75, 0.55, 0.16)
MAT_SKY_GLOW = make_mat("FX_SkyGlow", (0.34, 0.78, 1.0, 0.42), (0.24, 0.72, 1.0), 1.5, 0.0, 0.15, alpha=0.42)
MAT_AURA_DISC = make_mat("FX_AuraDisc", (0.38, 0.78, 1.0, 0.28), (0.30, 0.74, 1.0), 1.3, 0.0, 0.2, alpha=0.28)


def join_and_name(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    res = bpy.context.active_object
    res.name = name
    res.data.name = name + "_Mesh"
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return res


def new_mesh_obj(name, bm, mat, smooth=True):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    for poly in mesh.polygons:
        poly.use_smooth = smooth
    return obj


def make_diamond_gem(name, center, sx=0.016, sy=0.024, sz=0.012, mat=MAT_CRYSTAL_BLUE):
    """Cristal losange 3D facette (diamant bleu caracteristique de l'arme de Charlotte)."""
    bm = bmesh.new()
    cx, cy, cz = center
    v_top = bm.verts.new((cx, cy - sy, cz))
    v_bot = bm.verts.new((cx, cy + sy, cz))
    v_r = bm.verts.new((cx + sx, cy, cz))
    v_l = bm.verts.new((cx - sx, cy, cz))
    v_up = bm.verts.new((cx, cy, cz + sz))
    v_dn = bm.verts.new((cx, cy, cz - sz))

    # Octaedre facette net
    bm.faces.new((v_up, v_top, v_r))
    bm.faces.new((v_up, v_r, v_bot))
    bm.faces.new((v_up, v_bot, v_l))
    bm.faces.new((v_up, v_l, v_top))

    bm.faces.new((v_dn, v_r, v_top))
    bm.faces.new((v_dn, v_bot, v_r))
    bm.faces.new((v_dn, v_l, v_bot))
    bm.faces.new((v_dn, v_top, v_l))
    return new_mesh_obj(name, bm, mat, smooth=False)


def build_cloud_wing_parts(prefix, anchor, side_sign=1.0, scale=1.0, plane="XY", y_dir=1.0):
    """
    Ornement nuage/aile blanc stylise fidele a la fiche Charlotte (img_3.png).
    plane='XY' -> attache sur la garde de l'arme (etendu dans XY, epaisseur Z)
    plane='XZ' -> asset autonome FX_WingOrnament face camera (plan XZ -> glTF XY)
    """
    parts = []
    # 5 volutes nuage/aile asymetriques formant une courbe en S gracieuse
    puffs = [
        # (along_side, along_len, radius_side, radius_len, radius_thick)
        (0.032, 0.000, 0.026, 0.022, 0.015),
        (0.056, -0.024, 0.032, 0.028, 0.017),
        (0.044, -0.056, 0.026, 0.024, 0.014),
        (0.024, -0.078, 0.018, 0.020, 0.011),
        (0.042, 0.028, 0.021, 0.020, 0.013),
        (0.020, 0.044, 0.015, 0.015, 0.010),
    ]
    ax, ay, az = anchor
    for i, (ps, pl, rs, rl, rt) in enumerate(puffs):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        for v in bm.verts:
            # Leger pincement stylise anime sur les bords des volutes
            ripple = 1.0 + 0.08 * math.sin(v.co.x * 3.0 + i) * math.cos(v.co.y * 3.0 - i)
            if plane == "XY":
                vx = v.co.x * rs * scale * ripple + ps * side_sign * scale + ax
                vy = v.co.y * rl * scale * ripple + pl * y_dir * scale + ay
                vz = v.co.z * rt * scale + az
            else:
                vx = v.co.x * rs * scale * ripple + ps * side_sign * scale + ax
                vy = v.co.z * rt * scale + ay
                vz = v.co.y * rl * scale * ripple - pl * scale + az
            v.co = Vector((vx, vy, vz))
        parts.append(new_mesh_obj(f"{prefix}_Puff{i}", bm, MAT_CLOUD_WHITE, smooth=True))

    # Petite plume/volute bleu pastel en contraste doux a la base
    bm_acc = bmesh.new()
    bmesh.ops.create_icosphere(bm_acc, subdivisions=2, radius=1.0)
    for v in bm_acc.verts:
        if plane == "XY":
            v.co = Vector((
                v.co.x * 0.018 * scale + 0.022 * side_sign * scale + ax,
                v.co.y * 0.032 * scale - 0.016 * y_dir * scale + ay,
                v.co.z * 0.010 * scale + az,
            ))
        else:
            v.co = Vector((
                v.co.x * 0.018 * scale + 0.022 * side_sign * scale + ax,
                v.co.z * 0.010 * scale + ay,
                v.co.y * 0.032 * scale + 0.016 * scale + az,
            ))
    parts.append(new_mesh_obj(f"{prefix}_BlueAccent", bm_acc, MAT_SKY_PASTEL, smooth=True))
    return parts


def build_half_blade_parts(prefix, curve_sign=1.0, y_shift=0.0, length_scale=1.0, flip_y=False, include_wing=True):
    """
    Construit une demi-lame fidele a img_6.png + img_3.png :
    - Origine locale au centre du manche (avant y_shift / flip_y)
    - Manche carbone noir (longueur ~0.20m) avec nervures argent & bagues metalliques
    - Garde avec eperon metallique + cristal losange bleu + ornement aile/nuage blanc
    - Lame croissant effilee en acier blanc/argent avec talon anguleux + 2e gemme bleue
      + pointe crochue avec 3e micro-gemme bleue !
    """
    parts = []
    # flip_y=False -> y_loc negatif (-0.694) reste sur Blender -Y (= glTF +Z) !
    # flip_y=True  -> miroir sur Blender +Y (= glTF -Z) pour la moitie basse de FX_BladeCombined !
    dir_y = -1.0 if flip_y else 1.0

    def map_pt(x, y, z):
        return (x * curve_sign, y * dir_y * length_scale + y_shift, z)

    # 1. Manche carbone noir (y in [-0.10, +0.10] avant map_pt -> centre a y=0)
    grip_len = 0.195 * length_scale
    grip_bm = bmesh.new()
    g_steps = 10
    g_segs = 12
    g_rings = []
    for i in range(g_steps + 1):
        u = i / g_steps
        y_loc = 0.095 - u * 0.195  # de +0.095 (pommeau) a -0.100 (collier garde)
        # Leger cintrage ergonomique au milieu du manche
        waist = 1.0 - 0.12 * math.sin(u * math.pi)
        rx = 0.0175 * waist
        rz = 0.0145 * waist
        ring = []
        for k in range(g_segs):
            a = (k / g_segs) * math.pi * 2.0
            px, py, pz = map_pt(math.cos(a) * rx, y_loc, math.sin(a) * rz)
            ring.append(grip_bm.verts.new((px, py, pz)))
        g_rings.append(ring)
    for i in range(g_steps):
        a, b = g_rings[i], g_rings[i + 1]
        for k in range(g_segs):
            kn = (k + 1) % g_segs
            grip_bm.faces.new((a[k], a[kn], b[kn], b[k]))
    # Caps
    grip_bm.faces.new(g_rings[0][::-1])
    grip_bm.faces.new(g_rings[-1])
    parts.append(new_mesh_obj(f"{prefix}_Grip", grip_bm, MAT_CARBON))

    # Nervures longitudinales argent/blanc le long du manche (signature img_6.png!)
    for rib_ang in (0.0, math.pi, math.pi * 0.5, -math.pi * 0.5):
        rbm = bmesh.new()
        r_steps = 6
        rrings = []
        for i in range(r_steps + 1):
            u = i / r_steps
            y_loc = 0.082 - u * 0.168
            waist = 1.0 - 0.12 * math.sin(u * math.pi)
            cx = math.cos(rib_ang) * 0.0178 * waist
            cz = math.sin(rib_ang) * 0.0148 * waist
            rad = 0.0024
            ring = []
            for k in range(5):
                ka = (k / 5.0) * math.pi * 2.0
                px, py, pz = map_pt(cx + math.cos(ka) * rad, y_loc, cz + math.sin(ka) * rad)
                ring.append(rbm.verts.new((px, py, pz)))
            rrings.append(ring)
        for i in range(r_steps):
            a, b = rrings[i], rrings[i + 1]
            for k in range(5):
                kn = (k + 1) % 5
                rbm.faces.new((a[k], a[kn], b[kn], b[k]))
        parts.append(new_mesh_obj(f"{prefix}_Rib", rbm, MAT_STEEL))

    # Bagues metalliques (pommeau + collier garde)
    collar_specs = [
        (0.095, 0.0205, 0.006, MAT_STEEL),
        (0.085, 0.0195, 0.004, MAT_INK),
        (-0.098, 0.0225, 0.007, MAT_STEEL),
        (-0.110, 0.0245, 0.006, MAT_INK),
        (-0.122, 0.0215, 0.006, MAT_STEEL),
        (-0.156, 0.0195, 0.005, MAT_STEEL),
    ]
    for idx_c, (cy_loc, rad, minor, mat) in enumerate(collar_specs):
        cbm = bmesh.new()
        segs, tsegs = 16, 6
        crings = []
        for i in range(segs):
            a = (i / segs) * math.pi * 2.0
            ca, sa = math.cos(a), math.sin(a)
            ring = []
            for k in range(tsegs):
                ka = (k / tsegs) * math.pi * 2.0
                rr = rad + math.cos(ka) * minor
                yy = cy_loc + math.sin(ka) * minor
                px, py, pz = map_pt(ca * rr, yy, sa * rr * 0.85)
                ring.append(cbm.verts.new((px, py, pz)))
            crings.append(ring)
        for i in range(segs):
            a, b = crings[i], crings[(i + 1) % segs]
            for k in range(tsegs):
                kn = (k + 1) % tsegs
                cbm.faces.new((a[k], a[kn], b[kn], b[k]))
        parts.append(new_mesh_obj(f"{prefix}_Collar{idx_c}", cbm, mat))

    # 2. Bloc de garde & eperon metallique lateral (-X) + Gemme losange bleue de garde
    guard_bm = bmesh.new()
    # Corps hexagonal de la garde autour de y = -0.138
    g_pts = [
        (-0.028, -0.118, 0.015),
        (0.024, -0.118, 0.015),
        (0.020, -0.162, 0.013),
        (-0.022, -0.162, 0.013),
    ]
    top_f = [guard_bm.verts.new(map_pt(x, y, z)) for (x, y, z) in g_pts]
    bot_f = [guard_bm.verts.new(map_pt(x, y, -z)) for (x, y, z) in g_pts]
    guard_bm.faces.new(top_f)
    guard_bm.faces.new(bot_f[::-1])
    for k in range(4):
        kn = (k + 1) % 4
        guard_bm.faces.new((top_f[k], bot_f[k], bot_f[kn], top_f[kn]))
    parts.append(new_mesh_obj(f"{prefix}_GuardBox", guard_bm, MAT_INK, smooth=False))

    # Eperon metallique acere pointant sur le dos (-X) comme dans img_6.png
    spur_bm = bmesh.new()
    s_base = [
        spur_bm.verts.new(map_pt(-0.020, -0.132, 0.008)),
        spur_bm.verts.new(map_pt(-0.020, -0.146, 0.008)),
        spur_bm.verts.new(map_pt(-0.020, -0.146, -0.008)),
        spur_bm.verts.new(map_pt(-0.020, -0.132, -0.008)),
    ]
    s_tip = spur_bm.verts.new(map_pt(-0.068, -0.139, 0.0))
    for k in range(4):
        kn = (k + 1) % 4
        spur_bm.faces.new((s_base[k], s_base[kn], s_tip))
    spur_bm.faces.new(s_base[::-1])
    parts.append(new_mesh_obj(f"{prefix}_GuardSpur", spur_bm, MAT_STEEL, smooth=False))

    # 1ere Gemme losange bleu ciel au coeur de la garde (visible sur les deux faces)
    parts.append(
        make_diamond_gem(
            f"{prefix}_HiltGem",
            map_pt(0.0, -0.139, 0.0),
            sx=0.022,
            sy=0.030 * length_scale,
            sz=0.023,
            mat=MAT_CRYSTAL_BLUE,
        )
    )

    # 3. Lame croissant sculptee (profil exact de img_6.png, legerement plus expressive pour lecture 2.5D !)
    # Points (x_spine, x_edge, y_loc, ridge_thick, ridge_ratio)
    blade_profile = [
        # Cou etroit au-dessus de la garde
        (-0.018,  0.017, -0.160, 0.012, 0.50),
        (-0.024,  0.025, -0.205, 0.013, 0.48),
        # Talon anguleux caracteristique + renfoncement pour la 2e gemme bleue !
        (-0.054,  0.052, -0.242, 0.015, 0.42),
        (-0.048,  0.042, -0.270, 0.014, 0.44),
        # Large ventre du croissant qui s'incurve elegamment vers +X
        (-0.036,  0.054, -0.325, 0.013, 0.42),
        (-0.014,  0.076, -0.385, 0.012, 0.42),
        ( 0.016,  0.104, -0.448, 0.011, 0.44),
        ( 0.054,  0.136, -0.508, 0.010, 0.46),
        ( 0.100,  0.172, -0.562, 0.0085, 0.48),
        ( 0.152,  0.208, -0.610, 0.007, 0.50),
        ( 0.208,  0.242, -0.648, 0.0055, 0.52),
        # Effilement vers la pointe crochue
        ( 0.260,  0.274, -0.674, 0.004, 0.50),
        ( 0.292,  0.297, -0.686, 0.002, 0.50),
    ]

    # Construction de la lame principale (acier blanc-argent biseaute en losange net)
    bbm = bmesh.new()
    rings = []
    for (xs, xe, yl, th, rr) in blade_profile:
        xr = xs + (xe - xs) * rr
        v_sp = bbm.verts.new(map_pt(xs, yl, 0.0))
        v_up = bbm.verts.new(map_pt(xr, yl, th))
        v_ed = bbm.verts.new(map_pt(xe, yl, 0.0))
        v_dn = bbm.verts.new(map_pt(xr, yl, -th))
        rings.append([v_sp, v_up, v_ed, v_dn])

    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bbm.faces.new((a[k], a[kn], b[kn], b[k]))
    # Fermer base et pointe
    bbm.faces.new(rings[0][::-1])
    tip_pt = bbm.verts.new(map_pt(0.312, -0.694, 0.0))
    for k in range(4):
        kn = (k + 1) % 4
        bbm.faces.new((rings[-1][k], rings[-1][kn], tip_pt))
    parts.append(new_mesh_obj(f"{prefix}_BladeSteel", bbm, MAT_STEEL, smooth=False))

    # Liseret tranchant brillant (blanc-cyan lumineux le long du fil interieur)
    ebm = bmesh.new()
    erings = []
    for (xs, xe, yl, th, rr) in blade_profile[2:]:
        xi = xe - (xe - xs) * 0.24
        v_in_u = ebm.verts.new(map_pt(xi, yl, th * 0.55))
        v_ed = ebm.verts.new(map_pt(xe + 0.005, yl, 0.0))
        v_in_d = ebm.verts.new(map_pt(xi, yl, -th * 0.55))
        erings.append([v_in_u, v_ed, v_in_d])
    for i in range(len(erings) - 1):
        a, b = erings[i], erings[i + 1]
        for k in range(3):
            kn = (k + 1) % 3
            ebm.faces.new((a[k], a[kn], b[kn], b[k]))
    parts.append(new_mesh_obj(f"{prefix}_BladeEdge", ebm, MAT_STEEL_EDGE, smooth=False))

    # Ligne d'ombre/gorge metallique bleutee le long du dos (pour le relief anime cel-shaded!)
    sbm = bmesh.new()
    srings = []
    for (xs, xe, yl, th, rr) in blade_profile[2:-1]:
        x1 = xs + (xe - xs) * 0.06
        x2 = xs + (xe - xs) * 0.34
        srings.append([
            sbm.verts.new(map_pt(x1, yl, th * 0.62)),
            sbm.verts.new(map_pt(x2, yl, th * 0.96)),
            sbm.verts.new(map_pt(x2, yl, -th * 0.96)),
            sbm.verts.new(map_pt(x1, yl, -th * 0.62)),
        ])
    for i in range(len(srings) - 1):
        a, b = srings[i], srings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            sbm.faces.new((a[k], a[kn], b[kn], b[k]))
    parts.append(new_mesh_obj(f"{prefix}_BladeRidge", sbm, MAT_STEEL_SHADOW, smooth=False))

    # Petit crochet-finial en bout de lame (detail signature de img_6.png!)
    hook_bm = bmesh.new()
    h_p0 = hook_bm.verts.new(map_pt(0.282, -0.680, 0.005))
    h_p1 = hook_bm.verts.new(map_pt(0.312, -0.694, 0.0))
    h_p2 = hook_bm.verts.new(map_pt(0.302, -0.650, 0.0))
    h_p3 = hook_bm.verts.new(map_pt(0.282, -0.680, -0.005))
    hook_bm.faces.new((h_p0, h_p1, h_p2))
    hook_bm.faces.new((h_p3, h_p2, h_p1))
    hook_bm.faces.new((h_p0, h_p2, h_p3))
    parts.append(new_mesh_obj(f"{prefix}_TipHook", hook_bm, MAT_STEEL_EDGE, smooth=False))

    # 2e Gemme losange bleu ciel au talon anguleux de la lame !
    parts.append(
        make_diamond_gem(
            f"{prefix}_MidGem",
            map_pt(-0.018, -0.244, 0.0),
            sx=0.018,
            sy=0.025 * length_scale,
            sz=0.020,
            mat=MAT_CRYSTAL_BLUE,
        )
    )
    # 3e micro-gemme bleu ciel dans le crochet de pointe !
    parts.append(
        make_diamond_gem(
            f"{prefix}_TipGem",
            map_pt(0.298, -0.674, 0.0),
            sx=0.0085,
            sy=0.011 * length_scale,
            sz=0.0085,
            mat=MAT_SKY_NEON,
        )
    )

    # 4. Ornement nuage/aile blanc sculpte sur la garde (img_3.png)
    if include_wing:
        wing_anchor = map_pt(-0.020, -0.125, 0.0)
        parts.extend(
            build_cloud_wing_parts(
                f"{prefix}_Wing",
                anchor=wing_anchor,
                side_sign=-curve_sign,
                scale=0.92 * length_scale,
                plane="XY",
                y_dir=dir_y,
            )
        )

    return parts


# =========================================================
# 1, 2, 3. FX_BladeHalfA, FX_BladeHalfB, FX_BladeCombined
# =========================================================
def build_blade_half_a():
    # Origine au centre du manche, lame sur Blender -Y (= glTF +Z), courbe vers +X (~0.79m total)
    parts = build_half_blade_parts("BladeA", curve_sign=1.0, y_shift=0.0, length_scale=1.0, flip_y=False, include_wing=True)
    return join_and_name(parts, "FX_BladeHalfA")


def build_blade_half_b():
    # Seconde demi-lame assortie (courbe miroir vers -X, origine au centre du manche, lame sur glTF +Z)
    parts = build_half_blade_parts("BladeB", curve_sign=-1.0, y_shift=0.0, length_scale=1.0, flip_y=False, include_wing=True)
    return join_and_name(parts, "FX_BladeHalfB")


def build_blade_combined():
    # Double-lame complete ~1.50m centree sur le coupleur central (y=0 -> glTF z=0) :
    # Moitie haute sur Blender -Y / +X (-> glTF +Z / +X)
    # Moitie basse sur Blender +Y / -X (-> glTF -Z / -X)
    parts = []
    half_shift = 0.095
    scale_comb = 0.95  # 2 * (0.095 + 0.694) * 0.95 ~= 1.50 m !
    parts.extend(
        build_half_blade_parts("CombTop", curve_sign=1.0, y_shift=-half_shift * scale_comb, length_scale=scale_comb, flip_y=False, include_wing=True)
    )
    parts.extend(
        build_half_blade_parts("CombBot", curve_sign=-1.0, y_shift=half_shift * scale_comb, length_scale=scale_comb, flip_y=True, include_wing=True)
    )

    # Bague centrale de jonction (coupleur argente + anneau bleu ciel lumineux au centre du double manche)
    for rad, minor, y_off, mat in (
        (0.023, 0.007, 0.0, MAT_STEEL),
        (0.0245, 0.004, 0.0, MAT_SKY_NEON),
        (0.021, 0.005, -0.012, MAT_INK),
        (0.021, 0.005, 0.012, MAT_INK),
    ):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=rad,
            minor_radius=minor,
            major_segments=18,
            minor_segments=8,
            location=(0.0, y_off, 0.0),
            rotation=(math.radians(90), 0.0, 0.0),
        )
        ring = bpy.context.active_object
        ring.data.materials.append(mat)
        parts.append(ring)

    return join_and_name(parts, "FX_BladeCombined")


# =========================================================
# 4. FX_SlashArc : LAME CROISSANT D'ENERGIE 3D (BLEU CIEL / BLANC / ENCRE)
# =========================================================
def build_slash_arc_3d():
    parts = []

    def make_crescent(r_outer, r_inner, thickness, angle_span, mat, y_twist=0.0):
        bm = bmesh.new()
        steps = 30
        rings = []
        for i in range(steps + 1):
            u = i / steps
            ang = -angle_span * 0.5 + u * angle_span
            taper = math.sin(u * math.pi) ** 0.68
            r_mid = (r_outer + r_inner) * 0.5
            half_w = (r_outer - r_inner) * 0.5 * (0.08 + 0.92 * taper)
            half_t = thickness * 0.5 * (0.12 + 0.88 * taper)
            ca, sa = math.cos(ang), math.sin(ang)
            twist = y_twist * math.sin(u * math.pi)
            p_out = Vector(((r_mid + half_w) * ca, twist, (r_mid + half_w) * sa))
            p_in = Vector(((r_mid - half_w) * ca, -twist, (r_mid - half_w) * sa))
            p_f = Vector((r_mid * ca, -half_t, r_mid * sa))
            p_b = Vector((r_mid * ca, half_t, r_mid * sa))
            rings.append([bm.verts.new(p_out), bm.verts.new(p_f), bm.verts.new(p_in), bm.verts.new(p_b)])

        for i in range(steps):
            a, b = rings[i], rings[i + 1]
            for k in range(4):
                kn = (k + 1) % 4
                bm.faces.new((a[k], a[kn], b[kn], b[k]))
        return new_mesh_obj("SlashCrescent", bm, mat)

    # Traits ultra-fins et tranchants (grand rayon ~1.05m mais ruban fin style anime, zero bande epaisse !)
    parts.append(make_crescent(1.050, 1.016, 0.022, math.radians(164), MAT_WHITE_CORE, 0.0))
    parts.append(make_crescent(1.028, 0.955, 0.028, math.radians(158), MAT_SKY_NEON, 0.022))
    parts.append(make_crescent(0.962, 0.942, 0.016, math.radians(146), MAT_INK, 0.010))
    parts.append(make_crescent(0.905, 0.875, 0.014, math.radians(118), MAT_SKY_PASTEL, -0.024))
    return join_and_name(parts, "FX_SlashArc")


# =========================================================
# 5. FX_PierceLance : LANCE / CONE D'ESTOC BRISE-GARDE (SUR +X)
# =========================================================
def build_pierce_lance_3d():
    parts = []
    lance_len = 1.48

    # 1. Coeur de lance cristallin ultra-acere (blanc brillant, pointe sur +X)
    cbm = bmesh.new()
    segs = 8
    v_tip = cbm.verts.new((lance_len, 0.0, 0.0))
    v_tail = cbm.verts.new((-0.08, 0.0, 0.0))
    ring_mid = []
    ring_base = []
    for k in range(segs):
        a = (k / segs) * math.pi * 2.0
        r_m = 0.085 if k % 2 == 0 else 0.052
        r_b = 0.045
        ring_mid.append(cbm.verts.new((0.30, math.cos(a) * r_m, math.sin(a) * r_m)))
        ring_base.append(cbm.verts.new((0.02, math.cos(a) * r_b, math.sin(a) * r_b)))
    for k in range(segs):
        kn = (k + 1) % segs
        cbm.faces.new((ring_mid[k], ring_mid[kn], v_tip))
        cbm.faces.new((ring_base[k], ring_base[kn], ring_mid[kn], ring_mid[k]))
        cbm.faces.new((v_tail, ring_base[kn], ring_base[k]))
    parts.append(new_mesh_obj("PierceCore", cbm, MAT_WHITE_CORE, smooth=False))

    # 2. Enveloppe conique d'energie bleu ciel translucide (onde de choc perce-garde)
    ebm = bmesh.new()
    l_steps = 12
    r_segs = 18
    erigs = []
    for i in range(l_steps + 1):
        u = i / l_steps
        x = u * lance_len
        # S'ouvre rapidement puis s'effile en pointe aigue
        r = (0.28 * (1.0 - u) ** 0.72) * (0.28 + 0.72 * math.sin(min(1.0, u * 3.2) * math.pi * 0.5))
        ring = []
        for k in range(r_segs):
            a = (k / r_segs) * math.pi * 2.0
            flute = 1.0 + 0.12 * math.sin(a * 6.0 - u * 10.0)
            ring.append(ebm.verts.new((x, math.cos(a) * r * flute, math.sin(a) * r * flute)))
        erigs.append(ring)
    for i in range(l_steps):
        a, b = erigs[i], erigs[i + 1]
        for k in range(r_segs):
            kn = (k + 1) % r_segs
            ebm.faces.new((a[k], a[kn], b[kn], b[k]))
    parts.append(new_mesh_obj("PierceCone", ebm, MAT_SKY_GLOW))

    # 3. Double nervure spiralee (bleu ciel intense + eclat dore/cyan d'alerte Brise-Garde !)
    for phase, mat, r_mul, tube_base in (
        (0.0, MAT_SKY_NEON, 1.05, 0.022),
        (math.pi, MAT_GOLD_GLINT, 0.96, 0.016),
    ):
        hbm = bmesh.new()
        h_steps = 38
        hrings = []
        for i in range(h_steps + 1):
            u = i / h_steps
            x = 0.04 + u * (lance_len - 0.08)
            ang = u * math.pi * 5.5 + phase
            rad = (0.26 * (1.0 - u) ** 0.78) * r_mul
            cy = math.cos(ang) * rad
            cz = math.sin(ang) * rad
            tr = tube_base * (1.0 - u * 0.72)
            ring = []
            for k in range(6):
                ka = (k / 6.0) * math.pi * 2.0
                ring.append(hbm.verts.new((x, cy + math.cos(ka) * tr, cz + math.sin(ka) * tr)))
            hrings.append(ring)
        for i in range(h_steps):
            a, b = hrings[i], hrings[i + 1]
            for k in range(6):
                kn = (k + 1) % 6
                hbm.faces.new((a[k], a[kn], b[kn], b[k]))
        parts.append(new_mesh_obj("PierceSpiral", hbm, mat))

    # 4. Anneaux d'impact choc a la base de l'estoc (telegraphe or/cyan + bleu)
    for x_pos, maj_r, min_r, mat in (
        (0.16, 0.30, 0.018, MAT_SKY_NEON),
        (0.32, 0.22, 0.014, MAT_GOLD_GLINT),
        (0.54, 0.14, 0.010, MAT_WHITE_CORE),
    ):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=maj_r,
            minor_radius=min_r,
            major_segments=24,
            minor_segments=8,
            location=(x_pos, 0.0, 0.0),
            rotation=(0.0, math.radians(90), 0.0),
        )
        t = bpy.context.active_object
        t.data.materials.append(mat)
        parts.append(t)

    return join_and_name(parts, "FX_PierceLance")


# =========================================================
# 6. FX_CounterCross : CROIX X LUMINEUSE + ANNEAU LOSANGE (CONTRE)
# =========================================================
def build_counter_cross_3d():
    parts = []

    def make_x_blade(angle_deg, length, width, thick, mat):
        bm = bmesh.new()
        rad = math.radians(angle_deg)
        ca, sa = math.cos(rad), math.sin(rad)
        # Lame losange allongee dans le plan XZ (-> glTF XY)
        pts = [
            (length * 0.5, 0.0, 0.0),
            (0.0, 0.0, width * 0.5),
            (-length * 0.5, 0.0, 0.0),
            (0.0, 0.0, -width * 0.5),
        ]
        ring = []
        for (px, py, pz) in pts:
            rx = px * ca - pz * sa
            rz = px * sa + pz * ca
            ring.append(bm.verts.new((rx, py, rz)))
        vf = bm.verts.new((0.0, -thick, 0.0))
        vb = bm.verts.new((0.0, thick, 0.0))
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((vf, ring[k], ring[kn]))
            bm.faces.new((vb, ring[kn], ring[k]))
        return new_mesh_obj("CounterBlade", bm, mat, smooth=False)

    # Deux lames croisees en X a 45 deg / -45 deg (triple couche encre + bleu neon + coeur blanc)
    for ang in (45.0, -45.0):
        parts.append(make_x_blade(ang, 1.16, 0.185, 0.020, MAT_INK))
        parts.append(make_x_blade(ang, 1.10, 0.145, 0.032, MAT_SKY_NEON))
        parts.append(make_x_blade(ang, 0.92, 0.072, 0.046, MAT_WHITE_CORE))

    # Anneau losange protecteur (cadre diamant 4 cotes biseaute dans XZ -> glTF XY)
    for r_out, r_in, thick, mat in (
        (0.56, 0.49, 0.022, MAT_SKY_PASTEL),
        (0.535, 0.505, 0.030, MAT_WHITE_CORE),
    ):
        dbm = bmesh.new()
        corners_out, corners_in = [], []
        for i in range(4):
            a = (i / 4.0) * math.pi * 2.0
            ca, sa = math.cos(a), math.sin(a)
            corners_out.append((ca * r_out, sa * r_out))
            corners_in.append((ca * r_in, sa * r_in))
        vo_f = [dbm.verts.new((x, -thick, z)) for (x, z) in corners_out]
        vo_b = [dbm.verts.new((x, thick, z)) for (x, z) in corners_out]
        vi_f = [dbm.verts.new((x, -thick, z)) for (x, z) in corners_in]
        vi_b = [dbm.verts.new((x, thick, z)) for (x, z) in corners_in]
        for i in range(4):
            j = (i + 1) % 4
            dbm.faces.new((vo_f[i], vo_f[j], vi_f[j], vi_f[i]))
            dbm.faces.new((vi_b[i], vi_b[j], vo_b[j], vo_b[i]))
            dbm.faces.new((vo_f[i], vo_b[i], vo_b[j], vo_f[j]))
            dbm.faces.new((vi_b[i], vi_f[i], vi_f[j], vi_b[j]))
        parts.append(new_mesh_obj("CounterDiamondRing", dbm, mat, smooth=False))

    # 4 gemmes cardinales + noyau central eclatant
    for i in range(4):
        a = (i / 4.0) * math.pi * 2.0
        parts.append(make_diamond_gem(f"CounterNode{i}", (math.cos(a) * 0.525, 0.0, math.sin(a) * 0.525), 0.032, 0.024, 0.032, MAT_CRYSTAL_BLUE))
    parts.append(make_diamond_gem("CounterCenter", (0.0, 0.0, 0.0), 0.068, 0.052, 0.068, MAT_WHITE_CORE))

    return join_and_name(parts, "FX_CounterCross")


# =========================================================
# 7. FX_BladeSpinRing : HALO CIRCULAIRE DE VITESSE (LAMES LANCEES)
# =========================================================
def build_blade_spin_ring_3d():
    parts = []

    # Anneau de flou de mouvement translucide dans le plan XZ (-> glTF XY)
    bm = bmesh.new()
    segs = 36
    r_out, r_in, thick = 0.48, 0.34, 0.016
    vo_f, vo_b, vi_f, vi_b = [], [], [], []
    for i in range(segs):
        a = (i / segs) * math.pi * 2.0
        ca, sa = math.cos(a), math.sin(a)
        vo_f.append(bm.verts.new((ca * r_out, -thick, sa * r_out)))
        vo_b.append(bm.verts.new((ca * r_out, thick, sa * r_out)))
        vi_f.append(bm.verts.new((ca * r_in, -thick * 0.5, sa * r_in)))
        vi_b.append(bm.verts.new((ca * r_in, thick * 0.5, sa * r_in)))
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new((vo_f[i], vo_f[j], vi_f[j], vi_f[i]))
        bm.faces.new((vi_b[i], vi_b[j], vo_b[j], vo_b[i]))
        bm.faces.new((vo_f[i], vo_b[i], vo_b[j], vo_f[j]))
        bm.faces.new((vi_b[i], vi_f[i], vi_f[j], vi_b[j]))
    parts.append(new_mesh_obj("SpinHaloBand", bm, MAT_SKY_GLOW))

    # 2 croissants opposes de trainees blanches/bleu vif pour lire la rotation instantanement !
    for phase_deg, r_o, r_i, th, mat in (
        (0.0, 0.50, 0.40, 0.026, MAT_WHITE_CORE),
        (180.0, 0.50, 0.40, 0.026, MAT_WHITE_CORE),
        (90.0, 0.47, 0.39, 0.022, MAT_SKY_NEON),
        (270.0, 0.47, 0.39, 0.022, MAT_SKY_NEON),
        (30.0, 0.52, 0.49, 0.014, MAT_INK),
        (210.0, 0.52, 0.49, 0.014, MAT_INK),
    ):
        sbm = bmesh.new()
        steps = 16
        span = math.radians(115)
        start_a = math.radians(phase_deg)
        rings = []
        for i in range(steps + 1):
            u = i / steps
            a = start_a + u * span
            taper = math.sin(u * math.pi) ** 0.75
            rm = (r_o + r_i) * 0.5
            hw = (r_o - r_i) * 0.5 * (0.1 + 0.9 * taper)
            ht = th * 0.5 * (0.15 + 0.85 * taper)
            ca, sa = math.cos(a), math.sin(a)
            rings.append([
                sbm.verts.new(((rm + hw) * ca, 0.0, (rm + hw) * sa)),
                sbm.verts.new((rm * ca, -ht, rm * sa)),
                sbm.verts.new(((rm - hw) * ca, 0.0, (rm - hw) * sa)),
                sbm.verts.new((rm * ca, ht, rm * sa)),
            ])
        for i in range(steps):
            a, b = rings[i], rings[i + 1]
            for k in range(4):
                kn = (k + 1) % 4
                sbm.faces.new((a[k], a[kn], b[kn], b[k]))
        parts.append(new_mesh_obj("SpinStreak", sbm, mat))

    return join_and_name(parts, "FX_BladeSpinRing")


# =========================================================
# 8. FX_LockReticle : VISEUR CELESTE 4 BRANCHES (LAME CELESTE APEX)
# =========================================================
def build_lock_reticle_3d():
    parts = []

    # 4 fleches celestes pointant vers le centre (plan XZ -> glTF XY)
    for i in range(4):
        a = (i / 4.0) * math.pi * 2.0
        ca, sa = math.cos(a), math.sin(a)
        px, pz = -sa, ca  # perpendiculaire
        bm = bmesh.new()
        tip = bm.verts.new((ca * 0.14, 0.0, sa * 0.14))
        tail = bm.verts.new((ca * 0.56, 0.0, sa * 0.56))
        side_l = bm.verts.new((ca * 0.36 + px * 0.068, 0.0, sa * 0.36 + pz * 0.068))
        side_r = bm.verts.new((ca * 0.36 - px * 0.068, 0.0, sa * 0.36 - pz * 0.068))
        vf = bm.verts.new((ca * 0.34, -0.026, sa * 0.34))
        vb = bm.verts.new((ca * 0.34, 0.026, sa * 0.34))
        for p1, p2 in ((tip, side_l), (side_l, tail), (tail, side_r), (side_r, tip)):
            bm.faces.new((vf, p1, p2))
            bm.faces.new((vb, p2, p1))
        parts.append(new_mesh_obj(f"ReticleArrow{i}", bm, MAT_WHITE_CORE if i % 2 == 0 else MAT_SKY_NEON, smooth=False))

    # Cadre losange rotatif a 45 deg
    dbm = bmesh.new()
    r_o, r_i, th = 0.38, 0.33, 0.018
    vo_f, vo_b, vi_f, vi_b = [], [], [], []
    for i in range(4):
        a = (i / 4.0) * math.pi * 2.0 + math.pi * 0.25
        ca, sa = math.cos(a), math.sin(a)
        vo_f.append(dbm.verts.new((ca * r_o, -th, sa * r_o)))
        vo_b.append(dbm.verts.new((ca * r_o, th, sa * r_o)))
        vi_f.append(dbm.verts.new((ca * r_i, -th, sa * r_i)))
        vi_b.append(dbm.verts.new((ca * r_i, th, sa * r_i)))
    for i in range(4):
        j = (i + 1) % 4
        dbm.faces.new((vo_f[i], vo_f[j], vi_f[j], vi_f[i]))
        dbm.faces.new((vi_b[i], vi_b[j], vo_b[j], vo_b[i]))
        dbm.faces.new((vo_f[i], vo_b[i], vo_b[j], vo_f[j]))
        dbm.faces.new((vi_b[i], vi_f[i], vi_f[j], vi_b[j]))
    parts.append(new_mesh_obj("ReticleDiamond", dbm, MAT_SKY_NEON, smooth=False))

    # Anneau exterieur fin bleu ciel + petite etoile centrale eclatante
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.45,
        minor_radius=0.011,
        major_segments=32,
        minor_segments=8,
        location=(0.0, 0.0, 0.0),
        rotation=(math.radians(90), 0.0, 0.0),
    )
    outer_ring = bpy.context.active_object
    outer_ring.data.materials.append(MAT_SKY_PASTEL)
    parts.append(outer_ring)

    # Etoile centrale 4 branches
    cbm = bmesh.new()
    ring = []
    for i in range(8):
        a = (i / 8.0) * math.pi * 2.0
        r = 0.115 if i % 2 == 0 else 0.032
        ring.append(cbm.verts.new((math.cos(a) * r, 0.0, math.sin(a) * r)))
    vf = cbm.verts.new((0.0, -0.028, 0.0))
    vb = cbm.verts.new((0.0, 0.028, 0.0))
    for i in range(8):
        j = (i + 1) % 8
        cbm.faces.new((vf, ring[i], ring[j]))
        cbm.faces.new((vb, ring[j], ring[i]))
    parts.append(new_mesh_obj("ReticleCoreStar", cbm, MAT_WHITE_CORE, smooth=False))

    return join_and_name(parts, "FX_LockReticle")


# =========================================================
# 9. FX_DuoAuraRing : HALO CHOREGRAPHIQUE AU SOL (SUPER DUO 10s)
# =========================================================
def build_duo_aura_ring_3d():
    parts = []
    # Plan horizontal Blender XY a z ~ 0.03 (-> glTF XZ ground plane a y ~ 0.03!)

    # Anneau principal bleu ciel neon + anneau fin blanc interieur + anneau exterieur pastel
    for maj_r, min_r, z_off, mat in (
        (0.72, 0.020, 0.030, MAT_SKY_NEON),
        (0.60, 0.012, 0.032, MAT_WHITE_CORE),
        (0.80, 0.009, 0.026, MAT_SKY_PASTEL),
    ):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=maj_r,
            minor_radius=min_r,
            major_segments=44,
            minor_segments=8,
            location=(0.0, 0.0, z_off),
        )
        t = bpy.context.active_object
        t.data.materials.append(mat)
        parts.append(t)

    # Disque translucide doux au sol
    dbm = bmesh.new()
    segs = 36
    r_o, r_i = 0.71, 0.18
    vo = [dbm.verts.new((math.cos(i / segs * math.pi * 2) * r_o, math.sin(i / segs * math.pi * 2) * r_o, 0.020)) for i in range(segs)]
    vi = [dbm.verts.new((math.cos(i / segs * math.pi * 2) * r_i, math.sin(i / segs * math.pi * 2) * r_i, 0.020)) for i in range(segs)]
    for i in range(segs):
        j = (i + 1) % segs
        dbm.faces.new((vo[i], vo[j], vi[j], vi[i]))
    parts.append(new_mesh_obj("DuoFloorDisc", dbm, MAT_AURA_DISC))

    # 6 petites etoiles 4 branches choregraphiques autour du halo
    for idx in range(6):
        ang = (idx / 6.0) * math.pi * 2.0
        sx = math.cos(ang) * 0.72
        sy = math.sin(ang) * 0.72
        sz = 0.055 if idx % 2 == 0 else 0.038
        sbm = bmesh.new()
        s_ring = []
        r_out = 0.078 if idx % 2 == 0 else 0.056
        r_in = r_out * 0.28
        for i in range(8):
            a = (i / 8.0) * math.pi * 2.0 + ang
            r = r_out if i % 2 == 0 else r_in
            s_ring.append(sbm.verts.new((sx + math.cos(a) * r, sy + math.sin(a) * r, sz)))
        vt = sbm.verts.new((sx, sy, sz + 0.022))
        vb = sbm.verts.new((sx, sy, sz - 0.014))
        for i in range(8):
            j = (i + 1) % 8
            sbm.faces.new((vt, s_ring[i], s_ring[j]))
            sbm.faces.new((vb, s_ring[j], s_ring[i]))
        parts.append(new_mesh_obj(f"DuoStar{idx}", sbm, MAT_WHITE_CORE if idx % 2 == 0 else MAT_SKY_PASTEL, smooth=False))

    return join_and_name(parts, "FX_DuoAuraRing")


# =========================================================
# 10. FX_WingOrnament : CHARME NUAGE/AILE BLANC STYLIZE
# =========================================================
def build_wing_ornament_3d():
    parts = []
    # Paire d'ailes-nuages anime deployee (3 pennes courbeees par cote + volute nuageuse + gemme centrale)
    for side in (-1.0, 1.0):
        feathers = [
            # (len_x, lift_z, width, thick, tilt_deg)
            (0.28,  0.10, 0.052, 0.022,  24.0),
            (0.24,  0.01, 0.044, 0.018,   2.0),
            (0.18, -0.07, 0.036, 0.015, -20.0),
        ]
        for idx, (lx, lz, w, th, tilt) in enumerate(feathers):
            bm = bmesh.new()
            steps = 8
            rings = []
            for i in range(steps + 1):
                u = i / steps
                x = side * (0.03 + u * lx)
                z = lz * (0.35 + 0.65 * u) + 0.038 * math.sin(u * math.pi)
                taper = math.sin(u * math.pi) ** 0.58 * (1.0 - 0.18 * u)
                hw = w * (0.18 + 0.82 * taper)
                ht = th * (0.25 + 0.75 * taper)
                rings.append([
                    bm.verts.new((x, 0.0, z + hw)),
                    bm.verts.new((x, -ht, z)),
                    bm.verts.new((x, 0.0, z - hw)),
                    bm.verts.new((x, ht, z)),
                ])
            for i in range(steps):
                a, b = rings[i], rings[i + 1]
                for k in range(4):
                    kn = (k + 1) % 4
                    bm.faces.new((a[k], a[kn], b[kn], b[k]))
            parts.append(new_mesh_obj(f"WingFeather_{side}_{idx}", bm, MAT_CLOUD_WHITE if idx < 2 else MAT_SKY_PASTEL))

        # Volute nuageuse douce a l'epaule de l'aile
        for px, pz, rx, rz in ((0.085, 0.055, 0.052, 0.044), (0.145, 0.075, 0.046, 0.038), (0.065, -0.025, 0.038, 0.032)):
            cbm = bmesh.new()
            bmesh.ops.create_icosphere(cbm, subdivisions=2, radius=1.0)
            for v in cbm.verts:
                v.co = Vector((v.co.x * rx + side * px, v.co.y * 0.026, v.co.z * rz + pz))
            parts.append(new_mesh_obj(f"WingCloud_{side}", cbm, MAT_CLOUD_WHITE))

    # Gemme saphir losange centrale reliant les deux ailes
    parts.append(make_diamond_gem("WingCenterGem", (0.0, -0.012, 0.015), sx=0.044, sy=0.030, sz=0.058, mat=MAT_CRYSTAL_BLUE))
    return join_and_name(parts, "FX_WingOrnament")


# =========================================================
# 11. FX_ImpactBurst : ETOILE D'IMPACT 3D HERISSEE (BLEU CIEL / BLANC)
# =========================================================
def build_impact_burst_3d():
    parts = []
    # 12 pics d'impact rayonnants dans le plan XZ (-> glTF XY), bien epais et percutants !
    for i in range(12):
        a = (i / 12.0) * math.pi * 2.0
        length = 0.44 if i % 2 == 0 else 0.28
        bpy.ops.mesh.primitive_cone_add(
            vertices=6,
            radius1=0.062 if i % 2 == 0 else 0.042,
            radius2=0.002,
            depth=length,
            location=(math.cos(a) * length * 0.44, 0.0, math.sin(a) * length * 0.44),
            rotation=(0.0, math.pi * 0.5 - a, 0.0),
        )
        sp = bpy.context.active_object
        sp.data.materials.append(MAT_SKY_NEON if i % 2 == 0 else MAT_WHITE_CORE)
        parts.append(sp)

    # Noyau diamant brillant + anneau de choc
    parts.append(make_diamond_gem("ImpactCore", (0.0, 0.0, 0.0), sx=0.13, sy=0.085, sz=0.13, mat=MAT_WHITE_CORE))
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.22,
        minor_radius=0.018,
        major_segments=24,
        minor_segments=6,
        location=(0.0, 0.0, 0.0),
        rotation=(math.radians(90), 0.0, 0.0),
    )
    ring = bpy.context.active_object
    ring.data.materials.append(MAT_SKY_PASTEL)
    parts.append(ring)

    return join_and_name(parts, "FX_ImpactBurst")


# =========================================================
# 12. FX_Star4 : ETOILE 3D ANIME 4 BRANCHES (BLEU CIEL / BLANC)
# =========================================================
def build_star4_3d():
    parts = []
    # Couche externe bleu ciel + coeur blanc brillant (plan XZ -> glTF XY)
    for r_out, r_in, thick, mat in (
        (0.16, 0.036, 0.026, MAT_SKY_NEON),
        (0.115, 0.024, 0.040, MAT_WHITE_CORE),
    ):
        bm = bmesh.new()
        ring = []
        for i in range(8):
            a = (i / 8.0) * math.pi * 2.0
            r = r_out if i % 2 == 0 else r_in
            ring.append(bm.verts.new((math.cos(a) * r, 0.0, math.sin(a) * r)))
        vf = bm.verts.new((0.0, -thick, 0.0))
        vb = bm.verts.new((0.0, thick, 0.0))
        for i in range(8):
            j = (i + 1) % 8
            bm.faces.new((vf, ring[i], ring[j]))
            bm.faces.new((vb, ring[j], ring[i]))
        parts.append(new_mesh_obj("StarLayer", bm, mat, smooth=False))
    return join_and_name(parts, "FX_Star4")


# =========================================================
# CONSTRUCTION DE TOUS LES ASSETS + EXPORT GLB + PREVIEW VISUELLE
# =========================================================
fx_objects = [
    build_blade_half_a(),
    build_blade_half_b(),
    build_blade_combined(),
    build_slash_arc_3d(),
    build_pierce_lance_3d(),
    build_counter_cross_3d(),
    build_blade_spin_ring_3d(),
    build_lock_reticle_3d(),
    build_duo_aura_ring_3d(),
    build_wing_ornament_3d(),
    build_impact_burst_3d(),
    build_star4_3d(),
]

# Centrer tous les objets a (0,0,0) dans le GLB final pour clonage instantane en Three.js
for obj in fx_objects:
    obj.location = (0.0, 0.0, 0.0)
    obj.rotation_euler = (0.0, 0.0, 0.0)

os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    export_materials="EXPORT",
    export_yup=True,
    export_apply=True,
)
print(f"CHARLOTTE_FX_GLB_EXPORTED: {len(fx_objects)} 3D assets -> {OUT_GLB}")
for o in fx_objects:
    dims = o.dimensions
    print(f"  - {o.name:18s} | verts={len(o.data.vertices):4d} | dims=({dims.x:.2f}, {dims.y:.2f}, {dims.z:.2f})")

# Planche d'apercu 4x3 (APRES l'export GLB pour ne pas modifier les orientations exportees !)
cols = 4
spacing_x = 2.15
spacing_z = 2.05
for idx, obj in enumerate(fx_objects):
    c = idx % cols
    r = idx // cols
    obj.location = ((c - 1.5) * spacing_x, 0.0, (1.0 - r) * spacing_z)

    # Pour la preview face camera (-Y -> +Y), redresser les lames (construites sur -Y -> +Z avec Rx=+90)
    if obj.name in ("FX_BladeHalfA", "FX_BladeHalfB"):
        obj.rotation_euler = (math.radians(90), 0.0, 0.0)
        obj.location.z -= 0.42
        obj.scale = (1.65, 1.65, 1.65)
    elif obj.name == "FX_BladeCombined":
        obj.rotation_euler = (math.radians(90), 0.0, 0.0)
        obj.scale = (1.12, 1.12, 1.12)
    elif obj.name == "FX_DuoAuraRing":
        obj.rotation_euler = (math.radians(58), 0.0, math.radians(15))
    elif obj.name == "FX_PierceLance":
        obj.location.x -= 0.62
        obj.rotation_euler = (math.radians(15), 0.0, math.radians(-10))
    elif obj.name == "FX_Star4":
        obj.scale = (2.2, 2.2, 2.2)
    elif obj.name == "FX_WingOrnament":
        obj.scale = (1.9, 1.9, 1.9)

cam_d = bpy.data.cameras.new("PreviewCam")
cam_d.type = "ORTHO"
cam_d.ortho_scale = 9.2
cam = bpy.data.objects.new("PreviewCam", cam_d)
bpy.context.scene.collection.objects.link(cam)
cam.location = (0.0, -8.0, 0.0)
cam.rotation_euler = (math.radians(90), 0.0, 0.0)
bpy.context.scene.camera = cam

ld = bpy.data.lights.new("Key", type="SUN")
ld.energy = 2.4
lo = bpy.data.objects.new("Key", ld)
bpy.context.scene.collection.objects.link(lo)
lo.rotation_euler = (math.radians(52), 0.0, math.radians(28))

fill_d = bpy.data.lights.new("Fill", type="SUN")
fill_d.energy = 1.1
fill_d.color = (0.75, 0.90, 1.0)
fill_o = bpy.data.objects.new("Fill", fill_d)
bpy.context.scene.collection.objects.link(fill_o)
fill_o.rotation_euler = (math.radians(-40), 0.0, math.radians(-45))

world = bpy.data.worlds.new("PreviewWorld")
bpy.context.scene.world = world
if world.node_tree:
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.05, 0.07, 0.14, 1.0)
        bg.inputs[1].default_value = 1.0

sc = bpy.context.scene
engines = [e.identifier for e in sc.render.bl_rna.properties["engine"].enum_items]
sc.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
sc.view_settings.view_transform = "Standard"
sc.render.resolution_x = 1280
sc.render.resolution_y = 960
sc.render.filepath = PREVIEW_PNG
bpy.ops.render.render(write_still=True)
print(f"CHARLOTTE_FX_PREVIEW_RENDERED: {PREVIEW_PNG}")
