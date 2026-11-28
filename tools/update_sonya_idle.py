import math
import os
import tempfile
import bpy
from mathutils import Euler

VRM_PATH = os.path.abspath("street-fighter-2d/assets/models/SonyaV2.vrm")
SHEET_PNG = os.path.abspath("street-fighter-2d/assets/sprites/sonya_sheet.png")
PORTRAIT_PNG = os.path.abspath("street-fighter-2d/assets/sprites/sonya_idle.png")
PREVIEW_STRIP = os.path.abspath("street-fighter-2d/tools/idle_preview.png")

FRAME_SIZE = 288
COLS = 10
IDLE_COUNT = 10

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=VRM_PATH)

arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body_mesh = next((o for o in bpy.data.objects if o.type == "MESH" and "Body" in o.name), None)
arm.rotation_mode = "XYZ"
arm.rotation_euler = (0.0, 0.0, math.radians(66))
for pb in arm.pose.bones:
    pb.rotation_mode = "XYZ"

# Mic prop on right hand
bpy.ops.mesh.primitive_cylinder_add(radius=0.02, depth=0.16, location=(0, 0, 0))
handle = bpy.context.active_object
m1 = bpy.data.materials.new("MicBlue")
m1.diffuse_color = (0.35, 0.72, 1.0, 1.0)
handle.data.materials.append(m1)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.036, location=(0, 0, 0.10))
head = bpy.context.active_object
m2 = bpy.data.materials.new("MicSilver")
m2.diffuse_color = (0.92, 0.94, 0.98, 1.0)
head.data.materials.append(m2)
bpy.ops.object.select_all(action="DESELECT")
handle.select_set(True)
head.select_set(True)
bpy.context.view_layer.objects.active = handle
bpy.ops.object.join()
mic = bpy.context.active_object
if "J_Bip_R_Hand" in arm.pose.bones:
    mic.parent = arm
    mic.parent_type = "BONE"
    mic.parent_bone = "J_Bip_R_Hand"
    mic.location = (0.0, 0.02, 0.02)
    mic.rotation_euler = (math.radians(90), 0.0, 0.0)

cam_data = bpy.data.cameras.new("Cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 2.08
cam_obj = bpy.data.objects.new("Cam", cam_data)
bpy.context.scene.collection.objects.link(cam_obj)
cam_obj.location = (0.0, -4.0, 0.92)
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

add_light("Key", (2.0, -3.2, 2.4), (62, 0, 30), 430, (1.0, 0.98, 0.96), 3.2)
add_light("Fill", (-2.2, -2.8, 1.5), (78, 0, -35), 220, (0.95, 0.92, 1.0), 3.8)
add_light("Rim", (-1.4, 2.6, 2.1), (120, 0, -145), 270, (1.0, 0.52, 0.85), 2.8)

world = bpy.data.worlds.new("World")
bpy.context.scene.world = world
if world.node_tree:
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.7, 0.65, 0.78, 1.0)
        bg.inputs[1].default_value = 0.85

scene = bpy.context.scene
engines = [e.identifier for e in scene.render.bl_rna.properties["engine"].enum_items]
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
if hasattr(scene.eevee, "taa_render_samples"):
    scene.eevee.taa_render_samples = 6
scene.view_settings.view_transform = "Standard"
scene.view_settings.exposure = 0.15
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

def reset_pose():
    arm.location = (0.0, 0.0, 0.0)
    arm.rotation_euler = (0.0, 0.0, math.radians(66))
    for pb in arm.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)

def make_fists():
    for side in ("L", "R"):
        s = -1.0 if side == "L" else 1.0
        for finger in ("Index", "Middle", "Ring", "Little"):
            for seg in ("1", "2", "3"):
                set_bone(f"J_Bip_{side}_{finger}{seg}", rz=s * 70)
        set_bone(f"J_Bip_{side}_Thumb1", ry=s * 35, rz=s * 25)
        set_bone(f"J_Bip_{side}_Thumb2", rz=s * 45)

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

def pose_idle(t):
    b = 0.5 - 0.5 * math.cos(t * math.pi * 2.0)
    sway = math.sin(t * math.pi * 2.0)
    reset_pose()
    make_fists()
    set_hips(dz=-0.03 - b * 0.04, rx=1, ry=sway * 2.5, rz=-18 + sway * 3)
    set_bone("J_Bip_C_Spine", rx=2 + b * 1.5, rz=4)
    set_bone("J_Bip_C_Chest", rx=1, rz=8 - sway * 2)
    set_bone("J_Bip_C_Head", rx=-2 - b * 2, ry=-sway * 2, rz=14)

    set_bone("J_Bip_L_UpperArm", rx=4, ry=-6 + sway * 3, rz=-70 + b * 4)
    set_bone("J_Bip_L_LowerArm", rx=0, ry=-52, rz=22)

    set_bone("J_Bip_R_UpperArm", rx=6, ry=16 - sway * 3, rz=64 - b * 5)
    set_bone("J_Bip_R_LowerArm", rx=0, ry=98, rz=-58 - b * 4)

    set_bone("J_Bip_L_UpperLeg", rx=-14 - b * 6, ry=5)
    set_bone("J_Bip_L_LowerLeg", rx=22 + b * 10)
    set_bone("J_Bip_L_Foot", rx=-8 - b * 4)
    set_bone("J_Bip_R_UpperLeg", rx=4 + b * 3, ry=-5)
    set_bone("J_Bip_R_LowerLeg", rx=12 + b * 6)
    set_bone("J_Bip_R_Foot", rx=-14 - b * 4)
    ground_character(0.0)

tmp_dir = tempfile.mkdtemp(prefix="sonya_idle_patch_")
sheet = bpy.data.images.load(SHEET_PNG)
sheet_w, sheet_h = sheet.size
rows = sheet_h // FRAME_SIZE
sheet_px = list(sheet.pixels)

strip = bpy.data.images.new("IdlePreview", width=IDLE_COUNT * FRAME_SIZE, height=FRAME_SIZE, alpha=True)
strip_px = [0.0] * (IDLE_COUNT * FRAME_SIZE * FRAME_SIZE * 4)

for i in range(IDLE_COUNT):
    pose_idle(i / IDLE_COUNT)
    fp = os.path.join(tmp_dir, f"idle_{i:02d}.png")
    scene.render.filepath = fp
    bpy.ops.render.render(write_still=True)

    img = bpy.data.images.load(fp)
    px = list(img.pixels)
    dst_y0 = (rows - 1) * FRAME_SIZE  # Row 0 (top of sprite sheet)
    dst_x0 = i * FRAME_SIZE
    for y in range(FRAME_SIZE):
        src_start = y * FRAME_SIZE * 4
        dst_start = ((dst_y0 + y) * sheet_w + dst_x0) * 4
        sheet_px[dst_start : dst_start + FRAME_SIZE * 4] = px[src_start : src_start + FRAME_SIZE * 4]
        strip_start = (y * IDLE_COUNT * FRAME_SIZE + dst_x0) * 4
        strip_px[strip_start : strip_start + FRAME_SIZE * 4] = px[src_start : src_start + FRAME_SIZE * 4]
    if i == 0:
        img.filepath_raw = PORTRAIT_PNG
        img.file_format = "PNG"
        img.save()
    bpy.data.images.remove(img)

sheet.pixels = sheet_px
sheet.filepath_raw = SHEET_PNG
sheet.file_format = "PNG"
sheet.save()

strip.pixels = strip_px
strip.filepath_raw = PREVIEW_STRIP
strip.file_format = "PNG"
strip.save()

print("IDLE_PATCH_DONE")
