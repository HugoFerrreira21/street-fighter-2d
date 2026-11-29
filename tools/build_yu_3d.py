
import math, os, sys, bpy, bmesh
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
MODELS = os.path.join(PROJECT_DIR, "assets", "models")
BOW_GLB = os.path.join(MODELS, "yu_bow.glb")
ARROW_GLB = os.path.join(MODELS, "yu_arrow.glb")
MASKS_GLB = os.path.join(MODELS, "yu_masks.glb")

MASKS = ["bear", "wolf", "eagle", "fox"]
MCOLORS = {
    "bear": (0.83, 0.635, 0.30, 1.0),
    "wolf": (0.58, 0.64, 0.70, 1.0),
    "eagle": (0.98, 0.75, 0.14, 1.0),
    "fox": (0.96, 0.45, 0.71, 1.0),
}

def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def mat_emission(name, color, strength=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = color
    em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return m

def mat_principled(name, color, metallic=0.0, rough=0.4):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = color
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    return m

def cyl(name, p1, p2, r, mat):
    p1, p2 = Vector(p1), Vector(p2)
    d = p2 - p1
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=r, depth=d.length, location=(p1+p2)/2)
    o = bpy.context.active_object; o.name = name
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = d.to_track_quat("Z", "Y")
    if mat: o.data.materials.append(mat)
    return o

def sphere(name, loc, r, mat, scale=(1,1,1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=12, ring_count=6)
    o = bpy.context.active_object; o.name = name
    o.scale = scale; bpy.ops.object.transform_apply(scale=True)
    if mat: o.data.materials.append(mat)
    return o

def cone(name, loc, r, d, mat, rot=(0,0,0)):
    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=r, radius2=0, depth=d, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name
    if mat: o.data.materials.append(mat)
    return o

def build_bow():
    clean()
    wood = mat_principled("Wood", (0.23, 0.14, 0.07, 1.0), rough=0.6)
    wood_d = mat_principled("WoodDark", (0.15, 0.09, 0.04, 1.0), rough=0.7)
    string_m = mat_emission("String", (0.9, 0.92, 0.95, 1.0), 0.3)
    metal = mat_principled("Metal", (0.6, 0.62, 0.65, 1.0), metallic=0.9, rough=0.25)
    H = 1.50; CV = 0.12
    for mask in MASKS:
        mc = MCOLORS[mask]
        accent = mat_emission(f"Acc_{mask}", mc, 0.8)
        objs = []
        for i in range(10):
            t0 = i/10; t1 = (i+1)/10
            y0 = -H/2 + H*t0; y1 = -H/2 + H*t1
            x0 = CV*math.sin(t0*math.pi); x1 = CV*math.sin(t1*math.pi)
            r = 0.018 if (t0 < 0.15 or t0 > 0.85) else 0.022
            objs.append(cyl(f"Bow_{mask}_l{i}", (x0,y0,0), (x1,y1,0), r, wood))
        objs.append(cyl(f"Bow_{mask}_grip", (CV,-0.06,0), (CV,0.06,0), 0.028, wood_d))
        objs.append(cyl(f"Bow_{mask}_rib", (CV+0.01,-0.04,0), (CV+0.01,0.04,0), 0.032, accent))
        objs.append(cyl(f"Bow_{mask}_str", (0,H/2,-0.005), (0,-H/2,-0.005), 0.004, string_m))
        objs.append(sphere(f"Bow_{mask}_nt", (0,H/2+0.01,0), 0.015, metal))
        objs.append(sphere(f"Bow_{mask}_nb", (0,-H/2-0.01,0), 0.015, metal))
        if mask == "bear":
            objs.append(sphere(f"Bow_bear_paw", (CV+0.02,0.12,0), 0.025, accent, (1,0.6,1)))
        elif mask == "wolf":
            for i in range(3):
                objs.append(cone(f"Bow_wolf_f{i}", (CV+0.03,0.10-i*0.03,0), 0.01, 0.04, accent, (math.pi,0,0)))
        elif mask == "eagle":
            for i in range(4):
                t = i/3; fy = -0.3+0.6*t
                fx = CV*math.sin((fy+0.75)/1.5*math.pi)+0.03
                o = sphere(f"Bow_eagle_f{i}", (fx,fy,0.01), 0.035, accent, (0.3,1.4,0.15))
                o.rotation_euler = (0,0,math.radians(15))
                objs.append(o)
        elif mask == "fox":
            for i in range(3):
                t = i/2; ry = 0.15-0.3*t
                rx = CV+0.025+0.01*math.sin(i*2)
                objs.append(sphere(f"Bow_fox_r{i}", (rx,ry,0.02), 0.02, accent, (0.4,1.0,0.2)))
        coll = bpy.data.collections.new(f"Bow_{mask}")
        bpy.context.scene.collection.children.link(coll)
        for o in objs:
            coll.objects.link(o)
            bpy.context.scene.collection.objects.unlink(o)
    bpy.ops.export_scene.gltf(filepath=BOW_GLB, export_format="GLB", export_yup=True)
    print(f"[Yu] Arc: {BOW_GLB}")

def build_arrow():
    clean()
    wood = mat_principled("ArrowWood", (0.55, 0.35, 0.15, 1.0), rough=0.5)
    metal = mat_principled("ArrowMetal", (0.7, 0.72, 0.75, 1.0), metallic=0.95, rough=0.15)
    L = 0.60
    for mask in MASKS:
        mc = MCOLORS[mask]
        fletch = mat_emission(f"Fletch_{mask}", mc, 0.6)
        objs = []
        objs.append(cyl(f"Arr_{mask}_shaft", (0,-L/2,0), (0,L/2,0), 0.006, wood))
        objs.append(cone(f"Arr_{mask}_tip", (0,L/2+0.02,0), 0.012, 0.04, metal))
        objs.append(cyl(f"Arr_{mask}_nock", (0,-L/2,0), (0,-L/2+0.02,0), 0.008, metal))
        for i in range(3):
            a = i*(2*math.pi/3)
            px = 0.015*math.cos(a); pz = 0.015*math.sin(a)
            o = sphere(f"Arr_{mask}_f{i}", (px,-L/2+0.06,pz), 0.03, fletch, (1.0,0.35,0.12))
            o.rotation_euler = (0, math.radians(20), a)
            objs.append(o)
        coll = bpy.data.collections.new(f"Arrow_{mask}")
        bpy.context.scene.collection.children.link(coll)
        for o in objs:
            coll.objects.link(o)
            bpy.context.scene.collection.objects.unlink(o)
    bpy.ops.export_scene.gltf(filepath=ARROW_GLB, export_format="GLB", export_yup=True)
    print(f"[Yu] Fleche: {ARROW_GLB}")

# =============================================================================
# Masques animaux galbes (assets/models/yu_masks.glb)
# =============================================================================
# Couleurs officielles du set (meme palette que MASK_COLORS du moteur JS) :
# Ours marron foncé/cuivre, Loup gris/anthracite, Aigle blanc pur, Renard orange vif.
MASK_BODY_COLORS = {
    "bear": (0.706, 0.325, 0.035, 1.0),
    "wolf": (0.294, 0.333, 0.388, 1.0),
    "eagle": (0.973, 0.980, 0.988, 1.0),
    "fox": (0.976, 0.451, 0.086, 1.0),
}


def _mask_shell(name, rx, ry, depth, thickness, mat):
    """Coque faciale fine et galbee : calotte d'ellipsoide orientee face +Z,
    paroi fine via Solidify -> exterieur convexe, arriere CONCAVE qui epouse
    le visage (un vrai masque japonais/tribal, jamais une boule pleine)."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=36, ring_count=18, radius=1.0, location=(0, 0, 0))
    o = bpy.context.active_object
    o.name = name
    o.scale = (rx, ry, depth)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    # Garde uniquement la calotte avant (face +Z) : l'arriere reste concave
    doomed = [f for f in bm.faces if sum(v.co.z for v in f.verts) <= 0.0]
    for f in doomed:
        bm.faces.remove(f)
    lost = [v for v in bm.verts if not v.link_faces]
    for v in lost:
        bm.verts.remove(v)
    bm.to_mesh(me)
    bm.free()
    me.update()
    mod = o.modifiers.new("ThinWall", 'SOLIDIFY')
    mod.thickness = thickness
    mod.offset = 1.0
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.shade_smooth()
    bpy.ops.object.modifier_apply(modifier="ThinWall")
    if mat:
        o.data.materials.append(mat)
    return o


def _mask_blob(name, loc, half, mat, rot=(0, 0, 0), segs=20, rings=10):
    """Sphere aplatie (orbites, joues, museaux) : half = demi-etendue par axe."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, segments=segs, ring_count=rings, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = half
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.rotation_euler = rot
    if mat:
        o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return o


def _mask_cone(name, loc, r, depth, mat, rot=(0, 0, 0), segs=14):
    """Cone (oreilles, museaux, crocs) : apex vers +Z par defaut."""
    bpy.ops.mesh.primitive_cone_add(vertices=segs, radius1=r, radius2=0.0, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    if mat:
        o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return o


def _mask_box(name, loc, half, mat, rot=(0, 0, 0)):
    """Brique fine (motifs tribaux du Kitsune) : half = demi-etendue par axe."""
    bpy.ops.mesh.primitive_cube_add(size=2.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = half
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        o.data.materials.append(mat)
    return o


def _mask_eyes(prefix, socket_mat, pupil_mat, x, y, z, sx, sy, tilt=0.0, pupil=(0.011, 0.008, 0.006)):
    """Paire d'yeux : orbite sombre + pupille lumineuse (fente du masque)."""
    objs = []
    for side in (-1, 1):
        tag = "L" if side < 0 else "R"
        objs.append(_mask_blob(f"{prefix}_eye_{tag}", (side * x, y, z), (sx, sy, 0.010), socket_mat, (0, 0, tilt * side)))
        objs.append(_mask_blob(f"{prefix}_pupil_{tag}", (side * x, y, z + 0.009), pupil, pupil_mat, (0, 0, tilt * side)))
    return objs


def _bake_gltf_face_z(objs):
    """Tous les GLB du projet sont exportes en Y-up : (x, y, z) glTF = (x, z, -y)
    Blender. On tourne chaque objet de +90 degres autour de X pour que la face
    (+Z Blender) reste +Z glTF et que le haut (+Y Blender) devienne +Y glTF."""
    rot = Euler((math.pi / 2, 0.0, 0.0), 'XYZ').to_quaternion()
    for o in objs:
        o.rotation_mode = 'QUATERNION'
        o.location.rotate(rot)
        o.rotation_quaternion = rot @ o.rotation_quaternion


def _mask_bear(objs, mats):
    """Ours : coque large, petites oreilles rondes, museau plat sculpte,
    sourcils marques, fentes d'yeux sombres lumineuses."""
    body, dark, light, glow = mats["bear"], mats["dark"], mats["bear_light"], mats["glow_bear"]
    objs.append(_mask_shell("Mask_bear_shell", 0.088, 0.094, 0.028, 0.009, body))
    for side in (-1, 1):
        tag = "L" if side < 0 else "R"
        objs.append(_mask_blob(f"Mask_bear_ear_{tag}", (side * 0.050, 0.094, 0.004), (0.026, 0.026, 0.016), body))
        objs.append(_mask_blob(f"Mask_bear_earin_{tag}", (side * 0.050, 0.096, 0.013), (0.014, 0.014, 0.008), dark))
        objs.append(_mask_blob(f"Mask_bear_brow_{tag}", (side * 0.036, 0.044, 0.026), (0.030, 0.009, 0.009), dark, (0, 0, side * 0.30)))
    objs.append(_mask_blob("Mask_bear_muzzle", (0.0, -0.028, 0.030), (0.055, 0.040, 0.020), light))
    objs.append(_mask_blob("Mask_bear_nose", (0.0, -0.010, 0.048), (0.022, 0.016, 0.013), dark))
    objs.extend(_mask_eyes("Mask_bear", dark, glow, x=0.037, y=0.012, z=0.023, sx=0.028, sy=0.014, tilt=-0.12))


def _mask_cone_up(name, loc, r, depth, mat, splay=0.0, segs=14):
    """Cone pointant vers le HAUT (+Y du repere d'auteur), ecarte de splay radians."""
    o = _mask_cone(name, loc, r, depth, mat, (0, 0, 0), segs=segs)
    o.rotation_mode = 'QUATERNION'
    q_up = Euler((-math.pi / 2, 0.0, 0.0), 'XYZ').to_quaternion()
    q_splay = Euler((0.0, 0.0, splay), 'XYZ').to_quaternion()
    o.rotation_quaternion = q_splay @ q_up
    return o


def _mask_wolf(objs, mats):
    """Loup : coque anguleuse affutee, oreilles pointues dressees, museau
    profile vers l'avant, crocs discrets, yeux percants."""
    body, dark, light, glow = mats["wolf"], mats["dark"], mats["wolf_light"], mats["glow_wolf"]
    objs.append(_mask_shell("Mask_wolf_shell", 0.081, 0.100, 0.030, 0.008, body))
    for side in (-1, 1):
        tag = "L" if side < 0 else "R"
        objs.append(_mask_cone_up(f"Mask_wolf_ear_{tag}", (side * 0.048, 0.122, 0.0), 0.025, 0.078, body, splay=-side * 0.16))
        objs.append(_mask_cone_up(f"Mask_wolf_earin_{tag}", (side * 0.048, 0.124, 0.012), 0.013, 0.052, dark, splay=-side * 0.16))
        # Joue en lame : la coque affutee se termine en pointe vers l'exterieur-bas
        cheek = _mask_cone(f"Mask_wolf_cheek_{tag}", (side * 0.075, -0.050, 0.006), 0.013, 0.055, light)
        cheek.rotation_mode = 'QUATERNION'
        cheek.rotation_quaternion = Vector((side * 0.88, -0.40, 0.25)).normalized().to_track_quat("Z", "Y")
        objs.append(cheek)
        objs.append(_mask_cone(f"Mask_wolf_fang_{tag}", (side * 0.016, -0.064, 0.040), 0.006, 0.024, light, (math.radians(90), 0, 0), segs=10))
    objs.append(_mask_cone("Mask_wolf_snout", (0.0, -0.034, 0.046), 0.029, 0.088, light, (math.radians(8), 0, 0), segs=12))
    objs.append(_mask_blob("Mask_wolf_nose", (0.0, -0.030, 0.088), (0.015, 0.012, 0.012), dark))
    objs.extend(_mask_eyes("Mask_wolf", dark, glow, x=0.035, y=0.020, z=0.024, sx=0.026, sy=0.010, tilt=-0.22, pupil=(0.010, 0.004, 0.005)))


def _mask_eagle(objs, mats):
    """Aigle : coque blanc pur effilee en plumes laterales, bec crochu fin et
    elegant, couronne de plumes au front, details or/ambre."""
    body, dark, gold, glow = mats["eagle"], mats["dark"], mats["gold"], mats["glow_eagle"]
    objs.append(_mask_shell("Mask_eagle_shell", 0.079, 0.093, 0.026, 0.008, body))
    for side in (-1, 1):
        tag = "L" if side < 0 else "R"
        # Plumes laterales : la coque s'effile en plumage le long des joues
        for i in range(3):
            objs.append(_mask_blob(
                f"Mask_eagle_feather_{tag}{i}",
                (side * (0.070 - i * 0.006), -0.018 - i * 0.030, 0.008),
                (0.024, 0.007, 0.005),
                gold if i == 0 else body,
                (0, 0, -side * (0.55 + i * 0.30)),
            ))
        objs.append(_mask_blob(f"Mask_eagle_brow_{tag}", (side * 0.033, 0.036, 0.022), (0.030, 0.010, 0.009), gold, (0, 0, side * 0.35)))
    # Couronne de plumes au front
    for i in range(-2, 3):
        objs.append(_mask_cone_up(f"Mask_eagle_crest{i + 2}", (i * 0.024, 0.082 - abs(i) * 0.014, 0.006), 0.010, 0.046, body, splay=i * 0.55, segs=10))
    # Bec crochu fin et elegant : cone doru vers l'avant + crochet vers le bas
    objs.append(_mask_cone("Mask_eagle_beak", (0.0, -0.016, 0.030), 0.018, 0.058, gold, (math.radians(14), 0, 0), segs=12))
    objs.append(_mask_cone("Mask_eagle_beak_hook", (0.0, -0.036, 0.078), 0.008, 0.024, gold, (math.radians(90), 0, 0), segs=10))
    objs.extend(_mask_eyes("Mask_eagle", dark, glow, x=0.033, y=0.016, z=0.020, sx=0.024, sy=0.012, tilt=-0.15))


def _mask_fox(objs, mats):
    """Renard : vrai masque Kitsune — orange vif, joues blanches, motifs
    tribaux rouges/sombres, grandes oreilles pointues hautes, museau fin
    effile, yeux en amande."""
    body, dark, white, tribal, glow = mats["fox"], mats["dark"], mats["fox_white"], mats["fox_tribal"], mats["glow_fox"]
    objs.append(_mask_shell("Mask_fox_shell", 0.081, 0.096, 0.028, 0.009, body))
    for side in (-1, 1):
        tag = "L" if side < 0 else "R"
        objs.append(_mask_cone_up(f"Mask_fox_ear_{tag}", (side * 0.046, 0.126, 0.0), 0.028, 0.092, body, splay=-side * 0.14))
        objs.append(_mask_cone_up(f"Mask_fox_earin_{tag}", (side * 0.046, 0.128, 0.014), 0.014, 0.062, dark, splay=-side * 0.14))
        objs.append(_mask_blob(f"Mask_fox_cheek_{tag}", (side * 0.050, -0.034, 0.018), (0.040, 0.028, 0.012), white))
        objs.append(_mask_box(f"Mask_fox_tribal_{tag}", (side * 0.058, -0.020, 0.026), (0.0035, 0.020, 0.006), tribal, (0, 0, side * 1.25)))
    # Motifs tribaux du front (signature Kitsune)
    for i in range(-1, 2):
        objs.append(_mask_box(f"Mask_fox_mark{i + 1}", (i * 0.030, 0.058 - abs(i) * 0.012, 0.024), (0.004, 0.026, 0.007), tribal, (0, 0, i * 0.5)))
    objs.append(_mask_cone("Mask_fox_snout", (0.0, -0.038, 0.038), 0.021, 0.068, white, (math.radians(16), 0, 0), segs=12))
    objs.append(_mask_blob("Mask_fox_nose", (0.0, -0.046, 0.072), (0.012, 0.010, 0.010), dark))
    objs.extend(_mask_eyes("Mask_fox", dark, glow, x=0.036, y=0.014, z=0.022, sx=0.026, sy=0.011, tilt=-0.30))


def build_masks():
    clean()
    mats = {
        "dark": mat_principled("MaskDark", (0.031, 0.043, 0.086, 1.0), rough=0.85),
        "gold": mat_principled("MaskGold", (0.961, 0.620, 0.043, 1.0), metallic=0.25, rough=0.35),
        "bear": mat_principled("MaskBearBody", MASK_BODY_COLORS["bear"], rough=0.48),
        "bear_light": mat_principled("MaskBearMuzzle", (0.80, 0.52, 0.24, 1.0), rough=0.55),
        "glow_bear": mat_emission("MaskBearGlow", (1.0, 0.72, 0.28, 1.0), 1.8),
        "wolf": mat_principled("MaskWolfBody", MASK_BODY_COLORS["wolf"], rough=0.45),
        "wolf_light": mat_principled("MaskWolfLight", (0.796, 0.835, 0.882, 1.0), rough=0.4),
        "glow_wolf": mat_emission("MaskWolfGlow", (1.0, 0.85, 0.50, 1.0), 2.0),
        "eagle": mat_principled("MaskEagleBody", MASK_BODY_COLORS["eagle"], rough=0.3),
        "glow_eagle": mat_emission("MaskEagleGlow", (1.0, 0.82, 0.35, 1.0), 2.0),
        "fox": mat_principled("MaskFoxBody", MASK_BODY_COLORS["fox"], rough=0.42),
        "fox_white": mat_principled("MaskFoxWhite", (1.0, 0.969, 0.929, 1.0), rough=0.35),
        "fox_tribal": mat_principled("MaskFoxTribal", (0.55, 0.12, 0.10, 1.0), rough=0.6),
        "glow_fox": mat_emission("MaskFoxGlow", (1.0, 0.55, 0.20, 1.0), 1.9),
    }
    builders = {"bear": _mask_bear, "wolf": _mask_wolf, "eagle": _mask_eagle, "fox": _mask_fox}
    for key in MASKS:
        objs = []
        builders[key](objs, mats)
        # Oriente la face (+Z a la modele) vers +Z glTF (export Y-up du projet)
        _bake_gltf_face_z(objs)
        coll = bpy.data.collections.new(f"Mask_{key}")
        bpy.context.scene.collection.children.link(coll)
        for o in objs:
            coll.objects.link(o)
            bpy.context.scene.collection.objects.unlink(o)
    bpy.ops.export_scene.gltf(filepath=MASKS_GLB, export_format="GLB", export_yup=True)
    print(f"[Yu] Masques: {MASKS_GLB}")


if __name__ == "__main__":
    args = set(sys.argv[1:])
    print("[Yu] === Assets 3D ===")
    if "--masks" in args:
        # Regenere uniquement les masques (yu_bow.glb / yu_arrow.glb intouches)
        build_masks()
    else:
        build_bow()
        build_arrow()
        build_masks()
    print("[Yu] === Termine ===")
