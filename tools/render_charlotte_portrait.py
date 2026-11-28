"""
Rendu du portrait officiel de Charlotte (Apollon - Twin-Blade Dancer) dans Blender 5.3 :
  assets/sprites/charlotte_idle.png (288x288 RGBA transparent)

Respecte strictement GEMINI.md :
- Pose asymetrique de danseuse combattante (ligne d'action courbe, epaules et hanches en opposition)
- Interpolation des keyframes en CONSTANT
- Simulation sur plusieurs frames via scene.frame_set() pour stabiliser les Spring Bones VRM
- Attache de la vraie double-lame sculptee FX_BladeCombined (assets/models/charlotte_fx.glb) en main droite
- Eclairage 3 points calibre pour peau claire / cheveux blonds / acier argente + rim bleu ciel
"""

import math
import os
import bpy
from mathutils import Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
VRM_PATH = os.path.join(PROJECT_DIR, "assets", "models", "CharlotteV1.vrm")
FX_GLB_PATH = os.path.join(PROJECT_DIR, "assets", "models", "charlotte_fx.glb")
PORTRAIT_PNG = os.path.join(PROJECT_DIR, "assets", "sprites", "charlotte_idle.png")

FRAME_SIZE = 288

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=VRM_PATH)

# Nettoyer d'eventuels objets helpers d'import glTF (ex: Icosphere custom bone shape)
for obj in list(bpy.data.objects):
    if obj.type == "MESH" and obj.name.lower().startswith("icosphere"):
        bpy.data.objects.remove(obj, do_unlink=True)

arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body_mesh = next((o for o in bpy.data.objects if o.type == "MESH" and "Body" in o.name), None)
all_char_meshes = [o for o in bpy.data.objects if o.type == "MESH"]

# Detecter l'orientation native du VRM (VRM 0.x face -Y en Blender, VRM 1.0 face +Y en Blender)
face_mesh = next((o for o in all_char_meshes if "Face" in o.name), None)
face_center_y = 0.0
if face_mesh:
    bpy.context.view_layer.update()
    ys = [(face_mesh.matrix_world @ v.co).y for v in face_mesh.data.vertices]
    face_center_y = sum(ys) / max(1, len(ys))
# Angle 3/4 dynamique vers la droite (+42 deg si face -Y, -138 deg si face +Y) pour bien voir son visage & sa garde !
BASE_YAW_DEG = -138.0 if face_center_y > 0.0 else 42.0
print(f"CHARLOTTE_FACE_Y={face_center_y:.4f} -> BASE_YAW_DEG={BASE_YAW_DEG}")

arm.rotation_mode = "XYZ"
arm.rotation_euler = (0.0, 0.0, math.radians(BASE_YAW_DEG))
for pb in arm.pose.bones:
    pb.rotation_mode = "XYZ"

# Importer la vraie double-lame FX_BladeCombined depuis assets/models/charlotte_fx.glb
before_objs = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=FX_GLB_PATH)
imported_fx = [o for o in bpy.data.objects if o not in before_objs]
blade = None
for o in imported_fx:
    if o.name == "FX_BladeCombined":
        blade = o
    else:
        bpy.data.objects.remove(o, do_unlink=True)

if blade is not None:
    # Calibrer les materiaux de la lame pour le rendu portrait 2D (contraste acier / bleu net, sans surexposition)
    for slot in blade.material_slots:
        mat = slot.material
        if not mat or not mat.node_tree:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        if "SteelWhite" in mat.name:
            bsdf.inputs["Base Color"].default_value = (0.76, 0.84, 0.94, 1.0)
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = 0.12
        elif "SteelEdge" in mat.name:
            bsdf.inputs["Base Color"].default_value = (0.85, 0.93, 1.0, 1.0)
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = 0.35
        elif "CloudWhite" in mat.name:
            bsdf.inputs["Base Color"].default_value = (0.88, 0.92, 0.98, 1.0)
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = 0.15

    # La position/orientation monde exacte de FX_BladeCombined sera alignee sur la paume droite apres la pose !
    blade.rotation_mode = "XYZ"
    blade.scale = (0.86, 0.86, 0.86)

# Assurer une lecture anime nette des materiaux VRM (reduire l'emission excessive si presente)
for obj in all_char_meshes:
    for slot in obj.material_slots:
        mat = slot.material
        if not mat or not mat.node_tree:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf and "Emission Strength" in bsdf.inputs:
            if bsdf.inputs["Emission Strength"].default_value > 0.35:
                bsdf.inputs["Emission Strength"].default_value = 0.25

# Camera orthographique calibree sur le cadrage officiel Sonya (288x288 RGBA)
cam_data = bpy.data.cameras.new("Cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 2.20
cam_obj = bpy.data.objects.new("Cam", cam_data)
bpy.context.scene.collection.objects.link(cam_obj)
cam_obj.location = (-0.06, -4.0, 0.88)
cam_obj.rotation_euler = (math.radians(90), 0.0, 0.0)
bpy.context.scene.camera = cam_obj


def add_light(name, loc, rot, energy, color=(1, 1, 1), size=2.5):
    ld = bpy.data.lights.new(name, type="AREA")
    ld.energy = energy
    ld.color = color
    ld.size = size
    lo = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(lo)
    lo.location = loc
    lo.rotation_euler = tuple(math.radians(a) for a in rot)


# Eclairage studio doux & contraste (evite tout cramage des blancs/peau claire) + rim bleu ciel Charlotte
add_light("Key", (2.4, -3.2, 2.5), (58, 0, 36), 195, (1.0, 0.96, 0.92), 2.8)
add_light("Fill", (-2.4, -2.6, 1.4), (76, 0, -40), 75, (0.86, 0.92, 1.0), 3.6)
add_light("Rim", (-1.6, 2.5, 2.1), (118, 0, -142), 185, (0.34, 0.72, 1.0), 2.4)

world = bpy.data.worlds.new("World")
bpy.context.scene.world = world
if world.node_tree:
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.48, 0.54, 0.66, 1.0)
        bg.inputs[1].default_value = 0.42

scene = bpy.context.scene
engines = [e.identifier for e in scene.render.bl_rna.properties["engine"].enum_items]
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
if hasattr(scene.eevee, "taa_render_samples"):
    scene.eevee.taa_render_samples = 16
scene.view_settings.view_transform = "Standard"
scene.view_settings.exposure = -0.35
scene.render.film_transparent = True
scene.render.resolution_x = FRAME_SIZE
scene.render.resolution_y = FRAME_SIZE
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"


def set_bone(name, rx=0.0, ry=0.0, rz=0.0):
    if name in arm.pose.bones:
        arm.pose.bones[name].rotation_euler = Euler(
            (math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ"
        )


def set_hips(dx=0.0, dy=0.0, dz=0.0, rx=0.0, ry=0.0, rz=0.0):
    if "J_Bip_C_Hips" in arm.pose.bones:
        pb = arm.pose.bones["J_Bip_C_Hips"]
        pb.location = (dx, dy, dz)
        pb.rotation_euler = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ")


def make_hand_grips():
    # Main droite fermee fermement autour du double manche
    for finger in ("Index", "Middle", "Ring", "Little"):
        for seg in ("1", "2", "3"):
            set_bone(f"J_Bip_R_{finger}{seg}", rz=72)
    set_bone("J_Bip_R_Thumb1", ry=38, rz=24)
    set_bone("J_Bip_R_Thumb2", rz=48)

    # Main gauche gracieuse de danseuse (doigts legerement courbes)
    for idx, finger in enumerate(("Index", "Middle", "Ring", "Little")):
        curl = 16 + idx * 7
        set_bone(f"J_Bip_L_{finger}1", rz=-curl)
        set_bone(f"J_Bip_L_{finger}2", rz=-curl * 1.1)
        set_bone(f"J_Bip_L_{finger}3", rz=-curl * 0.8)
    set_bone("J_Bip_L_Thumb1", ry=-18, rz=-10)


def ground_character(target_z=0.0):
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    if body_mesh is None:
        return
    eval_obj = body_mesh.evaluated_get(deps)
    mesh = eval_obj.to_mesh()
    mat = eval_obj.matrix_world
    min_z = min((mat @ v.co).z for v in mesh.vertices)
    eval_obj.to_mesh_clear()
    arm.location.z += (target_z - min_z)
    bpy.context.view_layer.update()


def keyframe_all_constant(frame_num):
    """Enregistre la pose en interpolation CONSTANT (regle GEMINI.md)."""
    scene.frame_set(frame_num)
    for pb in arm.pose.bones:
        pb.keyframe_insert(data_path="rotation_euler", frame=frame_num)
        if pb.name == "J_Bip_C_Hips":
            pb.keyframe_insert(data_path="location", frame=frame_num)
    if arm.animation_data and arm.animation_data.action:
        action = arm.animation_data.action
        fcurves = getattr(action, "fcurves", None)
        if fcurves:
            for fc in fcurves:
                for kp in fc.keyframe_points:
                    kp.interpolation = "CONSTANT"


def apply_dancer_combat_pose(settle_phase=0.0):
    """
    Pose asymetrique de danseuse combattante (regle GEMINI.md) :
    - Ligne d'action en S sur la colonne (bassin penche + buste & epaules en opposition)
    - Visage 3/4 parfaitement degage, regard vif vers l'adversaire a droite
    - Bras gauche tendu en garde gracieuse vers l'avant-droite
    - Bras droit descendu et recule tenant la double-lame 1.50m en diagonale elegante derriere/a cote d'elle !
    - Appuis asymetriques ancres (jambe avant flechie, jambe arriere en fente souple)
    """
    arm.location = (0.0, 0.0, 0.0)
    arm.rotation_euler = (0.0, 0.0, math.radians(BASE_YAW_DEG))
    for pb in arm.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)

    make_hand_grips()

    # Contrapposto marque : hanches penchees/tournees vs buste & epaules en opposition
    set_hips(dz=-0.045, rx=2, ry=7, rz=-16)
    set_bone("J_Bip_C_Spine", rx=2, ry=-5, rz=6)
    set_bone("J_Bip_C_Chest", rx=1, ry=-7, rz=10)
    set_bone("J_Bip_C_UpperChest", rx=-2, ry=-4, rz=8)
    set_bone("J_Bip_C_Neck", rx=-2, ry=3, rz=5)
    set_bone("J_Bip_C_Head", rx=-3, ry=6, rz=10)

    # Bras gauche (garde avant gracieuse, coude souple, main ouverte vers la droite)
    set_bone("J_Bip_L_Shoulder", rz=-10)
    set_bone("J_Bip_L_UpperArm", rx=10, ry=-24, rz=-52)
    set_bone("J_Bip_L_LowerArm", rx=-6, ry=-46, rz=22)
    set_bone("J_Bip_L_Hand", rx=8, ry=-10, rz=18)

    # Bras droit (degage vers l'exterieur/arriere pour tenir la double-lame 1.50m sans aucun clipping jupe/visage !)
    set_bone("J_Bip_R_Shoulder", rz=10)
    set_bone("J_Bip_R_UpperArm", rx=-16, ry=-26, rz=42)
    set_bone("J_Bip_R_LowerArm", rx=-4, ry=22, rz=-12)
    set_bone("J_Bip_R_Hand", rx=-10, ry=10, rz=-4)

    # Jambes asymetriques bien ancrees au sol (stance agile de danseuse)
    set_bone("J_Bip_L_UpperLeg", rx=-18, ry=8, rz=7)
    set_bone("J_Bip_L_LowerLeg", rx=26, ry=0, rz=0)
    set_bone("J_Bip_L_Foot", rx=-8, ry=-3, rz=0)

    set_bone("J_Bip_R_UpperLeg", rx=12, ry=-6, rz=-8)
    set_bone("J_Bip_R_LowerLeg", rx=14, ry=0, rz=0)
    set_bone("J_Bip_R_Foot", rx=-22, ry=3, rz=0)

    # Mouvement naturel des cheveux longs (SpringBones / J_Sec_Hair)
    for pb in arm.pose.bones:
        if "Hair" in pb.name:
            pb.rotation_euler = Euler((math.radians(5 + settle_phase * 2), math.radians(-3), math.radians(4)), "XYZ")

    ground_character(0.0)


# Simuler plusieurs frames via scene.frame_set() avec keyframes CONSTANT (regle GEMINI.md)
scene.frame_start = 1
scene.frame_end = 12
apply_dancer_combat_pose(settle_phase=0.0)
keyframe_all_constant(1)
apply_dancer_combat_pose(settle_phase=1.0)
keyframe_all_constant(6)

for f in range(1, 13):
    scene.frame_set(f)
    bpy.context.view_layer.update()

ground_character(0.0)

# Aligner la double-lame exactement au centre de la paume droite en coordonnees monde :
# Rx=90 redresse l'axe -Y/+Y du manche en vertical (+Z/-Z), Ry=+22 incline en diagonale parallele au corps -> ZERO clipping !
if blade is not None and "J_Bip_R_Hand" in arm.pose.bones:
    bpy.context.view_layer.update()
    pb_hand = arm.pose.bones["J_Bip_R_Hand"]
    palm_world = arm.matrix_world @ ((pb_hand.head + pb_hand.tail) * 0.5)
    blade.location = (palm_world.x - 0.02, palm_world.y - 0.02, palm_world.z)
    blade.rotation_euler = (math.radians(92), math.radians(24), math.radians(-10))
    bpy.context.view_layer.update()

os.makedirs(os.path.dirname(PORTRAIT_PNG), exist_ok=True)
scene.render.filepath = PORTRAIT_PNG
bpy.ops.render.render(write_still=True)
print(f"CHARLOTTE_PORTRAIT_RENDERED: {PORTRAIT_PNG}")
