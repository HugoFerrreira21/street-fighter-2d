"""
Generateur Blender 5.3 d'assets FX 3D temps reel pour Sonya (Love Song).

Sculpte et exporte un pack complet de meshes 3D cel-shaded / emissifs dans :
  assets/models/sonya_fx.glb

Assets generes (tous centres sur leur origine locale, echelle metres, Y-up glTF) :
  1. FX_Mic3D            : Micro signature detaille (manche bleu, bague etoile 3D doree, grille argentee)
  2. FX_SpikedHeart      : Coeur 3D biseaute rose neon + 8 pointes metalliques acerees (bout du fouet)
  3. FX_ArcSlash         : Lame croissant 3D 180 deg torsadee rose/noir/blanc (Normal Haut Arc Whip)
  4. FX_WhipRibbon       : Ruban d'energie 3D aerodynamique + spirale helicoidale (Mic Throw / Whip Trip / Lasso)
  5. FX_SonicRing        : Anneau d'onde sonore 3D a cretes de frequence (Special Cote Vocal Wave)
  6. FX_SonicCone        : Cone de souffle sonore 3D translucide a nervures spiralees
  7. FX_MusicNote        : Note de musique 3D biseautee (croche doree/rose)
  8. FX_PinkCloudCluster : Nuage rose volumetrique 3D organique multi-strates (Special Bas 5s)
  9. FX_CloudRipple      : Anneau d'onde 3D d'ondulation dans le nuage quand on bouge dedans
 10. FX_SpotlightFixture : Projecteur de concert 3D (boitier, volets coupe-flux, lentille, anneau neon)
 11. FX_SpotlightBeam    : Faisceau volumetrique 3D conique du projecteur
 12. FX_CharmHeart       : Coeur cristal 3D facette (Super Art Love Song Finale + orbite 5s)
 13. FX_Star4            : Etoile 3D anime a 4 branches (etincelles, impacts, halos)
 14. FX_ImpactBurst      : Etoile d'impact 3D herissee style anime/Guilty Gear
 15. FX_LassoCoil        : Spirale de cable 3D qui enlace l'ennemi (Heart Lasso / Whip Trip)
"""

import math
import os
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
OUT_GLB = os.path.join(PROJECT_DIR, "assets", "models", "sonya_fx.glb")
PREVIEW_PNG = os.path.join(SCRIPT_DIR, "sonya_fx_3d_preview.png")

bpy.ops.wm.read_factory_settings(use_empty=True)


# =========================================================
# MATERIAUX PBR/EMISSIFS ANIME 3D (EXPORTES PROPREMENT EN GLB)
# =========================================================
def make_mat(
    name,
    base_rgba,
    emissive_rgb=(0.0, 0.0, 0.0),
    emissive_strength=1.0,
    metallic=0.1,
    roughness=0.35,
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


MAT_PINK_NEON = make_mat("FX_PinkNeon", (0.98, 0.34, 0.68, 1.0), (0.98, 0.25, 0.65), 1.4, 0.15, 0.2)
MAT_PINK_HOT = make_mat("FX_PinkHot", (0.95, 0.18, 0.56, 1.0), (0.95, 0.14, 0.52), 1.8, 0.2, 0.18)
MAT_PINK_SOFT = make_mat("FX_PinkSoft", (0.99, 0.72, 0.88, 1.0), (0.98, 0.64, 0.84), 1.1, 0.05, 0.3)
MAT_PINK_GLOW = make_mat("FX_PinkGlow", (0.98, 0.40, 0.74, 0.52), (0.98, 0.30, 0.68), 1.5, 0.0, 0.2, alpha=0.52)
MAT_CLOUD_MAIN = make_mat("FX_CloudMain", (0.96, 0.44, 0.74, 0.94), (0.88, 0.28, 0.62), 0.72, 0.0, 0.65, alpha=0.94)
MAT_CLOUD_DEEP = make_mat("FX_CloudDeep", (0.68, 0.14, 0.48, 0.96), (0.52, 0.08, 0.36), 0.55, 0.0, 0.72, alpha=0.96)
MAT_CLOUD_TOP = make_mat("FX_CloudTop", (0.99, 0.74, 0.90, 0.90), (0.95, 0.58, 0.82), 0.85, 0.0, 0.55, alpha=0.90)
MAT_INK = make_mat("FX_DarkInk", (0.07, 0.04, 0.14, 1.0), (0.04, 0.02, 0.10), 0.3, 0.35, 0.3)
MAT_WHITE_CORE = make_mat("FX_WhiteCore", (1.0, 0.97, 1.0, 1.0), (1.0, 0.92, 0.98), 2.0, 0.0, 0.15)
MAT_GOLD = make_mat("FX_Gold", (1.0, 0.82, 0.18, 1.0), (1.0, 0.76, 0.12), 1.3, 0.65, 0.2)
MAT_BLUE_MIC = make_mat("FX_MicBlue", (0.22, 0.68, 1.0, 1.0), (0.15, 0.55, 0.96), 0.9, 0.35, 0.22)
MAT_SILVER = make_mat("FX_Silver", (0.88, 0.92, 0.98, 1.0), (0.65, 0.72, 0.85), 0.55, 0.75, 0.2)
MAT_BEAM = make_mat("FX_SpotBeam", (1.0, 0.78, 0.94, 0.28), (1.0, 0.58, 0.86), 1.3, 0.0, 0.1, alpha=0.28)
MAT_SONIC_CONE = make_mat("FX_SonicCone", (0.98, 0.48, 0.78, 0.34), (0.98, 0.38, 0.72), 1.4, 0.0, 0.15, alpha=0.34)
MAT_METAL_DARK = make_mat("FX_MetalDark", (0.12, 0.10, 0.22, 1.0), (0.05, 0.04, 0.12), 0.25, 0.75, 0.28)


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
    # Appliquer rotation/scale proprement et garder l'origine a (0,0,0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return res


def new_mesh_obj(name, bm, mat):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    for poly in mesh.polygons:
        poly.use_smooth = True
    return obj


# =========================================================
# 1. FX_Mic3D : MICRO SIGNATURE 3D (MANCHE BLEU + ETOILE 3D DOREE + GRILLE)
# =========================================================
def build_mic_3d():
    parts = []
    # Manche bleu effile (axe Y en Blender -> +Z en glTF? Non: Blender +Z -> glTF +Y, Blender -Y -> glTF +Z!
    # Construisons tous les objets directionnels le long de Blender -Y (= glTF +Z) et haut = +Z (= glTF +Y))
    bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=0.015, radius2=0.022, depth=0.17, location=(0, 0, 0))
    handle = bpy.context.active_object
    handle.rotation_euler = (math.radians(-90), 0, 0)
    handle.data.materials.append(MAT_BLUE_MIC)
    parts.append(handle)

    # Bague etoile 3D doree a 5 branches !
    bm = bmesh.new()
    star_pts = 10
    r_out, r_in, half_t = 0.046, 0.024, 0.013
    top_v, bot_v = [], []
    for i in range(star_pts):
        ang = (i / star_pts) * math.pi * 2.0
        r = r_out if i % 2 == 0 else r_in
        x = math.cos(ang) * r
        z = math.sin(ang) * r
        top_v.append(bm.verts.new((x, -0.082 - half_t, z)))
        bot_v.append(bm.verts.new((x, -0.082 + half_t, z)))
    c_top = bm.verts.new((0, -0.082 - half_t * 1.4, 0))
    c_bot = bm.verts.new((0, -0.082 + half_t * 1.4, 0))
    for i in range(star_pts):
        j = (i + 1) % star_pts
        bm.faces.new((c_top, top_v[i], top_v[j]))
        bm.faces.new((c_bot, bot_v[j], bot_v[i]))
        bm.faces.new((top_v[i], bot_v[i], bot_v[j], top_v[j]))
    parts.append(new_mesh_obj("MicStarCollar", bm, MAT_GOLD))

    # Tete grille argentee + anneau equatoriale sombre
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=0.040, location=(0, -0.132, 0))
    head = bpy.context.active_object
    head.scale = (1.0, 1.12, 1.0)
    head.data.materials.append(MAT_SILVER)
    parts.append(head)

    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.041, minor_radius=0.005, major_segments=20, minor_segments=8,
        location=(0, -0.132, 0), rotation=(math.radians(90), 0, 0)
    )
    band = bpy.context.active_object
    band.data.materials.append(MAT_INK)
    parts.append(band)

    # Embase cable noir + embout rose
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.015, radius2=0.008, depth=0.055, location=(0, 0.105, 0))
    stub = bpy.context.active_object
    stub.rotation_euler = (math.radians(90), 0, 0)
    stub.data.materials.append(MAT_INK)
    parts.append(stub)

    return join_and_name(parts, "FX_Mic3D")


# =========================================================
# 2. FX_SpikedHeart : COEUR 3D BISEAUTE + 8 POINTES METALLIQUES
# =========================================================
def build_heart_bmesh(scale=0.14, depth=0.048):
    bm = bmesh.new()
    n = 28
    front, back = [], []
    for i in range(n):
        t = (i / n) * math.pi * 2.0
        # Courbe coeur parametrique classique
        hx = 16.0 * (math.sin(t) ** 3) / 16.0
        hz = (
            13.0 * math.cos(t)
            - 5.0 * math.cos(2 * t)
            - 2.0 * math.cos(3 * t)
            - math.cos(4 * t)
        ) / 16.0
        front.append(bm.verts.new((hx * scale, -depth * 0.5, hz * scale)))
        back.append(bm.verts.new((hx * scale, depth * 0.5, hz * scale)))
    cf = bm.verts.new((0, -depth * 1.15, 0.08 * scale))
    cb = bm.verts.new((0, depth * 1.15, 0.08 * scale))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((cf, front[i], front[j]))
        bm.faces.new((cb, back[j], back[i]))
        bm.faces.new((front[i], back[i], back[j], front[j]))
    return bm


def build_spiked_heart_3d():
    parts = []
    # Coeur rose neon principal
    parts.append(new_mesh_obj("HeartBody", build_heart_bmesh(0.14, 0.055), MAT_PINK_HOT))
    # Contour encre sombre legerement plus large derriere
    ink_bm = build_heart_bmesh(0.158, 0.036)
    parts.append(new_mesh_obj("HeartRim", ink_bm, MAT_INK))

    # 8 pointes metalliques acerees en couronne 3D autour du coeur
    for i in range(8):
        ang = (i / 8.0) * math.pi * 2.0
        dist = 0.145
        bpy.ops.mesh.primitive_cone_add(
            vertices=8,
            radius1=0.024,
            radius2=0.002,
            depth=0.115,
            location=(math.cos(ang) * dist, 0.0, math.sin(ang) * dist),
            rotation=(0.0, math.pi * 0.5 - ang, 0.0),
        )
        sp = bpy.context.active_object
        sp.data.materials.append(MAT_PINK_SOFT if i % 2 == 0 else MAT_SILVER)
        parts.append(sp)

    # Petit coeur blanc brillant central
    parts.append(new_mesh_obj("HeartCore", build_heart_bmesh(0.065, 0.072), MAT_WHITE_CORE))
    return join_and_name(parts, "FX_SpikedHeart")


# =========================================================
# 3. FX_ArcSlash : LAME CROISSANT 3D 180 DEG (NORMAL HAUT ARC WHIP)
# =========================================================
def build_arc_slash_3d():
    parts = []

    def make_crescent(r_outer, r_inner, thickness, angle_span, mat, z_twist=0.0):
        bm = bmesh.new()
        steps = 28
        rings = []
        for i in range(steps + 1):
            u = i / steps
            ang = -angle_span * 0.5 + u * angle_span
            # Effile aux deux extremites, large au sommet du demi-cercle !
            taper = math.sin(u * math.pi) ** 0.72
            r_mid = (r_outer + r_inner) * 0.5
            half_w = (r_outer - r_inner) * 0.5 * (0.12 + 0.88 * taper)
            half_t = thickness * 0.5 * (0.15 + 0.85 * taper)

            ca, sa = math.cos(ang), math.sin(ang)
            # Arc dans le plan XZ (horizontal=X, haut=Z en Blender -> plan XY en glTF !)
            twist = z_twist * math.sin(u * math.pi)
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
        return new_mesh_obj("CrescentLayer", bm, mat)

    # Lame externe noire graphique + lame centrale rose neon + arete blanche tranchante !
    parts.append(make_crescent(1.06, 0.72, 0.055, math.radians(176), MAT_INK, 0.02))
    parts.append(make_crescent(1.02, 0.76, 0.085, math.radians(170), MAT_PINK_NEON, 0.04))
    parts.append(make_crescent(1.05, 0.94, 0.065, math.radians(162), MAT_WHITE_CORE, 0.0))

    # Mini lames secondaires d'energie en spirale autour de l'arc
    parts.append(make_crescent(0.72, 0.60, 0.045, math.radians(140), MAT_PINK_SOFT, -0.06))
    return join_and_name(parts, "FX_ArcSlash")


# =========================================================
# 4. FX_WhipRibbon : RUBAN D'ENERGIE 3D + SPIRALE HELICOIDALE (LONGUEUR = 1m SUR +X)
# =========================================================
def build_whip_ribbon_3d():
    parts = []
    # Ruban courbe aerodynamique le long de X in [0..1]
    bm = bmesh.new()
    steps = 26
    rings = []
    for i in range(steps + 1):
        u = i / steps
        x = u
        z_curve = 0.14 * math.sin(u * math.pi)
        taper = (math.sin(u * math.pi) ** 0.65) * (0.55 + 0.55 * u)
        hw = 0.095 * taper
        ht = 0.032 * taper
        rings.append([
            bm.verts.new((x, 0.0, z_curve + hw)),
            bm.verts.new((x, -ht, z_curve)),
            bm.verts.new((x, 0.0, z_curve - hw * 0.6)),
            bm.verts.new((x, ht, z_curve)),
        ])
    for i in range(steps):
        a, b = rings[i], rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((a[k], a[kn], b[kn], b[k]))
    parts.append(new_mesh_obj("RibbonCore", bm, MAT_PINK_NEON))

    # Double helice d'energie en spirale autour du fouet (rose pale + noir)
    for phase, mat, rad in ((0.0, MAT_WHITE_CORE, 0.048), (math.pi, MAT_INK, 0.056)):
        hbm = bmesh.new()
        h_steps = 36
        h_rings = []
        for i in range(h_steps + 1):
            u = i / h_steps
            x = u
            ang = u * math.pi * 6.0 + phase
            r = rad * math.sin(u * math.pi)
            cz = 0.14 * math.sin(u * math.pi) + math.sin(ang) * r
            cy = math.cos(ang) * r
            tube_r = 0.011 * (0.3 + 0.7 * math.sin(u * math.pi))
            ring = []
            for k in range(6):
                ka = (k / 6.0) * math.pi * 2.0
                ring.append(hbm.verts.new((x, cy + math.cos(ka) * tube_r, cz + math.sin(ka) * tube_r)))
            h_rings.append(ring)
        for i in range(h_steps):
            a, b = h_rings[i], h_rings[i + 1]
            for k in range(6):
                kn = (k + 1) % 6
                hbm.faces.new((a[k], a[kn], b[kn], b[k]))
        parts.append(new_mesh_obj("WhipHelix", hbm, mat))

    return join_and_name(parts, "FX_WhipRibbon")


# =========================================================
# 5. FX_SonicRing & FX_SonicCone : ONDES SONORES 3D (VOCAL WAVE SPECIAL COTE)
# =========================================================
def build_sonic_ring_3d():
    parts = []
    # Anneau de frequence audio 3D (module par harmoniques radiales) dans le plan YZ (avance sur +X)
    for r_base, tube_r, waves, amp, mat in (
        (0.42, 0.026, 12, 0.042, MAT_PINK_NEON),
        (0.36, 0.016, 12, -0.028, MAT_GOLD),
        (0.45, 0.012, 6, 0.022, MAT_WHITE_CORE),
    ):
        bm = bmesh.new()
        segs = 48
        tube_segs = 8
        rings = []
        for i in range(segs):
            u = (i / segs) * math.pi * 2.0
            rad = r_base + math.sin(u * waves) * amp
            center = Vector((math.cos(u * waves) * 0.025, math.cos(u) * rad, math.sin(u) * rad))
            radial = Vector((0.0, math.cos(u), math.sin(u))).normalized()
            fwd = Vector((1.0, 0.0, 0.0))
            ring = []
            for k in range(tube_segs):
                ka = (k / tube_segs) * math.pi * 2.0
                p = center + radial * (math.cos(ka) * tube_r) + fwd * (math.sin(ka) * tube_r)
                ring.append(bm.verts.new(p))
            rings.append(ring)
        for i in range(segs):
            a, b = rings[i], rings[(i + 1) % segs]
            for k in range(tube_segs):
                kn = (k + 1) % tube_segs
                bm.faces.new((a[k], a[kn], b[kn], b[k]))
        parts.append(new_mesh_obj("SonicWaveBand", bm, mat))
    return join_and_name(parts, "FX_SonicRing")


def build_sonic_cone_3d():
    # Cone de souffle sonore 3D translucide s'ouvrant le long de +X (longueur 1m)
    bm = bmesh.new()
    rings = []
    length_steps = 12
    rad_steps = 20
    for i in range(length_steps + 1):
        u = i / length_steps
        x = u
        r = 0.08 + u * 0.48
        ring = []
        for k in range(rad_steps):
            a = (k / rad_steps) * math.pi * 2.0
            ripple = 1.0 + 0.08 * math.sin(a * 6.0 + u * 8.0)
            ring.append(bm.verts.new((x, math.cos(a) * r * ripple, math.sin(a) * r * ripple)))
        rings.append(ring)
    for i in range(length_steps):
        a, b = rings[i], rings[i + 1]
        for k in range(rad_steps):
            kn = (k + 1) % rad_steps
            bm.faces.new((a[k], a[kn], b[kn], b[k]))
    obj = new_mesh_obj("FX_SonicCone", bm, MAT_SONIC_CONE)
    obj.data.name = "FX_SonicCone_Mesh"
    return obj


# =========================================================
# 6. FX_MusicNote : NOTE DE MUSIQUE 3D BISEAUTEE (CROCHE)
# =========================================================
def build_music_note_3d():
    parts = []
    # Tete ovale inclinee
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.075, location=(-0.03, 0, -0.08))
    head = bpy.context.active_object
    head.scale = (1.25, 0.55, 0.92)
    head.rotation_euler = (0, math.radians(-22), 0)
    head.data.materials.append(MAT_GOLD)
    parts.append(head)

    # Hampe verticale
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.017, depth=0.26, location=(0.045, 0, 0.05))
    stem = bpy.context.active_object
    stem.data.materials.append(MAT_PINK_NEON)
    parts.append(stem)

    # Crochet / drapeau 3D courbe
    bm = bmesh.new()
    segs = 10
    rings = []
    for i in range(segs + 1):
        u = i / segs
        x = 0.045 + math.sin(u * math.pi * 0.85) * 0.13
        z = 0.18 - u * 0.16 + math.sin(u * math.pi) * 0.03
        hw = 0.028 * (1.0 - u * 0.6)
        ht = 0.014
        rings.append([
            bm.verts.new((x, -ht, z + hw)),
            bm.verts.new((x, ht, z + hw)),
            bm.verts.new((x, ht, z - hw)),
            bm.verts.new((x, -ht, z - hw)),
        ])
    for i in range(segs):
        a, b = rings[i], rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((a[k], a[kn], b[kn], b[k]))
    parts.append(new_mesh_obj("NoteFlag", bm, MAT_PINK_SOFT))
    return join_and_name(parts, "FX_MusicNote")


# =========================================================
# 7. FX_PinkCloudCluster & FX_CloudRipple : NUAGE ROSE VOLUMETRIQUE 3D (SPECIAL BAS 5s)
# =========================================================
def build_pink_cloud_3d():
    parts = []
    # Grappe organique de 13 volumes nuageux deplaces (style fumees cel-shaded anime 3D!)
    puffs = [
        # (x, y, z, rx, ry, rz, mat, seed)
        (0.0, 0.0, 0.68, 0.62, 0.56, 0.54, MAT_CLOUD_MAIN, 1.1),
        (-0.56, 0.08, 0.46, 0.48, 0.46, 0.44, MAT_CLOUD_DEEP, 2.3),
        (0.56, -0.06, 0.48, 0.50, 0.46, 0.44, MAT_CLOUD_DEEP, 3.7),
        (-0.88, -0.04, 0.28, 0.36, 0.38, 0.30, MAT_CLOUD_MAIN, 4.9),
        (0.88, 0.05, 0.28, 0.36, 0.38, 0.30, MAT_CLOUD_MAIN, 5.5),
        (-0.32, -0.18, 0.92, 0.42, 0.40, 0.38, MAT_CLOUD_TOP, 6.2),
        (0.32, 0.16, 0.90, 0.44, 0.40, 0.38, MAT_CLOUD_TOP, 7.4),
        (0.0, -0.24, 0.36, 0.52, 0.42, 0.36, MAT_CLOUD_TOP, 8.1),
        (-0.42, -0.22, 0.24, 0.38, 0.34, 0.28, MAT_CLOUD_MAIN, 9.3),
        (0.42, -0.22, 0.24, 0.38, 0.34, 0.28, MAT_CLOUD_MAIN, 10.6),
        (0.0, 0.22, 0.52, 0.54, 0.44, 0.46, MAT_CLOUD_DEEP, 11.4),
        (-0.68, -0.16, 0.68, 0.34, 0.32, 0.32, MAT_CLOUD_TOP, 12.2),
        (0.68, -0.14, 0.68, 0.34, 0.32, 0.32, MAT_CLOUD_TOP, 13.8),
    ]
    for idx, (px, py, pz, rx, ry, rz, mat, seed) in enumerate(puffs):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        for v in bm.verts:
            # Deplacement organique fluide pour un vrai volume anime nuageux
            n = (
                0.13 * math.sin(v.co.x * 3.2 + seed)
                + 0.11 * math.cos(v.co.y * 3.7 - seed)
                + 0.10 * math.sin(v.co.z * 4.1 + seed * 1.5)
            )
            f = 1.0 + n
            v.co.x = v.co.x * rx * f + px
            v.co.y = v.co.y * ry * f + py
            v.co.z = max(0.02, v.co.z * rz * f + pz)
        parts.append(new_mesh_obj(f"CloudPuff_{idx}", bm, mat))

    # Anneau lumineux discret de zone au ras du sol
    bpy.ops.mesh.primitive_torus_add(
        major_radius=1.02, minor_radius=0.022, major_segments=36, minor_segments=8,
        location=(0, 0, 0.03)
    )
    ring = bpy.context.active_object
    ring.data.materials.append(MAT_PINK_SOFT)
    parts.append(ring)

    return join_and_name(parts, "FX_PinkCloudCluster")


def build_cloud_ripple_3d():
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.32, minor_radius=0.024, major_segments=28, minor_segments=8,
        location=(0, 0, 0), rotation=(math.radians(90), 0, 0)
    )
    obj = bpy.context.active_object
    obj.data.materials.append(MAT_WHITE_CORE)
    return join_and_name([obj], "FX_CloudRipple")


# =========================================================
# 8. FX_SpotlightFixture & FX_SpotlightBeam : PROJECTEUR 3D (SPECIAL HAUT)
# =========================================================
def build_spotlight_fixture_3d():
    parts = []
    # Boitier cylindrique metallique incline vers le bas
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.14, depth=0.28, location=(0, 0, 0.08))
    housing = bpy.context.active_object
    housing.data.materials.append(MAT_METAL_DARK)
    parts.append(housing)

    # Anneau neon rose autour du projecteur
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.155, minor_radius=0.020, major_segments=24, minor_segments=10,
        location=(0, 0, -0.02)
    )
    neon_ring = bpy.context.active_object
    neon_ring.data.materials.append(MAT_PINK_NEON)
    parts.append(neon_ring)

    # Lentille Fresnel lumineuse doree/blanche orientee vers le bas
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.125, location=(0, 0, -0.05))
    lens = bpy.context.active_object
    lens.scale = (1.0, 1.0, 0.38)
    lens.data.materials.append(MAT_WHITE_CORE)
    parts.append(lens)

    # 4 volets coupe-flux (barn doors) de vrai projecteur de concert !
    for i in range(4):
        ang = (i / 4.0) * math.pi * 2.0 + math.pi * 0.25
        bpy.ops.mesh.primitive_cube_add(size=1.0)
        flap = bpy.context.active_object
        flap.scale = (0.14, 0.014, 0.11)
        flap.location = (math.cos(ang) * 0.16, math.sin(ang) * 0.16, -0.09)
        flap.rotation_euler = (math.radians(28) * math.sin(ang), -math.radians(28) * math.cos(ang), ang + math.pi * 0.5)
        flap.data.materials.append(MAT_METAL_DARK)
        parts.append(flap)

    # Etrier de suspension en U + anneau d'accroche du fouet
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.07, minor_radius=0.016, major_segments=16, minor_segments=8,
        location=(0, 0, 0.24), rotation=(math.radians(90), 0, 0)
    )
    hook = bpy.context.active_object
    hook.data.materials.append(MAT_GOLD)
    parts.append(hook)

    return join_and_name(parts, "FX_SpotlightFixture")


def build_spotlight_beam_3d():
    # Cone de lumiere volumetrique 3D pointant vers -Z (hauteur 2.4m)
    bm = bmesh.new()
    segs = 24
    top_r, bot_r, h = 0.13, 0.92, 2.4
    top_v, bot_v = [], []
    for i in range(segs):
        a = (i / segs) * math.pi * 2.0
        top_v.append(bm.verts.new((math.cos(a) * top_r, math.sin(a) * top_r, -0.04)))
        bot_v.append(bm.verts.new((math.cos(a) * bot_r, math.sin(a) * bot_r, -h)))
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new((top_v[i], bot_v[i], bot_v[j], top_v[j]))
    obj = new_mesh_obj("FX_SpotlightBeam", bm, MAT_BEAM)
    obj.data.name = "FX_SpotlightBeam_Mesh"
    return obj


# =========================================================
# 9. FX_CharmHeart, FX_Star4, FX_ImpactBurst, FX_LassoCoil
# =========================================================
def build_charm_heart_3d():
    parts = [
        new_mesh_obj("CharmHeartOuter", build_heart_bmesh(0.15, 0.068), MAT_PINK_NEON),
        new_mesh_obj("CharmHeartInner", build_heart_bmesh(0.085, 0.088), MAT_WHITE_CORE),
    ]
    return join_and_name(parts, "FX_CharmHeart")


def build_star4_3d():
    # Etoile anime 3D a 4 branches facettees
    bm = bmesh.new()
    r_out, r_in, thick = 0.14, 0.036, 0.038
    ring = []
    for i in range(8):
        a = (i / 8.0) * math.pi * 2.0
        r = r_out if i % 2 == 0 else r_in
        ring.append(bm.verts.new((math.cos(a) * r, 0.0, math.sin(a) * r)))
    vf = bm.verts.new((0, -thick, 0))
    vb = bm.verts.new((0, thick, 0))
    for i in range(8):
        j = (i + 1) % 8
        bm.faces.new((vf, ring[i], ring[j]))
        bm.faces.new((vb, ring[j], ring[i]))
    obj = new_mesh_obj("FX_Star4", bm, MAT_GOLD)
    obj.data.name = "FX_Star4_Mesh"
    return obj


def build_impact_burst_3d():
    parts = []
    # 12 pics d'impact 3D rayonnants (rose vif + noyau blanc)
    for i in range(12):
        a = (i / 12.0) * math.pi * 2.0
        length = 0.34 if i % 2 == 0 else 0.22
        bpy.ops.mesh.primitive_cone_add(
            vertices=6,
            radius1=0.042,
            radius2=0.002,
            depth=length,
            location=(math.cos(a) * length * 0.45, 0.0, math.sin(a) * length * 0.45),
            rotation=(0.0, math.pi * 0.5 - a, 0.0),
        )
        sp = bpy.context.active_object
        sp.data.materials.append(MAT_PINK_HOT if i % 2 == 0 else MAT_WHITE_CORE)
        parts.append(sp)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.095, location=(0, 0, 0))
    core = bpy.context.active_object
    core.data.materials.append(MAT_WHITE_CORE)
    parts.append(core)
    return join_and_name(parts, "FX_ImpactBurst")


def build_lasso_coil_3d():
    parts = []
    # 3 anneaux de cable rose/noir qui s'enroulent autour de l'ennemi en 3D !
    for idx, z_off in enumerate((-0.24, 0.0, 0.24)):
        for rad, minor, mat in ((0.30, 0.022, MAT_INK), (0.312, 0.011, MAT_PINK_NEON)):
            bpy.ops.mesh.primitive_torus_add(
                major_radius=rad,
                minor_radius=minor,
                major_segments=28,
                minor_segments=8,
                location=(0, 0, z_off),
                rotation=(math.radians(10 * (idx - 1)), math.radians(12), 0),
            )
            t = bpy.context.active_object
            t.data.materials.append(mat)
            parts.append(t)
    return join_and_name(parts, "FX_LassoCoil")


# =========================================================
# CONSTRUCTION DE TOUS LES ASSETS + EXPORT GLB + APERCU RAPIDE
# =========================================================
fx_objects = [
    build_mic_3d(),
    build_spiked_heart_3d(),
    build_arc_slash_3d(),
    build_whip_ribbon_3d(),
    build_sonic_ring_3d(),
    build_sonic_cone_3d(),
    build_music_note_3d(),
    build_pink_cloud_3d(),
    build_cloud_ripple_3d(),
    build_spotlight_fixture_3d(),
    build_spotlight_beam_3d(),
    build_charm_heart_3d(),
    build_star4_3d(),
    build_impact_burst_3d(),
    build_lasso_coil_3d(),
]

# Garder tous les objets centres a (0,0,0) dans le GLB final pour clonage instantane en Three.js
for obj in fx_objects:
    obj.location = (0.0, 0.0, 0.0)

bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    export_materials="EXPORT",
    export_yup=True,
    export_apply=True,
)
print(f"FX_GLB_EXPORTED: {len(fx_objects)} 3D assets -> {OUT_GLB}")

# Rendre une planche d'apercu rapide de tous les FX 3D en grille pour verification visuelle !
cols = 5
spacing = 2.0
for idx, obj in enumerate(fx_objects):
    c = idx % cols
    r = idx // cols
    obj.location = ((c - 2.0) * spacing, 0.0, (1.0 - r) * spacing)

cam_d = bpy.data.cameras.new("PreviewCam")
cam_d.type = "ORTHO"
cam_d.ortho_scale = 11.2
cam = bpy.data.objects.new("PreviewCam", cam_d)
bpy.context.scene.collection.objects.link(cam)
cam.location = (0.0, -8.0, 0.1)
cam.rotation_euler = (math.radians(90), 0.0, 0.0)
bpy.context.scene.camera = cam

ld = bpy.data.lights.new("Key", type="SUN")
ld.energy = 2.2
lo = bpy.data.objects.new("Key", ld)
bpy.context.scene.collection.objects.link(lo)
lo.rotation_euler = (math.radians(55), 0, math.radians(25))

world = bpy.data.worlds.new("PreviewWorld")
bpy.context.scene.world = world
if world.node_tree:
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.06, 0.04, 0.14, 1.0)
        bg.inputs[1].default_value = 1.0

sc = bpy.context.scene
sc.render.engine = "BLENDER_EEVEE"
sc.render.resolution_x = 1200
sc.render.resolution_y = 720
sc.render.filepath = PREVIEW_PNG
bpy.ops.render.render(write_still=True)
print(f"FX_PREVIEW_RENDERED: {PREVIEW_PNG}")
