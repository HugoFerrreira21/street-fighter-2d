
import math, os, bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
MODELS = os.path.join(PROJECT_DIR, "assets", "models")
BOW_GLB = os.path.join(MODELS, "yu_bow.glb")
ARROW_GLB = os.path.join(MODELS, "yu_arrow.glb")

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

if __name__ == "__main__":
    print("[Yu] === Assets 3D ===")
    build_bow()
    build_arrow()
    print("[Yu] === Termine ===")
