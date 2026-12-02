"""
Rendu du portrait officiel d'Aaren & Bimi (Koglog) dans Blender 5.3 :
  assets/sprites/aaren_idle.png (288x288 RGBA transparent)

Respecte strictement GEMINI.md :
- Pose asymetrique de combattant (ligne d'action courbe, epaules et hanches en opposition)
- Interpolation des keyframes en CONSTANT
- Simulation sur plusieurs frames via scene.frame_set() pour stabiliser les Spring Bones VRM
- Attache du compagnon Bimi (FX_BimiCompanion depuis assets/models/aaren_fx.glb) pres de l'epaule
- Eclairage 3 points calibre avec rim violet Bimi (#a855f7)
"""

import math
import os
import bpy
from mathutils import Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
VRM_PATH = os.path.join(PROJECT_DIR, "assets", "models", "Aaren.vrm")
FX_GLB_PATH = os.path.join(PROJECT_DIR, "assets", "models", "aaren_fx.glb")
PORTRAIT_PNG = os.path.join(PROJECT_DIR, "assets", "sprites", "aaren_idle.png")

FRAME_SIZE = 288

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=VRM_PATH)

for obj in list(bpy.data.objects):
    if obj.type == "MESH" and obj.name.lower().startswith("icosphere"):
        bpy.data.objects.remove(obj, do_unlink=True)

arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body_mesh = next((o for o in bpy.data.objects if o.type == "MESH" and "Body" in o.name), None)
all_char_meshes = [o for o in bpy.data.objects if o.type == "MESH"]

face_mesh = next((o for o in all_char_meshes if "Face" in o.name), None)
face_center_y = 0.0
if face_mesh:
    bpy.context.view_layer.update()
    ys = [(face_mesh.matrix_world @ v.co).y for v in face_mesh.data.vertices]
    face_center_y = sum(ys) / max(1, len(ys))
BASE_YAW_DEG = -138.0 if face_center_y > 0.0 else 42.0
print(f"AAREN_FACE_Y={face_center_y:.4f} -> BASE_YAW_DEG={BASE_YAW_DEG}")

arm.rotation_mode = "XYZ"
arm.rotation_euler = (0.0, 0.0, math.radians(BASE_YAW_DEG))
for pb in arm.pose.bones:
    pb.rotation_mode = "XYZ"

# Importer FX_BimiCompanion depuis aaren_fx.glb si disponible
bimi = None
if os.path.exists(FX_GLB_PATH):
    before_objs = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=FX_GLB_PATH)
    for o in bpy.data.objects:
        if o not in before_objs:
            if o.name == "FX_BimiCompanion":
                bimi = o
            else:
                bpy.data.objects.remove(o, do_unlink=True)

if bimi is not None:
    bimi.rotation_mode = "XYZ"
    bimi.scale = (0.85, 0.85, 0.85)

for obj in all_char_meshes:
    for slot in obj.material_slots:
        mat = slot.material
        if not mat or not mat.node_tree:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf and "Emission Strength" in bsdf.inputs:
            if bsdf.inputs["Emission Strength"].default_value > 0.35:
                bsdf.inputs["Emission Strength"].default_value = 0.25

cam_data = bpy.data.cameras.new("Cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 1.95
cam_obj = bpy.data.objects.new("Cam", cam_data)
bpy.context.scene.collection.objects.link(cam_obj)
cam_obj.location = (-0.06, -4.0, 0.78)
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


add_light("Key", (2.4, -3.2, 2.5), (58, 0, 36), 195, (1.0, 0.96, 0.94), 2.8)
add_light("Fill", (-2.4, -2.6, 1.4), (76, 0, -40), 80, (0.88, 0.90, 1.0), 3.6)
add_light("Rim", (-1.6, 2.5, 2.1), (118, 0, -142), 205, (0.66, 0.34, 1.0), 2.4)

world = bpy.data.worlds.new("World")
bpy.context.scene.world = world
if world.node_tree:
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.36, 0.32, 0.50, 1.0)
        bg.inputs[1].default_value = 0.42

scene = bpy.context.scene
engines = [e.identifier for e in scene.render.bl_rna.properties["engine"].enum_items]
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
if hasattr(scene.eevee, "taa_render_samples"):
    scene.eevee.taa_render_samples = 16
scene.view_settings.view_transform = "Standard"
scene.view_settings.exposure = -0.30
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


def make_hand_poses():
    # Main gauche (avant) griffes ouvertes legerement flechies
    for idx, finger in enumerate(("Index", "Middle", "Ring", "Little")):
        curl = 24 + idx * 7
        set_bone(f"J_Bip_L_{finger}1", rz=-curl)
        set_bone(f"J_Bip_L_{finger}2", rz=-curl * 1.15)
        set_bone(f"J_Bip_L_{finger}3", rz=-curl * 0.9)
    set_bone("J_Bip_L_Thumb1", ry=-20, rz=-12)

    # Main droite fermee / tendue pres du buste
    for finger in ("Index", "Middle", "Ring", "Little"):
        for seg in ("1", "2", "3"):
            set_bone(f"J_Bip_R_{finger}{seg}", rz=56)
    set_bone("J_Bip_R_Thumb1", ry=32, rz=18)


def ground_character(target_z=0.0):
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    if body_mesh is None:
        return (0.0, 1.4)
    eval_obj = body_mesh.evaluated_get(deps)
    mesh = eval_obj.to_mesh()
    mat = eval_obj.matrix_world
    zs = [(mat @ v.co).z for v in mesh.vertices]
    min_z = min(zs)
    max_z = max(zs)
    eval_obj.to_mesh_clear()
    arm.location.z += (target_z - min_z)
    bpy.context.view_layer.update()
    return (target_z, target_z + (max_z - min_z))


def keyframe_all_constant(frame_num):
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


def apply_aaren_combat_pose(settle_phase=0.0):
    arm.location = (0.0, 0.0, 0.0)
    arm.rotation_euler = (0.0, 0.0, math.radians(BASE_YAW_DEG))
    for pb in arm.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)

    make_hand_poses()

    # Contrapposto marque : hanches penchees, buste en opposition, deux pieds ancres
    set_hips(dz=-0.04, rx=2, ry=8, rz=-8)
    set_bone("J_Bip_C_Spine", rx=4, ry=-6, rz=5)
    set_bone("J_Bip_C_Chest", rx=3, ry=-8, rz=7)
    set_bone("J_Bip_C_UpperChest", rx=-2, ry=-4, rz=5)
    set_bone("J_Bip_C_Neck", rx=-3, ry=4, rz=4)
    set_bone("J_Bip_C_Head", rx=-4, ry=10, rz=10)

    # Bras gauche en garde avant (invitant Bimi a frapper)
    set_bone("J_Bip_L_Shoulder", rz=-8)
    set_bone("J_Bip_L_UpperArm", rx=14, ry=-26, rz=-48)
    set_bone("J_Bip_L_LowerArm", rx=-10, ry=-48, rz=24)
    set_bone("J_Bip_L_Hand", rx=8, ry=-12, rz=14)

    # Bras droit en retrait avec epaule abaissee
    set_bone("J_Bip_R_Shoulder", rz=10)
    set_bone("J_Bip_R_UpperArm", rx=-12, ry=-20, rz=44)
    set_bone("J_Bip_R_LowerArm", rx=-14, ry=28, rz=-18)
    set_bone("J_Bip_R_Hand", rx=-8, ry=8, rz=-6)

    # Jambes asymetriques bien ancrees au sol
    set_bone("J_Bip_L_UpperLeg", rx=-18, ry=8, rz=7)
    set_bone("J_Bip_L_LowerLeg", rx=28, ry=0, rz=0)
    set_bone("J_Bip_L_Foot", rx=-10, ry=-3, rz=0)

    set_bone("J_Bip_R_UpperLeg", rx=16, ry=-6, rz=-7)
    set_bone("J_Bip_R_LowerLeg", rx=14, ry=0, rz=0)
    set_bone("J_Bip_R_Foot", rx=-30, ry=3, rz=0)

    for pb in arm.pose.bones:
        if "Hair" in pb.name or "Hat" in pb.name or "Tie" in pb.name:
            pb.rotation_euler = Euler((math.radians(4 + settle_phase * 2), math.radians(-2), math.radians(3)), "XYZ")

    ground_character(0.0)


scene.frame_start = 1
scene.frame_end = 12
apply_aaren_combat_pose(settle_phase=0.0)
keyframe_all_constant(1)
apply_aaren_combat_pose(settle_phase=1.0)
keyframe_all_constant(6)

for f in range(1, 13):
    scene.frame_set(f)
    bpy.context.view_layer.update()

min_z, max_z = ground_character(0.0)
height_m = max(1.1, max_z - min_z)
cam_obj.location = (-0.06, -4.0, height_m * 0.54)
cam_data.ortho_scale = height_m * 1.30

# Placer Bimi juste derriere/au-dessus de l'epaule droite d'Aaren
if bimi is not None:
    bpy.context.view_layer.update()
    ref_bone = arm.pose.bones.get("J_Bip_C_UpperChest") or arm.pose.bones.get("J_Bip_C_Chest")
    if ref_bone is not None:
        anchor = arm.matrix_world @ ref_bone.tail
        bimi.location = (anchor.x - 0.25, anchor.y + 0.14, anchor.z + 0.12)
        bimi.rotation_euler = (0.0, math.radians(-5), math.radians(24))
    bpy.context.view_layer.update()

os.makedirs(os.path.dirname(PORTRAIT_PNG), exist_ok=True)
scene.render.filepath = PORTRAIT_PNG
bpy.ops.render.render(write_still=True)
print(f"AAREN_PORTRAIT_RENDERED: {PORTRAIT_PNG}")
