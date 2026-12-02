"""
Generateur Blender 5.3 d'assets FX 3D temps reel pour Aaren & Bimi (Koglog).

Sculpte et exporte un pack complet de 9 meshes 3D cel-shaded / emissifs dans :
  assets/models/aaren_fx.glb

Assets generes (centres sur leur origine locale, echelle metres, Y-up glTF) :
  1. FX_BimiCompanion    : Corps d'ombre de Bimi (masse sombre, yeux de chat violets, dents pointues, vrilles)
  2. FX_BimiClawSlash    : Triple griffe spectrale courbe en croissant (normaux / Koglog)
  3. FX_BimiTendrilSpike : Tentacule d'ombre barbele a pointe lumineuse (coups d'allonge / etreinte)
  4. FX_BimiShieldDome   : Forme Defense de Bimi (dome bouclier mobile avec yeux & crocs)
  5. FX_BimiGiantMaw     : Gueule geante de Bimi (contre morsure / engloutissement / Koglog)
  6. FX_BimiTrampoline   : Coussin d'ombre elastique au sol (Special Haut Trampoline)
  7. FX_KoglogAuraRing   : Anneau d'aura violet/or + pointes au sol (Super Koglog Install)
  8. FX_ImpactBurst      : Etoile d'impact 3D herissee anime violet/blanc/or
  9. FX_Star4            : Etoile 3D anime a 4 branches
"""

import math
import os
import bpy
import bmesh
from mathutils import Euler, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
OUT_GLB = os.path.join(PROJECT_DIR, "assets", "models", "aaren_fx.glb")
PREVIEW_PNG = os.path.join(SCRIPT_DIR, "aaren_fx_3d_preview.png")

bpy.ops.wm.read_factory_settings(use_empty=True)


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
    if alpha < 0.99 and hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    return mat


MAT_SHADOW_INK = make_mat("FX_BimiInk", (0.045, 0.02, 0.09, 1.0), (0.04, 0.015, 0.10), 0.35, 0.15, 0.45)
MAT_SHADOW_BODY = make_mat("FX_BimiBody", (0.11, 0.05, 0.22, 1.0), (0.14, 0.05, 0.30), 0.55, 0.1, 0.38)
MAT_VIOLET_NEON = make_mat("FX_BimiViolet", (0.58, 0.22, 0.95, 1.0), (0.66, 0.28, 1.0), 1.65, 0.12, 0.22)
MAT_LAVENDER = make_mat("FX_BimiLavender", (0.78, 0.54, 1.0, 1.0), (0.75, 0.50, 1.0), 1.35, 0.08, 0.20)
MAT_SHIELD_DOME = make_mat("FX_BimiShieldDome", (0.14, 0.06, 0.28, 0.78), (0.38, 0.14, 0.75), 0.95, 0.1, 0.25, alpha=0.78)
MAT_WHITE_FANG = make_mat("FX_BimiFang", (0.97, 0.96, 1.0, 1.0), (0.85, 0.80, 1.0), 1.5, 0.05, 0.18)
MAT_EYE_GLOW = make_mat("FX_BimiEye", (0.98, 0.95, 1.0, 1.0), (0.85, 0.45, 1.0), 2.2, 0.0, 0.12)
MAT_KOGLOG_GOLD = make_mat("FX_KoglogGold", (1.0, 0.80, 0.14, 1.0), (1.0, 0.74, 0.10), 1.7, 0.55, 0.18)
MAT_AURA_DISC = make_mat("FX_BimiAuraDisc", (0.48, 0.18, 0.85, 0.32), (0.55, 0.20, 0.92), 1.2, 0.0, 0.2, alpha=0.32)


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


def _sphere(loc, rx, ry, rz, mat, rot=(0, 0, 0), segs=16, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, segments=segs, ring_count=rings, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = (rx, ry, rz)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return o


def _cone(loc, r1, r2, depth, mat, rot=(0, 0, 0), segs=8):
    bpy.ops.mesh.primitive_cone_add(vertices=segs, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return o


def _torus(loc, maj_r, min_r, mat, rot=(0, 0, 0), maj_seg=28, min_seg=10):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=maj_r,
        minor_radius=min_r,
        major_segments=maj_seg,
        minor_segments=min_seg,
        location=loc,
        rotation=rot,
    )
    o = bpy.context.active_object
    o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return o


def build_bimi_companion():
    """Bimi forme de base : petite masse sombre avec corne/queue recourbee, yeux de chat et sourire dente."""
    parts = []
    # Corps principal organique (une seule coque nette, zero z-fighting)
    parts.append(_sphere((0, 0, 0), 0.17, 0.145, 0.15, MAT_SHADOW_BODY, segs=22, rings=14))
    # Bouche sombre creusee devant pour faire ressortir les dents
    parts.append(_sphere((0, -0.125, -0.045), 0.095, 0.032, 0.045, MAT_SHADOW_INK, segs=14, rings=8))

    # Meche / queue recourbee au sommet (signature visuelle de Bimi sur aaren_img1.png)
    for i in range(6):
        u = i / 5.0
        ang = u * 1.9
        px = -0.03 - math.sin(ang) * 0.09
        py = 0.02 + u * 0.04
        pz = 0.13 + math.cos(ang * 0.65) * 0.10 - u * 0.015
        r = 0.052 * (1.0 - u * 0.75)
        parts.append(_sphere((px, py, pz), r, r * 0.9, r * 1.1, MAT_SHADOW_INK, segs=10, rings=6))

    # 2 yeux etroits lumineux avec pupille verticale de chat
    for side in (-1, 1):
        parts.append(
            _sphere(
                (side * 0.068, -0.125, 0.040),
                0.038,
                0.018,
                0.020,
                MAT_EYE_GLOW,
                rot=(0.0, 0.0, side * 0.35),
                segs=12,
                rings=8,
            )
        )
        parts.append(
            _sphere(
                (side * 0.068, -0.140, 0.040),
                0.009,
                0.010,
                0.017,
                MAT_SHADOW_INK,
                segs=8,
                rings=6,
            )
        )

    # Sourire large rempli de dents pointues
    for i in range(-3, 4):
        t = i / 3.0
        dx = t * 0.088
        dz = -0.042 + (t * t) * 0.026
        parts.append(
            _cone(
                (dx, -0.146 + abs(t) * 0.024, dz),
                0.011,
                0.001,
                0.028,
                MAT_WHITE_FANG,
                rot=(math.pi, 0, 0),
                segs=6,
            )
        )
        if abs(i) < 3:
            parts.append(
                _cone(
                    (dx + 0.012, -0.146 + abs(t) * 0.024, dz - 0.020),
                    0.010,
                    0.001,
                    0.024,
                    MAT_WHITE_FANG,
                    rot=(0, 0, 0),
                    segs=6,
                )
            )

    # 3 vrilles d'ombre effilees connectees au corps
    for side, z_off, yaw in ((-1, -0.05, -0.45), (1, -0.06, 0.45), (0, -0.11, 0.0)):
        parts.append(
            _cone(
                (side * 0.16, 0.04, z_off - 0.04),
                0.036,
                0.004,
                0.22,
                MAT_SHADOW_INK if side != 0 else MAT_VIOLET_NEON,
                rot=(math.radians(72), math.radians(-25 * side), yaw),
                segs=8,
            )
        )

    return join_and_name(parts, "FX_BimiCompanion")


def build_bimi_claw_slash():
    """Triple griffe d'ombre courbe (attaques de Bimi)."""
    parts = []
    for claw_idx, z_off in enumerate((-0.14, 0.0, 0.14)):
        r_outer = 0.85 - abs(claw_idx - 1) * 0.08
        r_inner = r_outer - 0.11
        bm = bmesh.new()
        steps = 16
        a0 = -math.pi * 0.42
        a1 = math.pi * 0.42
        ring_out = []
        ring_in = []
        for i in range(steps + 1):
            u = i / steps
            a = a0 + (a1 - a0) * u
            taper = math.sin(u * math.pi)
            ro = r_outer
            ri = r_outer - (ro - r_inner) * taper
            ring_out.append(bm.verts.new((math.cos(a) * ro, 0.0, math.sin(a) * ro + z_off)))
            ring_in.append(bm.verts.new((math.cos(a) * ri, 0.02, math.sin(a) * ri + z_off)))
        for i in range(steps):
            bm.faces.new((ring_in[i], ring_out[i], ring_out[i + 1], ring_in[i + 1]))
        parts.append(new_mesh_obj(f"ClawBlade_{claw_idx}", bm, MAT_SHADOW_INK if claw_idx != 1 else MAT_VIOLET_NEON))

        # Arete lumineuse lavande sur la griffe centrale
        if claw_idx == 1:
            bm_e = bmesh.new()
            e_out = []
            e_in = []
            for i in range(steps + 1):
                u = i / steps
                a = a0 + (a1 - a0) * u
                taper = math.sin(u * math.pi)
                e_out.append(bm_e.verts.new((math.cos(a) * (r_outer + 0.03), -0.01, math.sin(a) * (r_outer + 0.03))))
                e_in.append(bm_e.verts.new((math.cos(a) * (r_outer - 0.03 * taper), 0.0, math.sin(a) * (r_outer - 0.03 * taper))))
            for i in range(steps):
                bm_e.faces.new((e_in[i], e_out[i], e_out[i + 1], e_in[i + 1]))
            parts.append(new_mesh_obj("ClawEdge", bm_e, MAT_LAVENDER))

    return join_and_name(parts, "FX_BimiClawSlash")


def build_bimi_tendril_spike():
    """Vrille d'ombre barbelée s'allongeant vers +X (Fouet/Projection/Etreinte)."""
    parts = []
    segs = 10
    for i in range(segs):
        u = i / (segs - 1)
        x = u * 1.15
        z = math.sin(u * math.pi * 1.5) * 0.09
        r = 0.075 * (1.0 - u * 0.72)
        parts.append(_sphere((x, 0.0, z), 0.09, r, r, MAT_SHADOW_BODY if i % 2 == 0 else MAT_SHADOW_INK, segs=10, rings=6))
        if i in (3, 6):
            parts.append(_cone((x, 0.0, z + r * 1.3), 0.03, 0.002, 0.14, MAT_VIOLET_NEON, rot=(0, 0.3, 0), segs=6))
    parts.append(_cone((1.24, 0.0, math.sin(math.pi * 1.5) * 0.09), 0.055, 0.002, 0.26, MAT_LAVENDER, rot=(0, math.pi * 0.5, 0), segs=8))
    return join_and_name(parts, "FX_BimiTendrilSpike")


def build_bimi_shield_dome():
    """Forme Defense : dome bouclier d'ombre protecteur face +X avec yeux de Bimi."""
    parts = []
    # Coque demi-spherique frontale orientee +X
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.62, segments=24, ring_count=14, location=(0, 0, 0))
    dome = bpy.context.active_object
    bm = bmesh.new()
    bm.from_mesh(dome.data)
    for f in [f for f in bm.faces if sum(v.co.x for v in f.verts) < -0.05]:
        bm.faces.remove(f)
    for v in [v for v in bm.verts if not v.link_faces]:
        bm.verts.remove(v)
    bm.to_mesh(dome.data)
    bm.free()
    dome.scale = (0.65, 0.88, 1.08)
    bpy.ops.object.transform_apply(scale=True)
    dome.data.materials.append(MAT_SHIELD_DOME)
    bpy.ops.object.shade_smooth()
    parts.append(dome)

    # Anneau frontal lumineux
    parts.append(_torus((0.02, 0.0, 0.0), 0.58, 0.032, MAT_VIOLET_NEON, rot=(0, math.pi * 0.5, 0), maj_seg=28, min_seg=8))

    # Yeux menacants de Bimi en facade du bouclier (+X)
    for side in (-1, 1):
        parts.append(_sphere((0.39, side * 0.15, 0.14), 0.025, 0.075, 0.035, MAT_EYE_GLOW, rot=(side * 0.3, 0, 0), segs=10, rings=6))
    # Dents en arc sur la facade du bouclier
    for i in range(-3, 4):
        t = i / 3.0
        parts.append(_cone((0.38, t * 0.19, -0.10 + t * t * 0.05), 0.024, 0.002, 0.06, MAT_WHITE_FANG, rot=(math.pi, 0, 0), segs=6))

    return join_and_name(parts, "FX_BimiShieldDome")


def build_bimi_giant_maw():
    """Gueule geante de Bimi (contre morsure, etat SWALLOWED et Forme Suppressive Koglog)."""
    parts = []
    # Coque sombre de la machoire superieure et inferieure
    parts.append(_sphere((0, 0.04, 0.22), 0.56, 0.50, 0.34, MAT_SHADOW_INK, segs=18, rings=10))
    parts.append(_sphere((0, 0.04, -0.22), 0.54, 0.48, 0.30, MAT_SHADOW_BODY, segs=18, rings=10))

    # Rangees de crocs aceres en cercle devant (-Y Blender = +Z glTF)
    for i in range(-4, 5):
        a = (i / 4.0) * 0.95
        fx = math.sin(a) * 0.42
        fy = -0.34 + (1.0 - math.cos(a)) * 0.22
        parts.append(_cone((fx, fy, 0.12), 0.045, 0.003, 0.18, MAT_WHITE_FANG, rot=(math.pi, 0, 0), segs=6))
        parts.append(_cone((fx, fy, -0.12), 0.042, 0.003, 0.16, MAT_WHITE_FANG, rot=(0, 0, 0), segs=6))

    # Grands yeux de chat furieux
    for side in (-1, 1):
        parts.append(_sphere((side * 0.24, -0.36, 0.34), 0.11, 0.04, 0.05, MAT_EYE_GLOW, rot=(0, 0, side * 0.4), segs=12, rings=8))

    # Vrilles rayonnantes Koglog
    for i in range(6):
        ang = (i / 6.0) * math.pi * 2.0
        parts.append(
            _cone(
                (math.cos(ang) * 0.62, 0.08, math.sin(ang) * 0.56),
                0.08,
                0.005,
                0.48,
                MAT_VIOLET_NEON if i % 2 == 0 else MAT_SHADOW_BODY,
                rot=(0, math.pi * 0.5 - ang, 0),
                segs=8,
            )
        )
    return join_and_name(parts, "FX_BimiGiantMaw")


def build_bimi_trampoline():
    """Coussin trampoline elastique de Bimi au sol."""
    parts = []
    # Galette sombre au sol (XY Blender -> XZ glTF)
    parts.append(_sphere((0, 0, 0.06), 0.62, 0.54, 0.11, MAT_SHADOW_BODY, segs=24, rings=10))
    parts.append(_torus((0, 0, 0.11), 0.54, 0.035, MAT_VIOLET_NEON, rot=(0, 0, 0), maj_seg=28, min_seg=8))
    parts.append(_torus((0, 0, 0.13), 0.32, 0.022, MAT_LAVENDER, rot=(0, 0, 0), maj_seg=24, min_seg=8))
    for side in (-1, 1):
        parts.append(_sphere((side * 0.16, -0.18, 0.14), 0.06, 0.03, 0.02, MAT_EYE_GLOW, rot=(0, 0, side * 0.3), segs=10, rings=6))
    return join_and_name(parts, "FX_BimiTrampoline")


def build_koglog_aura_ring():
    """Anneau d'aura Koglog Install au sol (violet + or)."""
    parts = []
    parts.append(_torus((0, 0, 0.03), 0.85, 0.042, MAT_VIOLET_NEON, maj_seg=32, min_seg=8))
    parts.append(_torus((0, 0, 0.05), 0.68, 0.025, MAT_KOGLOG_GOLD, maj_seg=28, min_seg=8))
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.82, depth=0.012, location=(0, 0, 0.015))
    disc = bpy.context.active_object
    disc.data.materials.append(MAT_AURA_DISC)
    parts.append(disc)
    for i in range(8):
        a = (i / 8.0) * math.pi * 2.0
        parts.append(
            _cone(
                (math.cos(a) * 0.78, math.sin(a) * 0.78, 0.14),
                0.045,
                0.003,
                0.26,
                MAT_KOGLOG_GOLD if i % 2 == 0 else MAT_SHADOW_INK,
                rot=(0, 0, a),
                segs=6,
            )
        )
    return join_and_name(parts, "FX_KoglogAuraRing")


def build_impact_burst():
    parts = []
    for i in range(12):
        a = (i / 12.0) * math.pi * 2.0
        length = 0.38 if i % 2 == 0 else 0.24
        parts.append(
            _cone(
                (math.cos(a) * length * 0.45, 0.0, math.sin(a) * length * 0.45),
                0.044,
                0.002,
                length,
                MAT_VIOLET_NEON if i % 2 == 0 else MAT_KOGLOG_GOLD,
                rot=(0.0, math.pi * 0.5 - a, 0.0),
                segs=6,
            )
        )
    parts.append(_sphere((0, 0, 0), 0.095, 0.095, 0.095, MAT_WHITE_FANG, segs=10, rings=6))
    return join_and_name(parts, "FX_ImpactBurst")


def build_star4():
    bm = bmesh.new()
    vf = bm.verts.new((0.0, -0.04, 0.0))
    vb = bm.verts.new((0.0, 0.04, 0.0))
    ring = []
    for i in range(8):
        a = (i / 8.0) * math.pi * 2.0
        r = 0.22 if i % 2 == 0 else 0.055
        ring.append(bm.verts.new((math.cos(a) * r, 0.0, math.sin(a) * r)))
    for i in range(8):
        j = (i + 1) % 8
        bm.faces.new((vf, ring[i], ring[j]))
        bm.faces.new((vb, ring[j], ring[i]))
    obj = new_mesh_obj("FX_Star4", bm, MAT_KOGLOG_GOLD, smooth=False)
    obj.data.name = "FX_Star4_Mesh"
    return obj


fx_objects = [
    build_bimi_companion(),
    build_bimi_claw_slash(),
    build_bimi_tendril_spike(),
    build_bimi_shield_dome(),
    build_bimi_giant_maw(),
    build_bimi_trampoline(),
    build_koglog_aura_ring(),
    build_impact_burst(),
    build_star4(),
]

for obj in fx_objects:
    obj.location = (0.0, 0.0, 0.0)

os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    export_materials="EXPORT",
    export_yup=True,
    export_apply=True,
)
print(f"AAREN_FX_GLB_EXPORTED: {len(fx_objects)} 3D assets -> {OUT_GLB}")

# Planche d'apercu rapide 3x3
cols = 3
spacing = 2.1
for idx, obj in enumerate(fx_objects):
    c = idx % cols
    r = idx // cols
    obj.location = ((c - 1.0) * spacing, 0.0, (1.0 - r) * spacing)

cam_d = bpy.data.cameras.new("PreviewCam")
cam_d.type = "ORTHO"
cam_d.ortho_scale = 7.4
cam = bpy.data.objects.new("PreviewCam", cam_d)
bpy.context.scene.collection.objects.link(cam)
cam.location = (0.0, -8.0, 0.0)
cam.rotation_euler = (math.radians(90), 0.0, 0.0)
bpy.context.scene.camera = cam

ld = bpy.data.lights.new("Key", type="SUN")
ld.energy = 2.4
lo = bpy.data.objects.new("Key", ld)
bpy.context.scene.collection.objects.link(lo)
lo.rotation_euler = (math.radians(55), 0, math.radians(25))

world = bpy.data.worlds.new("PreviewWorld")
bpy.context.scene.world = world
if world.node_tree:
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.07, 0.04, 0.14, 1.0)
        bg.inputs[1].default_value = 1.0

sc = bpy.context.scene
engines = [e.identifier for e in sc.render.bl_rna.properties["engine"].enum_items]
sc.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
sc.render.resolution_x = 1080
sc.render.resolution_y = 1080
sc.render.filepath = PREVIEW_PNG
bpy.ops.render.render(write_still=True)
print(f"AAREN_FX_PREVIEW_RENDERED: {PREVIEW_PNG}")
