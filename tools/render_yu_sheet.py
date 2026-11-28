import math, os, bpy, json, sys
from mathutils import Euler, Vector

# Ajouter le user site-packages pour PIL
for p in os.path.expanduser("~/AppData/Roaming/Python/Python313/site-packages").split(";"):
    if p not in sys.path:
        sys.path.insert(0, p)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
SPRITES = os.path.join(PROJECT_DIR, "assets", "sprites")
MODELS = os.path.join(PROJECT_DIR, "assets", "models")
VRM = os.path.join(MODELS, "YUV1.vrm")
SHEET_PNG = os.path.join(SPRITES, "yu_sheet.png")
SHEET_JS = os.path.join(SPRITES, "yu_sheet.js")
IDLE_PNG = os.path.join(SPRITES, "yu_idle.png")

FRAME = 288
COLS = 10

def R(d): return math.radians(d)

ANIMS = {
    "idle": [
        {"rightArm": (0, 0, 0), "rightForearm": (0, 0, 0)},
        {"rightArm": (R(-2), 0, R(-3)), "rightForearm": (R(-1), 0, 0)},
        {"rightArm": (0, 0, 0), "rightForearm": (0, 0, 0)},
        {"rightArm": (R(-1), 0, R(-2)), "rightForearm": (R(-2), 0, 0)},
    ],
    "shoot_light": [
        {"rightArm": (R(-5), 0, R(-15)), "rightForearm": (R(-10), 0, 0)},
        {"rightArm": (R(-10), 0, R(-50)), "rightForearm": (R(-30), 0, 0)},
        {"rightArm": (R(-12), 0, R(-70)), "rightForearm": (R(-60), 0, 0)},
        {"rightArm": (R(-8), 0, R(-65)), "rightForearm": (R(-10), 0, 0)},
        {"rightArm": (R(-5), 0, R(-40)), "rightForearm": (R(-5), 0, 0)},
        {"rightArm": (R(-2), 0, R(-15)), "rightForearm": (0, 0, 0)},
    ],
    "shoot_heavy": [
        {"rightArm": (R(-8), 0, R(-25)), "rightForearm": (R(-20), 0, 0)},
        {"rightArm": (R(-15), 0, R(-60)), "rightForearm": (R(-50), 0, 0)},
        {"rightArm": (R(-18), 0, R(-80)), "rightForearm": (R(-80), 0, 0)},
        {"rightArm": (R(-10), 0, R(-70)), "rightForearm": (R(-15), 0, 0)},
        {"rightArm": (R(-6), 0, R(-45)), "rightForearm": (R(-5), 0, 0)},
        {"rightArm": (0, 0, R(-10)), "rightForearm": (0, 0, 0)},
    ],
    "shoot_up": [
        {"rightArm": (R(-30), 0, R(-40)), "rightForearm": (R(-20), 0, 0)},
        {"rightArm": (R(-70), 0, R(-50)), "rightForearm": (R(-40), 0, 0)},
        {"rightArm": (R(-110), 0, R(-40)), "rightForearm": (R(-70), 0, 0)},
        {"rightArm": (R(-100), 0, R(-30)), "rightForearm": (R(-20), 0, 0)},
        {"rightArm": (R(-60), 0, R(-20)), "rightForearm": (R(-5), 0, 0)},
        {"rightArm": (R(-20), 0, R(-10)), "rightForearm": (0, 0, 0)},
    ],
    "shoot_down": [
        {"rightArm": (R(5), 0, R(-20)), "rightForearm": (R(-30), 0, 0)},
        {"rightArm": (R(10), 0, R(-50)), "rightForearm": (R(-60), 0, 0)},
        {"rightArm": (R(12), 0, R(-70)), "rightForearm": (R(-90), 0, 0)},
        {"rightArm": (R(8), 0, R(-60)), "rightForearm": (R(-20), 0, 0)},
        {"rightArm": (R(4), 0, R(-30)), "rightForearm": (R(-5), 0, 0)},
    ],
    "mask_switch": [
        {"rightArm": (R(-30), 0, R(-20)), "rightForearm": (R(-30), 0, 0)},
        {"rightArm": (R(-70), 0, R(-30)), "rightForearm": (R(-60), 0, 0)},
        {"rightArm": (R(-100), 0, R(-10)), "rightForearm": (R(-90), 0, 0)},
        {"rightArm": (R(-100), 0, R(-10)), "rightForearm": (R(-90), 0, 0)},
        {"rightArm": (R(-60), 0, R(-20)), "rightForearm": (R(-40), 0, 0)},
        {"rightArm": (R(-20), 0, R(-10)), "rightForearm": (R(-10), 0, 0)},
    ],
    "trap": [
        {"rightArm": (R(10), 0, R(-30)), "rightForearm": (R(-40), 0, 0)},
        {"rightArm": (R(15), 0, R(-50)), "rightForearm": (R(-70), 0, 0)},
        {"rightArm": (R(15), 0, R(-50)), "rightForearm": (R(-70), 0, 0)},
        {"rightArm": (R(10), 0, R(-30)), "rightForearm": (R(-20), 0, 0)},
    ],
    "walk": [
        {"rightArm": (R(-5), 0, R(-10)), "rightForearm": (0, 0, 0)},
        {"rightArm": (R(5), 0, R(10)), "rightForearm": (R(-5), 0, 0)},
        {"rightArm": (R(-5), 0, R(-10)), "rightForearm": (0, 0, 0)},
        {"rightArm": (R(5), 0, R(10)), "rightForearm": (R(-5), 0, 0)},
    ],
    "hit": [
        {"rightArm": (R(10), 0, R(30)), "rightForearm": (R(-20), 0, 0)},
    ],
    "jump": [
        {"rightArm": (R(-20), 0, R(-40)), "rightForearm": (R(-30), 0, 0)},
    ],
}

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

def build():
    if not os.path.exists(VRM):
        print("[Yu] VRM non trouve: " + VRM)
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
        pb.rotation_euler = (0, 0, 0)

    # Arc 3D attache a la main gauche
    wood = mat_em("BowWood", (0.23, 0.14, 0.07, 1.0), 0.6)
    acc = mat_em("BowAcc", (0.83, 0.635, 0.30, 1.0), 0.9)
    string_m = mat_em("BowStr", (0.9, 0.92, 0.95, 1.0), 0.4)
    metal = mat_em("BowMetal", (0.7, 0.72, 0.75, 1.0), 1.0)

    bow_objs = []
    BH = 1.3; CV = 0.10
    for i in range(10):
        t0 = i/10; t1 = (i+1)/10
        y0 = -BH/2 + BH*t0; y1 = -BH/2 + BH*t1
        x0 = CV*math.sin(t0*math.pi); x1 = CV*math.sin(t1*math.pi)
        r = 0.014 if (t0 < 0.15 or t0 > 0.85) else 0.018
        bow_objs.append(cyl("YB%d" % i, (x0,y0,0), (x1,y1,0), r, wood))
    bow_objs.append(cyl("YBgrip", (CV,-0.05,0), (CV,0.05,0), 0.024, wood))
    bow_objs.append(cyl("YBrib", (CV+0.008,-0.03,0), (CV+0.008,0.03,0), 0.026, acc))
    bow_objs.append(cyl("YBstr", (0,BH/2,-0.004), (0,-BH/2,-0.004), 0.003, string_m))
    bow_objs.append(sphere("YBnt", (0,BH/2+0.008,0), 0.012, metal))
    bow_objs.append(sphere("YBnb", (0,-BH/2-0.008,0), 0.012, metal))
    bow_objs.append(sphere("YBcharm", (CV+0.015,0.10,0), 0.022, acc, (1,0.6,1)))

    lh = None
    bone_names = [pb.name for pb in arm.pose.bones]
    for n in ["leftHand", "LeftHand", "left_hand", "J_Bip_L_Hand", "hand_L"]:
        if n in bone_names:
            lh = arm.pose.bones[n]; break
    if not lh:
        for pb in arm.pose.bones:
            ln = pb.name.lower()
            if "hand" in ln and ("left" in ln or ln.startswith("l") or "_l_" in ln):
                lh = pb; break
    if not lh:
        hands = [pb for pb in arm.pose.bones if "hand" in pb.name.lower()]
        if hands:
            lh = hands[0]
            print("[Yu] Hand trouve: " + lh.name)

    parent = bpy.data.objects.new("BowParent", None)
    bpy.context.scene.collection.objects.link(parent)
    for o in bow_objs:
        o.parent = parent
    if lh:
        parent.parent = arm
        parent.parent_type = "BONE"
        parent.parent_bone = lh.name
        parent.location = (0.06, 0.02, 0)
        parent.rotation_euler = (0, math.radians(90), math.radians(10))
        print("[Yu] Arc attache a: " + lh.name)
    else:
        parent.location = (0.3, 0.9, 0)
        print("[Yu] Main non trouvee, arc fixe")

    # Camera
    cd = bpy.data.cameras.new("Cam"); cd.type = "ORTHO"; cd.ortho_scale = 2.2
    cam = bpy.data.objects.new("Cam", cd)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = (4, -0.3, 0.95)
    cam.rotation_euler = (math.radians(90), 0, math.radians(90))
    bpy.context.scene.camera = cam

    # Lumieres
    bpy.ops.object.light_add(type="SUN", location=(2,-3,4))
    sun = bpy.context.active_object; sun.data.energy = 2.5
    sun.rotation_euler = (math.radians(35), math.radians(20), 0)
    bpy.ops.object.light_add(type="AREA", location=(1.5,-2,3))
    key = bpy.context.active_object; key.data.energy = 1000; key.data.size = 3
    bpy.ops.object.light_add(type="AREA", location=(-1.5,-1,2))
    fill = bpy.context.active_object; fill.data.energy = 400; fill.data.size = 2

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = FRAME
    scene.render.resolution_y = FRAME
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"

    from PIL import Image
    all_frames = []
    meta = {}

    for anim_name, poses in ANIMS.items():
        meta[anim_name] = [len(all_frames), len(poses)]
        for fi, pose in enumerate(poses):
            for bn, rot in pose.items():
                pb = None
                for n in [bn, bn.capitalize(), bn.replace("right", "Right")]:
                    if n in bone_names:
                        pb = arm.pose.bones[n]; break
                if pb:
                    pb.rotation_euler = Euler(rot, "XYZ")
            for f in range(1, 6):
                scene.frame_set(f)
            tmp = os.path.join(SPRITES, "_yu_%s_%d.png" % (anim_name, fi))
            scene.render.filepath = tmp
            bpy.ops.render.render(write_still=True)
            all_frames.append((anim_name, fi, tmp))
            print("[Yu] %s frame %d/%d" % (anim_name, fi+1, len(poses)))

    total = len(all_frames)
    rows = math.ceil(total / COLS)
    sheet = Image.new("RGBA", (FRAME * COLS, FRAME * rows), (0, 0, 0, 0))
    for i, (anim, fi, tmp) in enumerate(all_frames):
        img = Image.open(tmp).convert("RGBA")
        col = i % COLS; row = i // COLS
        sheet.paste(img, (col * FRAME, row * FRAME))
        os.remove(tmp)
    sheet.save(SHEET_PNG)
    print("[Yu] Sheet: %s (%d frames)" % (SHEET_PNG, total))

    scene.render.filepath = IDLE_PNG
    bpy.ops.render.render(write_still=True)
    print("[Yu] Idle: " + IDLE_PNG)

    js_meta = {"frameSize": FRAME, "cols": COLS, "rows": rows, "totalFrames": total, "animations": meta}
    with open(SHEET_JS, "w", encoding="utf-8") as f:
        f.write("window.SF = window.SF || {};\nwindow.SF.YU_SHEET = ")
        f.write(json.dumps(js_meta, indent=2))
        f.write(";\n")
    print("[Yu] Meta: " + SHEET_JS)

if __name__ == "__main__":
    print("[Yu] === Sprite Sheet complet avec arc 3D ===")
    build()
    print("[Yu] === Termine ===")
