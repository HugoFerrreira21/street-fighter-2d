
import math, os, bpy
from mathutils import Euler, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
SPRITES = os.path.join(PROJECT_DIR, "assets", "sprites")
VRM = os.path.join(PROJECT_DIR, "assets", "models", "YUV1.vrm")
IDLE_PNG = os.path.join(SPRITES, "yu_idle.png")
SHEET_PNG = os.path.join(SPRITES, "yu_sheet.png")

FRAME = 288
POSES = ["idle", "aim", "draw", "release", "follow", "switch", "trap", "up"]

def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def mat_em(name, color, s=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = color
    em.inputs["Strength"].default_value = s
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return m

def cyl(name, p1, p2, r, mat):
    p1, p2 = Vector(p1), Vector(p2)
    d = p2 - p1
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=r, depth=d.length, location=(p1+p2)/2)
    o = bpy.context.active_object; o.name = name
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = d.to_track_quat("Z", "Y")
    if mat: o.data.materials.append(mat)
    return o

def sphere(name, loc, r, mat, scale=(1,1,1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=10, ring_count=5)
    o = bpy.context.active_object; o.name = name
    o.scale = scale; bpy.ops.object.transform_apply(scale=True)
    if mat: o.data.materials.append(mat)
    return o

def build():
    if not os.path.exists(VRM):
        print(f"[Yu] VRM non trouve: {VRM}")
        return
    clean()
    bpy.ops.import_scene.gltf(filepath=VRM)
    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if not arm:
        print("[Yu] Pas d'armature")
        return
    arm.rotation_mode = "XYZ"
    arm.rotation_euler = (0, 0, math.radians(66))
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"

    # Arc prop attache a la main gauche
    bow_mat = mat_em("BowProp", (0.23, 0.14, 0.07, 1.0), 0.5)
    acc_mat = mat_em("BowAcc", (0.83, 0.635, 0.30, 1.0), 0.8)
    bow_objs = []
    BH = 1.2
    for i in range(8):
        t0 = i/8; t1 = (i+1)/8
        y0 = -BH/2 + BH*t0; y1 = -BH/2 + BH*t1
        x0 = 0.08*math.sin(t0*math.pi); x1 = 0.08*math.sin(t1*math.pi)
        bow_objs.append(cyl(f"YB{i}", (x0,y0,0), (x1,y1,0), 0.015, bow_mat))
    bow_objs.append(cyl("YBS", (0,BH/2,-0.003), (0,-BH/2,-0.003), 0.003, acc_mat))
    bow_objs.append(sphere("YBC", (0.08,0.1,0), 0.03, acc_mat))

    lh = None
    for n in ["leftHand", "LeftHand", "left_hand", "J_Bip_L_Hand", "hand_L"]:
        if arm.pose.bones.get(n):
            lh = arm.pose.bones[n]; break
    parent = bpy.data.objects.new("BowParent", None)
    bpy.context.scene.collection.objects.link(parent)
    for o in bow_objs:
        o.parent = parent
    if lh:
        parent.parent = arm
        parent.parent_type = "BONE"
        parent.parent_bone = lh.name
        parent.location = (0.05, 0, 0)
        parent.rotation_euler = (0, math.radians(90), 0)

    # Camera ortho
    cd = bpy.data.cameras.new("Cam"); cd.type = "ORTHO"; cd.ortho_scale = 2.0
    cam = bpy.data.objects.new("Cam", cd)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = (3.5, -0.5, 0.9)
    cam.rotation_euler = (math.radians(90), 0, math.radians(90))
    bpy.context.scene.camera = cam

    # Lumières
    bpy.ops.object.light_add(type="SUN", location=(2,-3,4))
    sun = bpy.context.active_object; sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(30), math.radians(15), 0)
    bpy.ops.object.light_add(type="AREA", location=(1,-2,3))
    key = bpy.context.active_object; key.data.energy = 800; key.data.size = 3

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = FRAME
    scene.render.resolution_y = FRAME
    scene.render.film_transparent = True

    overrides = {
        "idle": {"rightArm": (0,0,0)},
        "aim": {"rightArm": (math.radians(-10),0,math.radians(-70))},
        "draw": {"rightArm": (math.radians(-15),0,math.radians(-80)), "rightForearm": (math.radians(-40),0,0)},
        "release": {"rightArm": (math.radians(-5),0,math.radians(-60))},
        "follow": {"rightArm": (0,0,math.radians(-30))},
        "switch": {"rightArm": (math.radians(-90),0,0)},
        "trap": {"rightForearm": (math.radians(-60),0,0)},
        "up": {"rightArm": (math.radians(-120),0,math.radians(-30))},
    }

    frames = []
    for pose in POSES:
        ov = overrides.get(pose, {})
        for bn, rot in ov.items():
            pb = None
            for n in [bn, bn.capitalize(), bn.replace("right","Right")]:
                if arm.pose.bones.get(n):
                    pb = arm.pose.bones[n]; break
            if pb:
                pb.rotation_euler = Euler(rot, "XYZ")
        for f in range(1, 8):
            scene.frame_set(f)
        tmp = os.path.join(SPRITES, f"_yu_{pose}.png")
        scene.render.filepath = tmp
        bpy.ops.render.render(write_still=True)
        frames.append((pose, tmp))
        print(f"[Yu] Pose: {pose}")

    try:
        from PIL import Image
        sheet = Image.new("RGBA", (FRAME*len(POSES), FRAME), (0,0,0,0))
        for i, (pose, tmp) in enumerate(frames):
            img = Image.open(tmp).convert("RGBA")
            sheet.paste(img, (i*FRAME, 0))
            if i == 0:
                img.save(IDLE_PNG)
            os.remove(tmp)
        sheet.save(SHEET_PNG)
        print(f"[Yu] Sheet: {SHEET_PNG}")
        print(f"[Yu] Idle: {IDLE_PNG}")
    except ImportError:
        import shutil
        if frames and os.path.exists(frames[0][1]):
            shutil.copy(frames[0][1], IDLE_PNG)
            for _, p in frames:
                if os.path.exists(p): os.remove(p)
        print("[Yu] PIL non dispo, idle copie depuis frame 0")

if __name__ == "__main__":
    print("[Yu] === Rendu 2D depuis VRM ===")
    build()
    print("[Yu] === Termine ===")
