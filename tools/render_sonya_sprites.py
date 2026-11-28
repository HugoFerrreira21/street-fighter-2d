"""
Pipeline Blender -> Spritesheet 2D pour Sonya (Love Song).

Regles d'animation Combat 2D & Blender appliquees :
1. Poses cles fortes et asymetriques (ligne d'action courbe sur la colonne,
   epaules et hanches inclinees en opposition, silhouettes lisibles en 2D).
2. Keyframes Blender explicites avec interpolation F-Curves forcee sur CONSTANT
   (rendu stepped net facon Guilty Gear / DBFZ, sans effet "marionnette").
3. Regle des "3 temps" sur chaque attaque :
   - Frames 0-1 (Anticipation) : corps comprime, bras/micro recule a l'oppose.
   - Frame 2 (Impact / Smear)  : extension maximale en 1 frame + etirement du
     bras/micro et du mesh de cable/smear.
   - Frames 3-5 (Recovery)     : follow-through, leger rebond (overshoot),
     puis retour en garde.
4. Physique secondaire VRM Spring Bones (cheveux, manches, jupe, buste) lue
   depuis sonya.vrm et simulee via scene.frame_set() avec pre-roll et inertie
   reelle sur plusieurs frames avant chaque rendu.
"""

import json
import math
import os
import struct
import tempfile
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))

VRM_PATH = os.path.join(PROJECT_DIR, "assets", "models", "SonyaV2.vrm")
SHEET_PNG = os.path.join(PROJECT_DIR, "assets", "sprites", "sonya_sheet.png")
SHEET_JS = os.path.join(PROJECT_DIR, "assets", "sprites", "sonya_sheet.js")
PORTRAIT_PNG = os.path.join(PROJECT_DIR, "assets", "sprites", "sonya_idle.png")
ATTACK_STRIP_PNG = os.path.join(SCRIPT_DIR, "sonya_attacks_preview.png")

FRAME_SIZE = 288
COLS = 10
BASE_FACING_Z = 66.0  # Orientation 3/4 profil droite face camera ortho

# =========================================================
# 1. INITIALISATION SCENE BLENDER & IMPORT VRM
# =========================================================
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=VRM_PATH)

arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body_mesh = next((o for o in bpy.data.objects if o.type == "MESH" and "Body" in o.name), None)

arm.rotation_mode = "XYZ"
arm.rotation_euler = (0.0, 0.0, math.radians(BASE_FACING_Z))

for pb in arm.pose.bones:
    pb.rotation_mode = "XYZ"


# =========================================================
# 2. MATERIAUX CEL/ANIME & PROP MICRO + SMEAR D'IMPACT
# =========================================================
def make_cel_material(name, color_rgba, emission_strength=0.95):
    """
    Materiau Emission pur (identique aux shaders MToon de sonya.vrm) :
    rendu cel-shaded net 2D garanti sans bruit ni fireflies EEVEE Next.
    """
    mat = bpy.data.materials.new(name)
    if not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = color_rgba
    em.inputs["Strength"].default_value = emission_strength
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def create_mic_and_smear_props():
    """
    Cree le micro signature de Sonya (manche bleu ciel, bague etoile doree,
    tete argentee) fermement tenu dans sa paume droite + un mesh smear/cable
    rose/noir propre qui s'etire uniquement sur la frame d'impact.
    """
    mat_handle = make_cel_material("MicBlue", (0.24, 0.62, 1.0, 1.0), 0.92)
    mat_gold = make_cel_material("MicGold", (1.0, 0.80, 0.16, 1.0), 0.96)
    mat_head = make_cel_material("MicSilver", (0.86, 0.90, 0.98, 1.0), 0.92)
    mat_ink = make_cel_material("MicCableInk", (0.06, 0.03, 0.12, 1.0), 0.85)
    mat_smear = make_cel_material("MicSmearPink", (0.96, 0.34, 0.68, 1.0), 1.0)

    # Manche bleu (centre dans la paume, depasse legerement vers le bas)
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.022, depth=0.16, location=(0.0, 0.0, 0.0))
    handle = bpy.context.active_object
    handle.data.materials.append(mat_handle)

    # Bague etoile doree en haut du manche
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.034, depth=0.026, location=(0.0, 0.0, 0.075))
    collar = bpy.context.active_object
    collar.data.materials.append(mat_gold)

    # Grille micro argentee (en haut du poing)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.042, location=(0.0, 0.0, 0.125))
    head = bpy.context.active_object
    head.data.materials.append(mat_head)

    # Anneau de base du cable noir
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.012, depth=0.045, location=(0.0, 0.0, -0.09))
    cord_stub = bpy.context.active_object
    cord_stub.data.materials.append(mat_ink)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in (handle, collar, head, cord_stub):
        obj.select_set(True)
    bpy.context.view_layer.objects.active = handle
    bpy.ops.object.join()
    mic = bpy.context.active_object
    mic.name = "SonyaMicProp"

    if "J_Bip_R_Hand" in arm.pose.bones:
        mic.parent = arm
        mic.parent_type = "BONE"
        mic.parent_bone = "J_Bip_R_Hand"
        mic.matrix_parent_inverse = Matrix.Identity(4)
        # Dans l'espace local de J_Bip_R_Hand, la paume est a (-0.045, 0.0, 0.01)
        # et +Y pointe vers le haut du poing : rotX = -90 deg aligne +Z du micro sur +Y !
        mic.location = (-0.045, 0.005, 0.008)
        mic.rotation_mode = "XYZ"
        mic.rotation_euler = (math.radians(-84), math.radians(-14), 0.0)

    # Mesh Smear / Fouet de cable rose & noir (etire en 1 frame a l'impact, masque sinon)
    bpy.ops.mesh.primitive_cone_add(
        vertices=14,
        radius1=0.050,
        radius2=0.010,
        depth=0.48,
        location=(0.0, 0.0, 0.28),
    )
    smear_core = bpy.context.active_object
    smear_core.data.materials.append(mat_smear)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=12,
        radius=0.015,
        depth=0.52,
        location=(0.0, 0.0, 0.29),
    )
    smear_cord = bpy.context.active_object
    smear_cord.data.materials.append(mat_ink)

    bpy.ops.object.select_all(action="DESELECT")
    smear_core.select_set(True)
    smear_cord.select_set(True)
    bpy.context.view_layer.objects.active = smear_core
    bpy.ops.object.join()
    mic_smear = bpy.context.active_object
    mic_smear.name = "SonyaMicSmear"
    mic_smear.parent = mic
    mic_smear.matrix_parent_inverse = Matrix.Identity(4)
    mic_smear.location = (0.0, 0.0, 0.12)
    mic_smear.rotation_mode = "XYZ"
    mic_smear.rotation_euler = (0.0, 0.0, 0.0)
    mic_smear.scale = (0.0, 0.0, 0.0)

    return mic, mic_smear


mic_obj, mic_smear_obj = create_mic_and_smear_props()


# =========================================================
# 3. CAMERA ORTHO, LUMIERES & PARAMETRES DE RENDU
# =========================================================
cam_data = bpy.data.cameras.new("Cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 2.24
cam_obj = bpy.data.objects.new("Cam", cam_data)
bpy.context.scene.collection.objects.link(cam_obj)
cam_obj.location = (0.0, -4.0, 0.98)
cam_obj.rotation_euler = (math.radians(90), 0.0, 0.0)
bpy.context.scene.camera = cam_obj


def add_light(name, kind, loc, rot, energy, color=(1, 1, 1), size=2.5):
    ld = bpy.data.lights.new(name, type=kind)
    ld.energy = energy
    ld.color = color
    if kind == "AREA":
        ld.size = size
    lo = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(lo)
    lo.location = loc
    lo.rotation_euler = tuple(math.radians(a) for a in rot)


add_light("Key", "AREA", (2.0, -3.2, 2.4), (62, 0, 30), 440, (1.0, 0.98, 0.96), 3.2)
add_light("Fill", "AREA", (-2.2, -2.8, 1.5), (78, 0, -35), 230, (0.95, 0.92, 1.0), 3.8)
add_light("Rim", "AREA", (-1.4, 2.6, 2.1), (120, 0, -145), 290, (1.0, 0.50, 0.85), 2.8)

world = bpy.data.worlds.new("World")
bpy.context.scene.world = world
if world.node_tree:
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.72, 0.66, 0.80, 1.0)
        bg.inputs[1].default_value = 0.85

scene = bpy.context.scene
scene.render.fps = 60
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


# =========================================================
# 4. PHYSIQUE SECONDAIRE VRM SPRING BONES (VERLET SOLVER)
# =========================================================
def read_vrm_spring_params(vrm_path):
    """Lit les parametres VRMC_springBone directement depuis le GLB/VRM."""
    defaults = {
        "Hair": {"stiffness": 0.42, "drag": 0.28, "gravity": 0.55, "max_deg": 56.0},
        "Sleeve": {"stiffness": 0.72, "drag": 0.35, "gravity": 0.25, "max_deg": 32.0},
        "Skirt": {"stiffness": 0.68, "drag": 0.32, "gravity": 0.30, "max_deg": 34.0},
        "Bust": {"stiffness": 0.90, "drag": 0.45, "gravity": 0.10, "max_deg": 14.0},
    }
    try:
        with open(vrm_path, "rb") as f:
            header = f.read(20)
            json_len = struct.unpack("<I", header[12:16])[0]
            gltf = json.loads(f.read(json_len).decode("utf-8"))
        sb = gltf.get("extensions", {}).get("VRMC_springBone", {})
        by_kind = {}
        for sp in sb.get("springs", []):
            kind = sp.get("name", "Hair")
            joints = [j for j in sp.get("joints", []) if "stiffness" in j]
            if not joints:
                continue
            avg_stiff = sum(j.get("stiffness", 0.5) for j in joints) / len(joints)
            avg_drag = sum(j.get("dragForce", 0.3) for j in joints) / len(joints)
            avg_grav = sum(j.get("gravityPower", 0.3) for j in joints) / len(joints)
            base = defaults.get(kind, defaults["Hair"]).copy()
            # Amplifier legerement la souplesse cheveux pour un rendu anime 2D expressif
            if kind == "Hair":
                base["stiffness"] = max(0.28, min(0.55, avg_stiff * 0.65))
                base["drag"] = max(0.22, min(0.42, avg_drag * 0.85))
                base["gravity"] = max(0.40, avg_grav + 0.32)
            else:
                base["stiffness"] = max(0.55, min(0.95, avg_stiff))
                base["drag"] = max(0.25, min(0.55, avg_drag + 0.15))
                base["gravity"] = max(0.15, avg_grav)
            by_kind[kind] = base
        for k, v in defaults.items():
            by_kind.setdefault(k, v)
        return by_kind
    except Exception:
        return defaults


class VRMSpringBoneSimulator:
    """
    Simulateur physique Verlet monde-espace pour les Spring Bones VRoid/VRM
    (cheveux, manches, jupe, buste).
    Reagit a l'inertie des poses cles STEPPED lors des appels scene.frame_set().
    """

    def __init__(self, armature, vrm_path):
        self.arm = armature
        self.params_by_kind = read_vrm_spring_params(vrm_path)
        self.chains = []
        self.spring_bone_names = set()
        self.state = {}  # bone_name -> {"prev": Vector, "curr": Vector}
        self._discover_chains()

    def _classify_bone(self, name):
        if "Hair" in name:
            return "Hair"
        if "Sleeve" in name:
            return "Sleeve"
        if "Skirt" in name:
            return "Skirt"
        if "Bust" in name:
            return "Bust"
        return None

    def _discover_chains(self):
        arm = self.arm
        for pb in arm.pose.bones:
            kind = self._classify_bone(pb.name)
            if not kind:
                continue
            parent_kind = self._classify_bone(pb.parent.name) if pb.parent else None
            if parent_kind is not None:
                continue  # Pas une racine de chaine

            # Construire toute la chaine descendante
            chain = []
            cur = pb
            while cur is not None:
                c_kind = self._classify_bone(cur.name)
                if not c_kind:
                    break
                cur.rotation_mode = "QUATERNION"
                self.spring_bone_names.add(cur.name)
                kids = [c for c in cur.children if self._classify_bone(c.name)]
                child_pb = kids[0] if kids else None

                bone = cur.bone
                if child_pb is not None:
                    local_vec = bone.matrix_local.inverted() @ child_pb.bone.head_local
                    bone_len = max(0.015, (child_pb.bone.head_local - bone.head_local).length)
                    local_dir = local_vec.normalized() if local_vec.length > 1e-5 else Vector((0, 1, 0))
                else:
                    bone_len = max(0.02, bone.length)
                    local_dir = Vector((0, 1, 0))

                if cur.parent:
                    rel_rest = cur.parent.bone.matrix_local.inverted() @ bone.matrix_local
                else:
                    rel_rest = bone.matrix_local.copy()

                chain.append(
                    {
                        "name": cur.name,
                        "kind": kind,
                        "parent_name": cur.parent.name if cur.parent else None,
                        "rel_rest": rel_rest,
                        "local_dir": local_dir,
                        "length": bone_len,
                        "params": self.params_by_kind[kind],
                    }
                )
                cur = child_pb

            if chain:
                self.chains.append(chain)

    def _compute_base_world(self, joint):
        pb = self.arm.pose.bones[joint["name"]]
        if joint["parent_name"]:
            par = self.arm.pose.bones[joint["parent_name"]]
            base_arm = par.matrix @ joint["rel_rest"]
        else:
            base_arm = joint["rel_rest"]
        return pb, self.arm.matrix_world @ base_arm

    def reset_to_current_pose(self):
        """Reinitialise les Spring Bones en position d'equilibre sur la pose courante."""
        for name in self.spring_bone_names:
            pb = self.arm.pose.bones[name]
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        bpy.context.view_layer.update()

        self.state.clear()
        max_depth = max((len(c) for c in self.chains), default=0)
        for depth in range(max_depth):
            for chain in self.chains:
                if depth >= len(chain):
                    continue
                j = chain[depth]
                _, base_w = self._compute_base_world(j)
                head_w = base_w.translation.copy()
                rest_dir_w = (base_w.to_3x3() @ j["local_dir"]).normalized()
                tail_w = head_w + rest_dir_w * j["length"]
                self.state[j["name"]] = {"prev": tail_w.copy(), "curr": tail_w.copy()}

    def step(self, dt=1.0 / 60.0, wind=Vector((0.0, 0.0, 0.0))):
        """Avance la simulation Verlet d'une frame en reagissant aux mouvements du corps."""
        max_depth = max((len(c) for c in self.chains), default=0)
        for depth in range(max_depth):
            for chain in self.chains:
                if depth >= len(chain):
                    continue
                j = chain[depth]
                pb, base_w = self._compute_base_world(j)
                head_w = base_w.translation
                rot_base = base_w.to_3x3().normalized()
                rest_dir_w = (rot_base @ j["local_dir"]).normalized()
                bone_len = j["length"]
                rest_tail_w = head_w + rest_dir_w * bone_len

                st = self.state.get(j["name"])
                if st is None:
                    st = {"prev": rest_tail_w.copy(), "curr": rest_tail_w.copy()}
                    self.state[j["name"]] = st

                p = j["params"]
                # Plus on descend dans la meche, plus le mouvement est souple et ample
                depth_boost = 1.0 + depth * 0.14
                stiffness = p["stiffness"] / (1.0 + depth * 0.08)
                drag = p["drag"]
                gravity = Vector((0.0, 0.0, -1.0)) * (p["gravity"] * 0.018 * depth_boost)
                ext_wind = wind * (0.016 * depth_boost) if j["kind"] == "Hair" else wind * 0.006

                vel = (st["curr"] - st["prev"]) * (1.0 - drag)
                # Limiter les pics extremes sur les teleports de roulade
                if vel.length > bone_len * 0.95:
                    vel = vel.normalized() * (bone_len * 0.95)

                stiff_pull = (rest_tail_w - st["curr"]) * min(0.85, stiffness * 0.42)
                next_tail = st["curr"] + vel + stiff_pull + gravity + ext_wind

                delta = next_tail - head_w
                if delta.length < 1e-6:
                    new_dir_w = rest_dir_w.copy()
                else:
                    new_dir_w = delta.normalized()

                # Clamp angulaire pour eviter les inversions ou clipping facial
                max_rad = math.radians(p["max_deg"])
                angle = rest_dir_w.angle(new_dir_w, 0.0)
                if angle > max_rad:
                    axis = rest_dir_w.cross(new_dir_w)
                    if axis.length > 1e-6:
                        new_dir_w = (Quaternion(axis.normalized(), max_rad) @ rest_dir_w).normalized()

                constrained_tail = head_w + new_dir_w * bone_len
                st["prev"] = st["curr"].copy()
                st["curr"] = constrained_tail

                # Conversion quaternion monde -> local os
                q_world = rest_dir_w.rotation_difference(new_dir_w)
                q_local = (rot_base.inverted() @ q_world.to_matrix() @ rot_base).to_quaternion()
                pb.rotation_mode = "QUATERNION"
                pb.rotation_quaternion = q_local

            # Mettre a jour la hierarchie apres chaque niveau de profondeur
            bpy.context.view_layer.update()


spring_sim = VRMSpringBoneSimulator(arm, VRM_PATH)
BODY_BONES = [pb.name for pb in arm.pose.bones if pb.name not in spring_sim.spring_bone_names]


# =========================================================
# 5. OUTILS DE POSE, SMEAR & KEYFRAMES CONSTANT (STEPPED)
# =========================================================
def reset_body_pose():
    arm.location = (0.0, 0.0, 0.0)
    arm.rotation_mode = "XYZ"
    arm.rotation_euler = (0.0, 0.0, math.radians(BASE_FACING_Z))
    for name in BODY_BONES:
        pb = arm.pose.bones[name]
        pb.rotation_mode = "XYZ"
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    set_mic_smear(False)


def set_bone(name, rx=0.0, ry=0.0, rz=0.0, scale=None):
    if name in arm.pose.bones:
        pb = arm.pose.bones[name]
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ")
        if scale is not None:
            pb.scale = scale


def set_hips(dx=0.0, dy=0.0, dz=0.0, rx=0.0, ry=0.0, rz=0.0):
    if "J_Bip_C_Hips" in arm.pose.bones:
        pb = arm.pose.bones["J_Bip_C_Hips"]
        pb.rotation_mode = "XYZ"
        pb.location = (dx, dy, dz)
        pb.rotation_euler = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ")


def set_mic_smear(active=False, stretch_z=1.0, width_xy=1.0, tilt=(0.0, 0.0, 0.0)):
    if active:
        mic_smear_obj.scale = (width_xy, width_xy, stretch_z)
        mic_smear_obj.rotation_euler = tuple(math.radians(a) for a in tilt)
    else:
        mic_smear_obj.scale = (0.0, 0.0, 0.0)
        mic_smear_obj.rotation_euler = (0.0, 0.0, 0.0)


def make_fists():
    for side in ("L", "R"):
        s = -1.0 if side == "L" else 1.0
        for finger in ("Index", "Middle", "Ring", "Little"):
            for seg in ("1", "2", "3"):
                set_bone(f"J_Bip_{side}_{finger}{seg}", rz=s * 72)
        set_bone(f"J_Bip_{side}_Thumb1", ry=s * 36, rz=s * 26)
        set_bone(f"J_Bip_{side}_Thumb2", rz=s * 48)


def ground_character(target_z=0.0, center_x=False, offset_x=0.0):
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    if body_mesh is None:
        return
    eval_obj = body_mesh.evaluated_get(deps)
    mesh = eval_obj.to_mesh()
    mat = eval_obj.matrix_world
    pts = [mat @ v.co for v in mesh.vertices]
    min_z = min(p.z for p in pts)
    arm.location.z += (target_z - min_z)
    if center_x:
        min_x = min(p.x for p in pts)
        max_x = max(p.x for p in pts)
        arm.location.x -= (min_x + max_x) * 0.5
    arm.location.x += offset_x
    eval_obj.to_mesh_clear()
    bpy.context.view_layer.update()


def set_all_fcurves_constant(obj):
    """Force toutes les F-Curves (API Blender 5.x Slotted Actions + fallback legacy) sur CONSTANT."""
    ad = obj.animation_data
    if not ad or not ad.action:
        return
    act = ad.action
    if hasattr(act, "layers") and len(act.layers) > 0:
        for layer in act.layers:
            for strip in layer.strips:
                if hasattr(strip, "channelbags"):
                    for cb in strip.channelbags:
                        for fc in cb.fcurves:
                            for kp in fc.keyframe_points:
                                kp.interpolation = "CONSTANT"
    elif hasattr(act, "fcurves"):
        for fc in act.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = "CONSTANT"


def insert_pose_keyframe(frame_num):
    """Insere des keyframes explicites sur l'armature, tous les os du corps et le smear micro."""
    arm.keyframe_insert(data_path="location", frame=frame_num)
    arm.keyframe_insert(data_path="rotation_euler", frame=frame_num)
    for name in BODY_BONES:
        pb = arm.pose.bones[name]
        pb.keyframe_insert(data_path="location", frame=frame_num)
        pb.keyframe_insert(data_path="rotation_euler", frame=frame_num)
        pb.keyframe_insert(data_path="scale", frame=frame_num)
    mic_smear_obj.keyframe_insert(data_path="scale", frame=frame_num)
    mic_smear_obj.keyframe_insert(data_path="rotation_euler", frame=frame_num)


def clear_actions():
    for obj in (arm, mic_smear_obj):
        if obj.animation_data:
            obj.animation_data_clear()
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)


# =========================================================
# 6. POSES CLES ASYMETRIQUES & REGLE DES 3 TEMPS (76 FRAMES)
# =========================================================
def base_combat_stance(bounce=0.0, twist=0.0):
    """
    Posture de garde pop-star asymetrique bien ancree au sol (contrapposto net :
    hanches tournees arriere, buste contre-incline, epaules en opposition,
    micro bien visible en main droite pres de l'epaule).
    """
    reset_body_pose()
    make_fists()
    # Hanches basses et tournees en opposition par rapport aux epaules
    set_hips(dz=-0.04 - bounce * 0.04, rx=1 + bounce * 1.5, ry=-3 + twist * 2, rz=-20 + twist * 3)
    # Ligne d'action courbe (S-curve sur Spine -> Chest -> UpperChest)
    set_bone("J_Bip_C_Spine", rx=2 + bounce * 1.5, ry=2, rz=6)
    set_bone("J_Bip_C_Chest", rx=-2, ry=3 - twist * 1.5, rz=10 - twist * 2)
    set_bone("J_Bip_C_UpperChest", rx=-2, ry=2, rz=6)
    set_bone("J_Bip_C_Head", rx=-3 - bounce * 2, ry=-4, rz=14)

    # Epaules en opposition (gauche haute/avant, droite basse/prete a frapper)
    set_bone("J_Bip_L_Shoulder", ry=6, rz=-8)
    set_bone("J_Bip_R_Shoulder", ry=-8, rz=10)

    # Bras gauche en garde avant asymetrique
    set_bone("J_Bip_L_UpperArm", rx=10, ry=-24 + twist * 5, rz=-56 + bounce * 5)
    set_bone("J_Bip_L_LowerArm", rx=0, ry=-74, rz=38)

    # Bras droit tenant le micro bien lisible a hauteur de poitrine/epaule
    set_bone("J_Bip_R_UpperArm", rx=-4, ry=26 - twist * 4, rz=50 - bounce * 5)
    set_bone("J_Bip_R_LowerArm", rx=0, ry=102, rz=-60 - bounce * 4)

    # Deux pieds bien poses A PLAT au sol, ecartement solide de combat
    set_bone("J_Bip_L_UpperLeg", rx=-18 - bounce * 6, ry=6, rz=3)
    set_bone("J_Bip_L_LowerLeg", rx=28 + bounce * 10)
    set_bone("J_Bip_L_Foot", rx=-10 - bounce * 4)

    set_bone("J_Bip_R_UpperLeg", rx=5 + bounce * 3, ry=-6, rz=-3)
    set_bone("J_Bip_R_LowerLeg", rx=14 + bounce * 6)
    set_bone("J_Bip_R_Foot", rx=-18 - bounce * 5)
    ground_character(0.0)


# --- IDLE (6 poses cles rythmees pop-star, boucle nette) ---
def make_idle_poses():
    specs = [
        (0.00, 0.0, Vector((-0.15, 0.0, 0.0))),
        (0.45, 0.7, Vector((-0.25, 0.0, 0.0))),
        (1.00, 1.0, Vector((-0.10, 0.0, 0.1))),
        (0.65, 0.2, Vector((0.10, 0.0, 0.0))),
        (0.15, -0.8, Vector((0.20, 0.0, 0.0))),
        (0.30, -0.4, Vector((0.0, 0.0, 0.0))),
    ]
    return [(lambda b=b, tw=tw: base_combat_stance(b, tw), w) for (b, tw, w) in specs]


# --- WALK / RUN (8 poses cles asymetriques dynamiques) ---
def pose_walk_key(step_idx):
    phase = (step_idx / 8.0) * math.pi * 2.0
    s = math.sin(phase)
    c = math.cos(phase)
    reset_body_pose()
    make_fists()

    # Corps penche vers l'avant (ligne d'action course), torsion hanches/epaules opposees
    set_hips(dz=-0.07 + abs(c) * 0.05, rx=10, ry=s * 5, rz=-14 + s * 14)
    set_bone("J_Bip_C_Spine", rx=8, ry=-s * 4, rz=-s * 10)
    set_bone("J_Bip_C_Chest", rx=4, rz=-s * 8)
    set_bone("J_Bip_C_Head", rx=-14, ry=2, rz=14)

    set_bone("J_Bip_L_Shoulder", rz=-6 - s * 8)
    set_bone("J_Bip_R_Shoulder", rz=6 + s * 8)

    l_hip = -16 - 38 * s
    r_hip = -16 + 38 * s
    l_knee = 22 + max(0.0, s) * 58 + max(0.0, -c) * 18
    r_knee = 22 + max(0.0, -s) * 58 + max(0.0, c) * 18
    set_bone("J_Bip_L_UpperLeg", rx=l_hip, ry=6)
    set_bone("J_Bip_L_LowerLeg", rx=l_knee)
    set_bone("J_Bip_L_Foot", rx=-l_knee * 0.35)
    set_bone("J_Bip_R_UpperLeg", rx=r_hip, ry=-6)
    set_bone("J_Bip_R_LowerLeg", rx=r_knee)
    set_bone("J_Bip_R_Foot", rx=-r_knee * 0.35)

    set_bone("J_Bip_L_UpperArm", rx=10, ry=-32 + 34 * s, rz=-58)
    set_bone("J_Bip_L_LowerArm", ry=-86, rz=48)
    set_bone("J_Bip_R_UpperArm", rx=4, ry=34 + 30 * s, rz=52)
    set_bone("J_Bip_R_LowerArm", ry=94, rz=-56)
    ground_character(0.0)


def make_walk_poses():
    return [(lambda i=i: pose_walk_key(i), Vector((-0.85, 0.0, 0.05))) for i in range(8)]


# --- CROUCH (4 poses cles asymetriques comprimees) ---
def pose_crouch_key(step_idx):
    b = [0.0, 0.65, 1.0, 0.4][step_idx]
    reset_body_pose()
    make_fists()
    set_hips(dz=-0.42 - b * 0.04, rx=16, ry=-5, rz=-22)
    set_bone("J_Bip_C_Spine", rx=12 + b * 2, ry=4, rz=8)
    set_bone("J_Bip_C_Chest", rx=6, rz=10)
    set_bone("J_Bip_C_Head", rx=-26, ry=-4, rz=18)
    set_bone("J_Bip_L_UpperLeg", rx=-82 - b * 4, ry=12)
    set_bone("J_Bip_L_LowerLeg", rx=110 + b * 6)
    set_bone("J_Bip_L_Foot", rx=-24)
    set_bone("J_Bip_R_UpperLeg", rx=-50 - b * 4, ry=-14)
    set_bone("J_Bip_R_LowerLeg", rx=92 + b * 6)
    set_bone("J_Bip_R_Foot", rx=-36)
    set_bone("J_Bip_L_UpperArm", ry=-38, rz=-54 + b * 4)
    set_bone("J_Bip_L_LowerArm", ry=-92, rz=54)
    set_bone("J_Bip_R_UpperArm", ry=44, rz=46 - b * 4)
    set_bone("J_Bip_R_LowerArm", ry=98, rz=-58)
    ground_character(0.0)


def make_crouch_poses():
    return [(lambda i=i: pose_crouch_key(i), Vector((-0.1, 0.0, 0.0))) for i in range(4)]


# --- JUMP (6 poses cles : impulsion -> montee -> apex -> redescente) ---
def pose_jump_key(step_idx):
    reset_body_pose()
    make_fists()
    if step_idx == 0:
        # Impulsion / Detente explosive
        set_hips(dz=0.18, rx=-14, ry=-6, rz=-16)
        set_bone("J_Bip_C_Spine", rx=-8, rz=8)
        set_bone("J_Bip_C_Head", rx=10, rz=12)
        set_bone("J_Bip_L_UpperLeg", rx=-52, ry=10)
        set_bone("J_Bip_L_LowerLeg", rx=98)
        set_bone("J_Bip_R_UpperLeg", rx=24, ry=-6)
        set_bone("J_Bip_R_LowerLeg", rx=18)
        set_bone("J_Bip_L_UpperArm", ry=-28, rz=-24)
        set_bone("J_Bip_L_LowerArm", ry=-65, rz=30)
        set_bone("J_Bip_R_UpperArm", ry=30, rz=20)
        set_bone("J_Bip_R_LowerArm", ry=78, rz=-42)
    elif step_idx == 1:
        # Montee dynamique groupee
        set_hips(dz=0.22, rx=-4, ry=-5, rz=-14)
        set_bone("J_Bip_C_Spine", rx=4, rz=8)
        set_bone("J_Bip_C_Head", rx=-4, rz=14)
        set_bone("J_Bip_L_UpperLeg", rx=-76, ry=12)
        set_bone("J_Bip_L_LowerLeg", rx=114)
        set_bone("J_Bip_R_UpperLeg", rx=-16, ry=-10)
        set_bone("J_Bip_R_LowerLeg", rx=68)
        set_bone("J_Bip_L_UpperArm", ry=-34, rz=-34)
        set_bone("J_Bip_L_LowerArm", ry=-80, rz=42)
        set_bone("J_Bip_R_UpperArm", ry=40, rz=32)
        set_bone("J_Bip_R_LowerArm", ry=88, rz=-48)
    elif step_idx == 2:
        # Apex style pop-star asymetrique
        set_hips(dz=0.20, rx=6, ry=6, rz=-8)
        set_bone("J_Bip_C_Spine", rx=8, rz=12)
        set_bone("J_Bip_C_Head", rx=-10, rz=10)
        set_bone("J_Bip_L_UpperLeg", rx=-64, ry=10)
        set_bone("J_Bip_L_LowerLeg", rx=88)
        set_bone("J_Bip_R_UpperLeg", rx=16, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=72)
        set_bone("J_Bip_L_UpperArm", ry=-24, rz=-22)
        set_bone("J_Bip_L_LowerArm", ry=-55, rz=24)
        set_bone("J_Bip_R_UpperArm", ry=52, rz=26)
        set_bone("J_Bip_R_LowerArm", ry=82, rz=-38)
    elif step_idx == 3:
        # Debut de redescente
        set_hips(dz=0.14, rx=12, ry=4, rz=-12)
        set_bone("J_Bip_C_Spine", rx=10, rz=6)
        set_bone("J_Bip_C_Head", rx=-14, rz=14)
        set_bone("J_Bip_L_UpperLeg", rx=-46, ry=8)
        set_bone("J_Bip_L_LowerLeg", rx=42)
        set_bone("J_Bip_R_UpperLeg", rx=20, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=68)
        set_bone("J_Bip_L_UpperArm", ry=-22, rz=-42)
        set_bone("J_Bip_L_LowerArm", ry=-72, rz=34)
        set_bone("J_Bip_R_UpperArm", ry=34, rz=42)
        set_bone("J_Bip_R_LowerArm", ry=88, rz=-46)
    elif step_idx == 4:
        # Chute rapide (cheveux souffles vers le haut !)
        set_hips(dz=0.06, rx=14, ry=-4, rz=-16)
        set_bone("J_Bip_C_Spine", rx=12, rz=8)
        set_bone("J_Bip_C_Head", rx=-18, rz=16)
        set_bone("J_Bip_L_UpperLeg", rx=-30, ry=8)
        set_bone("J_Bip_L_LowerLeg", rx=26)
        set_bone("J_Bip_R_UpperLeg", rx=14, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=54)
        set_bone("J_Bip_L_UpperArm", ry=-18, rz=-28)
        set_bone("J_Bip_L_LowerArm", ry=-62, rz=28)
        set_bone("J_Bip_R_UpperArm", ry=24, rz=28)
        set_bone("J_Bip_R_LowerArm", ry=74, rz=-38)
    else:
        # Preparation reception
        set_hips(dz=-0.02, rx=16, ry=-4, rz=-18)
        set_bone("J_Bip_C_Spine", rx=10, rz=10)
        set_bone("J_Bip_C_Head", rx=-16, rz=16)
        set_bone("J_Bip_L_UpperLeg", rx=-38, ry=8)
        set_bone("J_Bip_L_LowerLeg", rx=56)
        set_bone("J_Bip_R_UpperLeg", rx=6, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=42)
        set_bone("J_Bip_L_UpperArm", ry=-26, rz=-48)
        set_bone("J_Bip_L_LowerArm", ry=-78, rz=40)
        set_bone("J_Bip_R_UpperArm", ry=32, rz=46)
        set_bone("J_Bip_R_LowerArm", ry=94, rz=-52)


def make_jump_poses():
    winds = [
        Vector((-0.3, 0.0, -0.9)),
        Vector((-0.4, 0.0, -0.7)),
        Vector((-0.2, 0.0, 0.1)),
        Vector((-0.2, 0.0, 0.7)),
        Vector((-0.3, 0.0, 1.3)),
        Vector((-0.2, 0.0, 1.1)),
    ]
    return [(lambda i=i: pose_jump_key(i), winds[i]) for i in range(6)]


# --- ATTACK LIGHT (5 poses cles - Mic Tap : 3 temps stricts) ---
def pose_attack_light_key(idx):
    base_combat_stance(0.2, 0.0)
    if idx == 0:
        # Temps 1a : Anticipation (recul rapide de l'epaule & micro)
        set_hips(dz=-0.09, rx=4, ry=-6, rz=-32)
        set_bone("J_Bip_C_Spine", rx=4, ry=-4, rz=-8)
        set_bone("J_Bip_C_Chest", rx=-2, rz=-10)
        set_bone("J_Bip_C_Head", rx=-4, rz=30)
        set_bone("J_Bip_R_Shoulder", ry=-18, rz=14)
        set_bone("J_Bip_R_UpperArm", rx=-10, ry=-12, rz=44)
        set_bone("J_Bip_R_LowerArm", ry=116, rz=-72)
        set_bone("J_Bip_L_UpperArm", ry=-12, rz=-50)
        set_bone("J_Bip_L_LowerArm", ry=-84, rz=48)
        ground_character(0.0, offset_x=-0.04)
    elif idx == 1:
        # Temps 1b : Armement max comprime (tenu pour lisibilite avant explosion)
        set_hips(dz=-0.13, rx=6, ry=-8, rz=-42)
        set_bone("J_Bip_C_Spine", rx=6, ry=-6, rz=-14)
        set_bone("J_Bip_C_Chest", rx=-4, rz=-14)
        set_bone("J_Bip_C_Head", rx=-6, rz=44)
        set_bone("J_Bip_R_Shoulder", ry=-24, rz=18)
        set_bone("J_Bip_R_UpperArm", rx=-14, ry=-32, rz=36)
        set_bone("J_Bip_R_LowerArm", ry=122, rz=-78)
        set_bone("J_Bip_L_UpperArm", ry=8, rz=-46)
        set_bone("J_Bip_L_LowerArm", ry=-92, rz=54)
        set_bone("J_Bip_L_UpperLeg", rx=-30, ry=8)
        set_bone("J_Bip_L_LowerLeg", rx=48)
        ground_character(0.0, offset_x=-0.07)
    elif idx == 2:
        # Temps 2 : IMPACT / SMEAR INSTANTANE (1 seule frame, extension maximale + smear micro)
        set_hips(dz=-0.10, rx=14, ry=8, rz=32)
        set_bone("J_Bip_C_Spine", rx=12, ry=8, rz=18)
        set_bone("J_Bip_C_Chest", rx=8, rz=16)
        set_bone("J_Bip_C_Head", rx=-14, ry=-6, rz=-34)
        set_bone("J_Bip_R_Shoulder", ry=26, rz=-12)
        set_bone("J_Bip_R_UpperArm", rx=4, ry=92, rz=-4, scale=(1.0, 1.08, 1.0))
        set_bone("J_Bip_R_LowerArm", rx=0, ry=4, rz=0, scale=(1.0, 1.14, 1.0))
        set_bone("J_Bip_L_Shoulder", ry=-20, rz=14)
        set_bone("J_Bip_L_UpperArm", ry=-54, rz=-62)
        set_bone("J_Bip_L_LowerArm", ry=-76, rz=38)
        set_bone("J_Bip_L_UpperLeg", rx=-38, ry=8)
        set_bone("J_Bip_L_LowerLeg", rx=46)
        set_bone("J_Bip_R_UpperLeg", rx=28, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=14)
        set_mic_smear(True, stretch_z=0.90, width_xy=0.85, tilt=(76.0, 0.0, 0.0))
        ground_character(0.0, offset_x=0.14)
    elif idx == 3:
        # Temps 3a : Follow-through / Overshoot (le buste suit l'elan, bras relache)
        set_hips(dz=-0.07, rx=10, ry=5, rz=18)
        set_bone("J_Bip_C_Spine", rx=8, rz=12)
        set_bone("J_Bip_C_Chest", rx=4, rz=8)
        set_bone("J_Bip_C_Head", rx=-10, rz=-16)
        set_bone("J_Bip_R_UpperArm", rx=12, ry=74, rz=18)
        set_bone("J_Bip_R_LowerArm", ry=38, rz=-22)
        set_bone("J_Bip_L_UpperArm", ry=-42, rz=-58)
        set_bone("J_Bip_L_LowerArm", ry=-82, rz=44)
        set_bone("J_Bip_L_UpperLeg", rx=-30, ry=8)
        set_bone("J_Bip_L_LowerLeg", rx=40)
        ground_character(0.0, offset_x=0.07)
    else:
        # Temps 3b : Retour en garde
        base_combat_stance(0.35, -0.3)
        ground_character(0.0, offset_x=0.02)


def make_attack_light_poses():
    winds = [
        Vector((0.45, 0.0, 0.0)),
        Vector((0.85, 0.0, 0.15)),
        Vector((-1.90, 0.0, 0.25)),  # Cheveux projetes en arriere sur l'impact !
        Vector((0.95, 0.0, 0.10)),   # Fouette vers l'avant sur l'overshoot !
        Vector((-0.25, 0.0, 0.0)),
    ]
    return [(lambda i=i: pose_attack_light_key(i), winds[i]) for i in range(5)]


# --- ATTACK HEAVY (6 poses cles - Mic Whip Lash / Lasso / Super : 3 temps lisibles & percutants) ---
def pose_attack_heavy_key(idx):
    base_combat_stance(0.2, 0.0)
    if idx == 0:
        # Temps 1a : Anticipation initiale (recul d'epaule & mise en tension)
        set_hips(dz=-0.08, rx=2, ry=-4, rz=-28)
        set_bone("J_Bip_C_Spine", rx=2, ry=-4, rz=-10)
        set_bone("J_Bip_C_Chest", rx=-4, rz=-10)
        set_bone("J_Bip_C_Head", rx=-2, rz=28)
        set_bone("J_Bip_R_Shoulder", ry=-18, rz=14)
        set_bone("J_Bip_R_UpperArm", rx=-14, ry=-28, rz=24)
        set_bone("J_Bip_R_LowerArm", ry=54, rz=-30)
        set_bone("J_Bip_L_UpperArm", ry=8, rz=-48)
        set_bone("J_Bip_L_LowerArm", ry=-86, rz=50)
        set_bone("J_Bip_L_UpperLeg", rx=-24, ry=8)
        set_bone("J_Bip_L_LowerLeg", rx=38)
        ground_character(0.0, offset_x=-0.06)
    elif idx == 1:
        # Temps 1b : ARMEMENT MAX EXAGERE (buste fier et comprime, bras+micro arme loin derriere l'epaule !)
        set_hips(dz=-0.13, rx=-2, ry=-6, rz=-38)
        set_bone("J_Bip_C_Spine", rx=-4, ry=-6, rz=-16)
        set_bone("J_Bip_C_Chest", rx=-6, rz=-12)
        set_bone("J_Bip_C_Head", rx=4, ry=4, rz=40)
        set_bone("J_Bip_R_Shoulder", ry=-24, rz=16)
        set_bone("J_Bip_R_UpperArm", rx=-26, ry=-62, rz=6)
        set_bone("J_Bip_R_LowerArm", ry=22, rz=-12)
        set_bone("J_Bip_L_Shoulder", ry=16, rz=-12)
        set_bone("J_Bip_L_UpperArm", rx=10, ry=18, rz=-44)
        set_bone("J_Bip_L_LowerArm", ry=-92, rz=54)
        set_bone("J_Bip_L_UpperLeg", rx=-32, ry=10)
        set_bone("J_Bip_L_LowerLeg", rx=50)
        set_bone("J_Bip_R_UpperLeg", rx=4, ry=-10)
        set_bone("J_Bip_R_LowerLeg", rx=26)
        ground_character(0.0, offset_x=-0.10)
    elif idx == 2:
        # Temps 2 : IMPACT / SMEAR EXPLOSIF EN 1 FRAME (fente agressive, buste fier, bras tendu + smear micro/cable !)
        set_hips(dz=-0.14, rx=10, ry=6, rz=30)
        set_bone("J_Bip_C_Spine", rx=8, ry=6, rz=18)
        set_bone("J_Bip_C_Chest", rx=4, rz=16)
        set_bone("J_Bip_C_UpperChest", rx=2, rz=10)
        set_bone("J_Bip_C_Head", rx=-12, ry=-4, rz=-38)
        set_bone("J_Bip_R_Shoulder", ry=26, rz=-10)
        set_bone("J_Bip_R_UpperArm", rx=2, ry=92, rz=-6, scale=(1.0, 1.10, 1.0))
        set_bone("J_Bip_R_LowerArm", rx=0, ry=4, rz=0, scale=(1.0, 1.15, 1.0))
        set_bone("J_Bip_L_Shoulder", ry=-22, rz=14)
        set_bone("J_Bip_L_UpperArm", rx=-8, ry=-62, rz=-56)
        set_bone("J_Bip_L_LowerArm", ry=-54, rz=26)
        set_bone("J_Bip_L_UpperLeg", rx=-46, ry=10)
        set_bone("J_Bip_L_LowerLeg", rx=56)
        set_bone("J_Bip_L_Foot", rx=-10)
        set_bone("J_Bip_R_UpperLeg", rx=32, ry=-10)
        set_bone("J_Bip_R_LowerLeg", rx=14)
        set_bone("J_Bip_R_Foot", rx=-34)
        set_mic_smear(True, stretch_z=1.35, width_xy=1.10, tilt=(76.0, 0.0, 0.0))
        ground_character(0.0, offset_x=0.12)
    elif idx == 3:
        # Temps 3a : Follow-through (fouet termine sa course, bras passe bas/avant, cheveux projetes)
        set_hips(dz=-0.12, rx=10, ry=6, rz=24)
        set_bone("J_Bip_C_Spine", rx=8, rz=14)
        set_bone("J_Bip_C_Chest", rx=4, rz=10)
        set_bone("J_Bip_C_Head", rx=-12, rz=-24)
        set_bone("J_Bip_R_Shoulder", ry=18, rz=8)
        set_bone("J_Bip_R_UpperArm", rx=22, ry=74, rz=24)
        set_bone("J_Bip_R_LowerArm", ry=26, rz=-16)
        set_bone("J_Bip_L_UpperArm", ry=-52, rz=-60)
        set_bone("J_Bip_L_LowerArm", ry=-66, rz=34)
        set_bone("J_Bip_L_UpperLeg", rx=-40, ry=10)
        set_bone("J_Bip_L_LowerLeg", rx=48)
        set_bone("J_Bip_R_UpperLeg", rx=26, ry=-10)
        set_bone("J_Bip_R_LowerLeg", rx=16)
        ground_character(0.0, offset_x=0.10)
    elif idx == 4:
        # Temps 3b : Overshoot / Rebond de stabilisation
        set_hips(dz=-0.04, rx=-2, ry=-4, rz=4)
        set_bone("J_Bip_C_Spine", rx=-2, rz=4)
        set_bone("J_Bip_C_Chest", rx=-4, rz=4)
        set_bone("J_Bip_C_Head", rx=2, rz=-4)
        set_bone("J_Bip_R_UpperArm", rx=6, ry=50, rz=40)
        set_bone("J_Bip_R_LowerArm", ry=80, rz=-48)
        set_bone("J_Bip_L_UpperArm", ry=-30, rz=-58)
        set_bone("J_Bip_L_LowerArm", ry=-80, rz=42)
        set_bone("J_Bip_L_UpperLeg", rx=-22, ry=8)
        set_bone("J_Bip_L_LowerLeg", rx=32)
        set_bone("J_Bip_R_UpperLeg", rx=12, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=16)
        ground_character(0.0, offset_x=0.04)
    else:
        # Temps 3c : Retour en garde
        base_combat_stance(0.25, -0.25)
        ground_character(0.0, offset_x=0.0)


def make_attack_heavy_poses():
    winds = [
        Vector((0.65, 0.0, 0.1)),
        Vector((1.35, 0.0, 0.25)),
        Vector((-2.60, 0.0, 0.35)),  # Impact explosif : cheveux fouettent en arriere !
        Vector((1.65, 0.0, 0.20)),   # Follow-through : cheveux passent vers l'avant !
        Vector((-0.75, 0.0, 0.15)),  # Rebond
        Vector((0.15, 0.0, 0.0)),
    ]
    return [(lambda i=i: pose_attack_heavy_key(i), winds[i]) for i in range(6)]


# --- ATTACK LOW (6 poses cles - Boot Kick / Cable Sweep : 3 temps rasant le sol) ---
def pose_attack_low_key(idx):
    pose_crouch_key(0)
    if idx == 0:
        # Temps 1a : Anticipation basse
        set_hips(dz=-0.46, rx=14, ry=-8, rz=-36)
        set_bone("J_Bip_C_Spine", rx=12, rz=-12)
        set_bone("J_Bip_C_Head", rx=-22, rz=36)
        set_bone("J_Bip_R_UpperArm", rx=-10, ry=-32, rz=36)
        set_bone("J_Bip_R_LowerArm", ry=60, rz=-34)
        ground_character(0.0, offset_x=-0.05)
    elif idx == 1:
        # Temps 1b : Ressort comprime au ras du sol
        set_hips(dz=-0.54, rx=18, ry=-12, rz=-48)
        set_bone("J_Bip_C_Spine", rx=14, rz=-18)
        set_bone("J_Bip_C_Head", rx=-26, rz=48)
        set_bone("J_Bip_R_UpperArm", rx=-18, ry=-56, rz=24)
        set_bone("J_Bip_R_LowerArm", ry=32, rz=-18)
        set_bone("J_Bip_L_UpperLeg", rx=-88, ry=14)
        set_bone("J_Bip_L_LowerLeg", rx=122)
        ground_character(0.0, offset_x=-0.10)
    elif idx == 2:
        # Temps 2 : IMPACT / SMEAR BALAYETTE + CABLE AU RAS DU SOL
        set_hips(dz=-0.62, rx=22, ry=14, rz=36)
        set_bone("J_Bip_C_Spine", rx=16, rz=20)
        set_bone("J_Bip_C_Chest", rx=10, rz=14)
        set_bone("J_Bip_C_Head", rx=-30, rz=-38)
        set_bone("J_Bip_L_UpperLeg", rx=-88, ry=10, scale=(1.0, 1.15, 1.0))
        set_bone("J_Bip_L_LowerLeg", rx=4, scale=(1.0, 1.15, 1.0))
        set_bone("J_Bip_L_Foot", rx=24)
        set_bone("J_Bip_R_UpperLeg", rx=-34, ry=-20)
        set_bone("J_Bip_R_LowerLeg", rx=126)
        set_bone("J_Bip_R_UpperArm", rx=32, ry=88, rz=18, scale=(1.0, 1.10, 1.0))
        set_bone("J_Bip_R_LowerArm", ry=6, rz=-4, scale=(1.0, 1.14, 1.0))
        set_bone("J_Bip_L_UpperArm", ry=-52, rz=-56)
        set_bone("J_Bip_L_LowerArm", ry=-44, rz=24)
        set_mic_smear(True, stretch_z=1.30, width_xy=1.05, tilt=(78.0, 0.0, 0.0))
        ground_character(0.0, offset_x=0.10)
    elif idx == 3:
        # Temps 3a : Follow-through balayette
        set_hips(dz=-0.56, rx=18, ry=8, rz=24)
        set_bone("J_Bip_C_Spine", rx=14, rz=14)
        set_bone("J_Bip_C_Head", rx=-26, rz=-22)
        set_bone("J_Bip_L_UpperLeg", rx=-82, ry=10)
        set_bone("J_Bip_L_LowerLeg", rx=24)
        set_bone("J_Bip_R_UpperArm", rx=26, ry=68, rz=30)
        set_bone("J_Bip_R_LowerArm", ry=38, rz=-24)
        ground_character(0.0, offset_x=0.06)
    elif idx == 4:
        # Temps 3b : Rebond bas
        set_hips(dz=-0.46, rx=12, ry=-4, rz=2)
        set_bone("J_Bip_C_Spine", rx=10, rz=4)
        set_bone("J_Bip_C_Head", rx=-20, rz=4)
        set_bone("J_Bip_L_UpperLeg", rx=-76, ry=10)
        set_bone("J_Bip_L_LowerLeg", rx=92)
        set_bone("J_Bip_R_UpperArm", ry=48, rz=42)
        set_bone("J_Bip_R_LowerArm", ry=82, rz=-48)
        ground_character(0.0, offset_x=0.02)
    else:
        # Temps 3c : Retour garde basse
        pose_crouch_key(0)


def make_attack_low_poses():
    winds = [
        Vector((0.5, 0.0, 0.0)),
        Vector((1.0, 0.0, 0.2)),
        Vector((-2.2, 0.0, 0.5)),
        Vector((1.2, 0.0, 0.2)),
        Vector((-0.4, 0.0, 0.1)),
        Vector((0.1, 0.0, 0.0)),
    ]
    return [(lambda i=i: pose_attack_low_key(i), winds[i]) for i in range(6)]


# --- ATTACK UP (6 poses cles - Star Whip anti-air : 3 temps verticaux explosifs !) ---
def pose_attack_up_key(idx):
    reset_body_pose()
    make_fists()
    if idx == 0:
        # Temps 1a : Accroupissement ressort
        set_hips(dz=-0.26, rx=16, ry=-8, rz=-34)
        set_bone("J_Bip_C_Spine", rx=14, rz=-14)
        set_bone("J_Bip_C_Head", rx=-20, rz=32)
        set_bone("J_Bip_R_UpperArm", rx=26, ry=-32, rz=52)
        set_bone("J_Bip_R_LowerArm", ry=68, rz=-40)
        set_bone("J_Bip_L_UpperArm", ry=-20, rz=-46)
        set_bone("J_Bip_L_LowerArm", ry=-84, rz=48)
        set_bone("J_Bip_L_UpperLeg", rx=-56, ry=10)
        set_bone("J_Bip_L_LowerLeg", rx=84)
        set_bone("J_Bip_R_UpperLeg", rx=-28, ry=-10)
        set_bone("J_Bip_R_LowerLeg", rx=68)
        ground_character(0.0, offset_x=-0.06)
    elif idx == 1:
        # Temps 1b : Compression maximale bras micro bas arriere
        set_hips(dz=-0.36, rx=20, ry=-10, rz=-46)
        set_bone("J_Bip_C_Spine", rx=18, rz=-20)
        set_bone("J_Bip_C_Head", rx=-24, rz=44)
        set_bone("J_Bip_R_UpperArm", rx=38, ry=-54, rz=46)
        set_bone("J_Bip_R_LowerArm", ry=40, rz=-22)
        set_bone("J_Bip_L_UpperArm", ry=12, rz=-40)
        set_bone("J_Bip_L_LowerArm", ry=-96, rz=56)
        set_bone("J_Bip_L_UpperLeg", rx=-72, ry=12)
        set_bone("J_Bip_L_LowerLeg", rx=104)
        set_bone("J_Bip_R_UpperLeg", rx=-44, ry=-12)
        set_bone("J_Bip_R_LowerLeg", rx=86)
        ground_character(0.0, offset_x=-0.08)
    elif idx == 2:
        # Temps 2 : IMPACT / SMEAR ANTI-AIR EXPLOSIF VERS LE CIEL (envolee Shoryuken / Star Whip !)
        set_hips(dz=0.12, rx=-6, ry=8, rz=22)
        set_bone("J_Bip_C_Spine", rx=-6, ry=6, rz=12)
        set_bone("J_Bip_C_Chest", rx=-4, rz=10)
        set_bone("J_Bip_C_Head", rx=-10, rz=-20)
        set_bone("J_Bip_R_Shoulder", ry=14, rz=-26)
        set_bone("J_Bip_R_UpperArm", rx=-44, ry=40, rz=-72, scale=(1.0, 1.12, 1.0))
        set_bone("J_Bip_R_LowerArm", rx=-4, ry=8, rz=0, scale=(1.0, 1.14, 1.0))
        set_bone("J_Bip_L_UpperArm", rx=14, ry=-44, rz=-46)
        set_bone("J_Bip_L_LowerArm", ry=-72, rz=38)
        set_bone("J_Bip_L_UpperLeg", rx=-72, ry=12)
        set_bone("J_Bip_L_LowerLeg", rx=110)
        set_bone("J_Bip_R_UpperLeg", rx=20, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=14)
        set_mic_smear(True, stretch_z=1.30, width_xy=1.05, tilt=(72.0, 0.0, 0.0))
    elif idx == 3:
        # Temps 3a : Apogee spirale anti-air (follow-through en hauteur)
        set_hips(dz=0.22, rx=-12, ry=8, rz=18)
        set_bone("J_Bip_C_Spine", rx=-8, rz=10)
        set_bone("J_Bip_C_Head", rx=-12, rz=-16)
        set_bone("J_Bip_R_UpperArm", rx=-38, ry=28, rz=-56)
        set_bone("J_Bip_R_LowerArm", ry=24, rz=-16)
        set_bone("J_Bip_L_UpperArm", ry=-40, rz=-52)
        set_bone("J_Bip_L_LowerArm", ry=-76, rz=42)
        set_bone("J_Bip_L_UpperLeg", rx=-56, ry=10)
        set_bone("J_Bip_L_LowerLeg", rx=92)
        set_bone("J_Bip_R_UpperLeg", rx=18, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=36)
    elif idx == 4:
        # Temps 3b : Redescente / Overshoot aerien
        set_hips(dz=0.10, rx=8, ry=-4, rz=-6)
        set_bone("J_Bip_C_Spine", rx=8, rz=4)
        set_bone("J_Bip_C_Head", rx=-12, rz=10)
        set_bone("J_Bip_R_UpperArm", rx=4, ry=46, rz=26)
        set_bone("J_Bip_R_LowerArm", ry=74, rz=-44)
        set_bone("J_Bip_L_UpperArm", ry=-28, rz=-48)
        set_bone("J_Bip_L_LowerArm", ry=-72, rz=38)
        set_bone("J_Bip_L_UpperLeg", rx=-36, ry=8)
        set_bone("J_Bip_L_LowerLeg", rx=48)
        set_bone("J_Bip_R_UpperLeg", rx=14, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=52)
    else:
        # Temps 3c : Reception retour garde
        base_combat_stance(0.55, 0.0)


def make_attack_up_poses():
    winds = [
        Vector((0.3, 0.0, 0.2)),
        Vector((0.5, 0.0, 0.4)),
        Vector((-1.2, 0.0, -2.4)),   # Montee fulgurante : cheveux plaques vers le bas !
        Vector((-0.5, 0.0, -0.8)),
        Vector((-0.3, 0.0, 1.4)),    # Redescente : cheveux souleves vers le haut !
        Vector((0.0, 0.0, 0.3)),
    ]
    return [(lambda i=i: pose_attack_up_key(i), winds[i]) for i in range(6)]


# --- ATTACK AIR (5 poses cles - Mic Strike / Aerial Whip : 3 temps en l'air) ---
def pose_attack_air_key(idx):
    reset_body_pose()
    make_fists()
    if idx == 0:
        # Temps 1a : Armement aerien arriere
        set_hips(dz=0.16, rx=-8, ry=-8, rz=-34)
        set_bone("J_Bip_C_Spine", rx=-6, rz=-14)
        set_bone("J_Bip_C_Head", rx=4, rz=34)
        set_bone("J_Bip_R_UpperArm", rx=-28, ry=-44, rz=-18)
        set_bone("J_Bip_R_LowerArm", ry=48, rz=-24)
        set_bone("J_Bip_L_UpperArm", ry=10, rz=-44)
        set_bone("J_Bip_L_LowerArm", ry=-80, rz=42)
        set_bone("J_Bip_L_UpperLeg", rx=-68, ry=10)
        set_bone("J_Bip_L_LowerLeg", rx=104)
        set_bone("J_Bip_R_UpperLeg", rx=-16, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=74)
    elif idx == 1:
        # Temps 1b : Armement max en arc arriere (pret a fouetter vers le bas-avant)
        set_hips(dz=0.18, rx=-14, ry=-10, rz=-48)
        set_bone("J_Bip_C_Spine", rx=-10, rz=-20)
        set_bone("J_Bip_C_Head", rx=8, rz=48)
        set_bone("J_Bip_R_UpperArm", rx=-44, ry=-62, rz=-34)
        set_bone("J_Bip_R_LowerArm", ry=24, rz=-14)
        set_bone("J_Bip_L_UpperArm", ry=20, rz=-36)
        set_bone("J_Bip_L_LowerArm", ry=-86, rz=48)
        set_bone("J_Bip_L_UpperLeg", rx=-78, ry=12)
        set_bone("J_Bip_L_LowerLeg", rx=116)
        set_bone("J_Bip_R_UpperLeg", rx=-26, ry=-10)
        set_bone("J_Bip_R_LowerLeg", rx=86)
    elif idx == 2:
        # Temps 2 : IMPACT / SMEAR DIAGONAL DESCENDANT (Aerial Whip)
        set_hips(dz=0.12, rx=20, ry=10, rz=38)
        set_bone("J_Bip_C_Spine", rx=18, rz=22)
        set_bone("J_Bip_C_Chest", rx=10, rz=16)
        set_bone("J_Bip_C_Head", rx=-20, rz=-40)
        set_bone("J_Bip_R_Shoulder", ry=28, rz=-8)
        set_bone("J_Bip_R_UpperArm", rx=26, ry=92, rz=16, scale=(1.0, 1.10, 1.0))
        set_bone("J_Bip_R_LowerArm", ry=4, rz=0, scale=(1.0, 1.14, 1.0))
        set_bone("J_Bip_L_UpperArm", ry=-58, rz=-48)
        set_bone("J_Bip_L_LowerArm", ry=-62, rz=30)
        set_bone("J_Bip_L_UpperLeg", rx=-62, ry=8)
        set_bone("J_Bip_L_LowerLeg", rx=20)
        set_bone("J_Bip_R_UpperLeg", rx=24, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=84)
        set_mic_smear(True, stretch_z=1.28, width_xy=1.05, tilt=(76.0, 0.0, 0.0))
    elif idx == 3:
        # Temps 3a : Follow-through aerien
        set_hips(dz=0.08, rx=14, ry=6, rz=20)
        set_bone("J_Bip_C_Spine", rx=12, rz=12)
        set_bone("J_Bip_C_Head", rx=-14, rz=-20)
        set_bone("J_Bip_R_UpperArm", rx=32, ry=64, rz=32)
        set_bone("J_Bip_R_LowerArm", ry=38, rz=-24)
        set_bone("J_Bip_L_UpperArm", ry=-40, rz=-50)
        set_bone("J_Bip_L_LowerArm", ry=-72, rz=36)
        set_bone("J_Bip_L_UpperLeg", rx=-48, ry=8)
        set_bone("J_Bip_L_LowerLeg", rx=56)
        set_bone("J_Bip_R_UpperLeg", rx=18, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=68)
    else:
        # Temps 3b : Regroupement reception
        pose_jump_key(4)


def make_attack_air_poses():
    winds = [
        Vector((0.6, 0.0, 0.6)),
        Vector((1.0, 0.0, 0.9)),
        Vector((-2.2, 0.0, 1.4)),
        Vector((1.1, 0.0, 1.1)),
        Vector((-0.3, 0.0, 1.0)),
    ]
    return [(lambda i=i: pose_attack_air_key(i), winds[i]) for i in range(5)]


# --- SING (6 poses cles - Love Song / Pink Mist : 3 temps glamour) ---
def pose_sing_key(idx):
    reset_body_pose()
    make_fists()
    if idx == 0:
        # Temps 1a : Inspiration arriere
        set_hips(dz=-0.04, rx=-4, ry=-6, rz=-26)
        set_bone("J_Bip_C_Spine", rx=-6, rz=-6)
        set_bone("J_Bip_C_Chest", rx=-6, rz=4)
        set_bone("J_Bip_C_Head", rx=-8, rz=24)
        set_bone("J_Bip_R_UpperArm", rx=4, ry=46, rz=44)
        set_bone("J_Bip_R_LowerArm", ry=112, rz=-70)
        set_bone("J_Bip_L_UpperArm", ry=-18, rz=-56)
        set_bone("J_Bip_L_LowerArm", ry=-86, rz=58)
        set_bone("J_Bip_L_UpperLeg", rx=-16, ry=6)
        set_bone("J_Bip_L_LowerLeg", rx=24)
        set_bone("J_Bip_R_UpperLeg", rx=8, ry=-6)
        set_bone("J_Bip_R_LowerLeg", rx=14)
        ground_character(0.0, offset_x=-0.03)
    elif idx == 1:
        # Temps 1b : Micro porte aux levres (armement vocal tenu)
        set_hips(dz=-0.07, rx=-8, ry=-10, rz=-30)
        set_bone("J_Bip_C_Spine", rx=-10, rz=-8)
        set_bone("J_Bip_C_Chest", rx=-8, rz=8)
        set_bone("J_Bip_C_Head", rx=-12, rz=26)
        set_bone("J_Bip_R_UpperArm", rx=-6, ry=62, rz=32)
        set_bone("J_Bip_R_LowerArm", ry=128, rz=-82)
        set_bone("J_Bip_L_UpperArm", ry=-8, rz=-48)
        set_bone("J_Bip_L_LowerArm", ry=-96, rz=72)
        set_bone("J_Bip_L_UpperLeg", rx=-22, ry=8)
        set_bone("J_Bip_L_LowerLeg", rx=34)
        set_bone("J_Bip_R_UpperLeg", rx=10, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=18)
        ground_character(0.0, offset_x=-0.05)
    elif idx == 2:
        # Temps 2 : IMPACT VOCAL (projection brume rose, bras gauche ouvert, buste arque)
        set_hips(dz=-0.03, rx=-10, ry=10, rz=14)
        set_bone("J_Bip_C_Spine", rx=-8, rz=14)
        set_bone("J_Bip_C_Chest", rx=-6, rz=12)
        set_bone("J_Bip_C_Head", rx=-6, ry=-6, rz=-16)
        set_bone("J_Bip_R_UpperArm", rx=-4, ry=64, rz=28)
        set_bone("J_Bip_R_LowerArm", ry=124, rz=-78)
        set_bone("J_Bip_L_Shoulder", ry=-16, rz=-14)
        set_bone("J_Bip_L_UpperArm", rx=-18, ry=-56, rz=-22)
        set_bone("J_Bip_L_LowerArm", ry=-24, rz=14)
        set_bone("J_Bip_L_UpperLeg", rx=-24, ry=8)
        set_bone("J_Bip_L_LowerLeg", rx=28)
        set_bone("J_Bip_R_UpperLeg", rx=16, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=12)
        ground_character(0.0, offset_x=0.06)
    elif idx == 3:
        # Temps 3a : Note tenue glamour (follow-through)
        set_hips(dz=-0.04, rx=-8, ry=8, rz=6)
        set_bone("J_Bip_C_Spine", rx=-6, rz=10)
        set_bone("J_Bip_C_Chest", rx=-4, rz=8)
        set_bone("J_Bip_C_Head", rx=-10, rz=-8)
        set_bone("J_Bip_R_UpperArm", rx=-2, ry=60, rz=32)
        set_bone("J_Bip_R_LowerArm", ry=122, rz=-76)
        set_bone("J_Bip_L_UpperArm", rx=-10, ry=-44, rz=-34)
        set_bone("J_Bip_L_LowerArm", ry=-46, rz=28)
        set_bone("J_Bip_L_UpperLeg", rx=-20, ry=8)
        set_bone("J_Bip_L_LowerLeg", rx=26)
        set_bone("J_Bip_R_UpperLeg", rx=12, ry=-8)
        set_bone("J_Bip_R_LowerLeg", rx=14)
        ground_character(0.0, offset_x=0.04)
    elif idx == 4:
        # Temps 3b : Leger sway / overshoot pop-star
        set_hips(dz=-0.05, rx=-2, ry=-4, rz=-12)
        set_bone("J_Bip_C_Spine", rx=0, rz=6)
        set_bone("J_Bip_C_Head", rx=-4, rz=10)
        set_bone("J_Bip_R_UpperArm", rx=2, ry=46, rz=42)
        set_bone("J_Bip_R_LowerArm", ry=112, rz=-68)
        set_bone("J_Bip_L_UpperArm", ry=-28, rz=-52)
        set_bone("J_Bip_L_LowerArm", ry=-74, rz=42)
        set_bone("J_Bip_L_UpperLeg", rx=-18, ry=6)
        set_bone("J_Bip_L_LowerLeg", rx=28)
        set_bone("J_Bip_R_UpperLeg", rx=10, ry=-6)
        set_bone("J_Bip_R_LowerLeg", rx=16)
        ground_character(0.0, offset_x=0.01)
    else:
        base_combat_stance(0.2, 0.0)


def make_sing_poses():
    winds = [
        Vector((0.35, 0.0, 0.0)),
        Vector((0.55, 0.0, 0.15)),
        Vector((-1.75, 0.0, 0.30)),
        Vector((-0.90, 0.0, 0.15)),
        Vector((0.40, 0.0, 0.05)),
        Vector((0.0, 0.0, 0.0)),
    ]
    return [(lambda i=i: pose_sing_key(i), winds[i]) for i in range(6)]


# --- GUARD (4 poses cles : garde asymetrique solide) ---
def pose_guard_key(idx):
    b = [0.0, 0.6, 1.0, 0.4][idx]
    base_combat_stance(0.4 + b * 0.2, 0.0)
    set_hips(dz=-0.12 - b * 0.025, rx=-8, ry=-6, rz=-22)
    set_bone("J_Bip_C_Spine", rx=-6, rz=6)
    set_bone("J_Bip_C_Chest", rx=-4, rz=10)
    set_bone("J_Bip_C_Head", rx=6, rz=16)
    set_bone("J_Bip_L_UpperArm", ry=-54, rz=-42 + b * 4)
    set_bone("J_Bip_L_LowerArm", ry=-104, rz=66)
    set_bone("J_Bip_R_UpperArm", ry=58, rz=40 - b * 4)
    set_bone("J_Bip_R_LowerArm", ry=108, rz=-68)
    ground_character(0.0, offset_x=-0.04)


def make_guard_poses():
    return [(lambda i=i: pose_guard_key(i), Vector((-0.35, 0.0, 0.0))) for i in range(4)]


# --- ROLL (6 poses cles : roulade acrobatique groupee 360 deg + cheveux centrifuges) ---
def pose_roll_key(idx):
    reset_body_pose()
    make_fists()
    angles = [25.0, 95.0, 175.0, 250.0, 315.0, 352.0]
    angle = angles[idx]
    arm.location = (0.0, 0.0, 0.54)
    arm.rotation_euler = (math.radians(angle), 0.0, math.radians(BASE_FACING_Z))
    set_hips(dz=-0.26, rx=30, rz=-8)
    set_bone("J_Bip_C_Spine", rx=28)
    set_bone("J_Bip_C_Head", rx=26)
    set_bone("J_Bip_L_UpperLeg", rx=-98)
    set_bone("J_Bip_L_LowerLeg", rx=128)
    set_bone("J_Bip_R_UpperLeg", rx=-92)
    set_bone("J_Bip_R_LowerLeg", rx=124)
    set_bone("J_Bip_L_UpperArm", ry=-48, rz=-42)
    set_bone("J_Bip_L_LowerArm", ry=-98, rz=58)
    set_bone("J_Bip_R_UpperArm", ry=48, rz=42)
    set_bone("J_Bip_R_LowerArm", ry=98, rz=-58)
    ground_character(0.12, center_x=True)


def make_roll_poses():
    winds = [
        Vector((-1.4, 0.0, 0.4)),
        Vector((-1.6, 0.0, -0.6)),
        Vector((-1.5, 0.0, -1.0)),
        Vector((-1.5, 0.0, 0.8)),
        Vector((-1.2, 0.0, 1.0)),
        Vector((-0.6, 0.0, 0.2)),
    ]
    return [(lambda i=i: pose_roll_key(i), winds[i]) for i in range(6)]


# --- HIT (4 poses cles : claque instantanee arriere -> stagger -> rebond) ---
def pose_hit_key(idx):
    reset_body_pose()
    p = [1.0, 0.78, 0.42, 0.15][idx]
    set_hips(dz=-0.05, rx=-8 - p * 10, ry=-4 * p, rz=-18 - p * 10)
    set_bone("J_Bip_C_Spine", rx=-6 - p * 10, rz=-6 * p)
    set_bone("J_Bip_C_Chest", rx=-4 - p * 8)
    set_bone("J_Bip_C_Head", rx=-10 - p * 14, rz=14)
    set_bone("J_Bip_L_UpperArm", ry=-20, rz=-34 + p * 16)
    set_bone("J_Bip_L_LowerArm", ry=-42, rz=28)
    set_bone("J_Bip_R_UpperArm", ry=24, rz=34 - p * 16)
    set_bone("J_Bip_R_LowerArm", ry=44, rz=-28)
    set_bone("J_Bip_L_UpperLeg", rx=-20, ry=8)
    set_bone("J_Bip_L_LowerLeg", rx=30)
    set_bone("J_Bip_R_UpperLeg", rx=12, ry=-8)
    set_bone("J_Bip_R_LowerLeg", rx=22)
    ground_character(0.0, offset_x=-0.09 * p)


def make_hit_poses():
    winds = [
        Vector((2.2, 0.0, 0.5)),   # Coup recu de face : cheveux projetes violemment !
        Vector((1.4, 0.0, 0.3)),
        Vector((-0.6, 0.0, 0.1)),
        Vector((0.1, 0.0, 0.0)),
    ]
    return [(lambda i=i: pose_hit_key(i), winds[i]) for i in range(4)]


# --- KO (4 poses cles : projection -> vol -> rebond sol -> KO) ---
def pose_ko_key(idx):
    reset_body_pose()
    pitches = [-34.0, -58.0, -78.0, -88.0]
    xs = [0.18, 0.38, 0.58, 0.70]
    zs = [0.22, 0.32, 0.14, 0.10]
    arm.location = (xs[idx], 0.0, zs[idx])
    arm.rotation_euler = (math.radians(pitches[idx]), 0.0, math.radians(BASE_FACING_Z))
    set_bone("J_Bip_C_Spine", rx=-14 + idx * 4)
    set_bone("J_Bip_C_Head", rx=-18 + idx * 5)
    set_bone("J_Bip_L_UpperArm", ry=-24, rz=-48 - idx * 4)
    set_bone("J_Bip_R_UpperArm", ry=24, rz=48 + idx * 4)
    set_bone("J_Bip_L_UpperLeg", rx=-24 + idx * 5)
    set_bone("J_Bip_L_LowerLeg", rx=38 - idx * 6)
    set_bone("J_Bip_R_UpperLeg", rx=8)
    set_bone("J_Bip_R_LowerLeg", rx=22)
    ground_character(0.0)


def make_ko_poses():
    winds = [
        Vector((2.0, 0.0, 0.8)),
        Vector((1.6, 0.0, 1.2)),
        Vector((0.8, 0.0, 0.4)),
        Vector((0.2, 0.0, -0.3)),
    ]
    return [(lambda i=i: pose_ko_key(i), winds[i]) for i in range(4)]


# =========================================================
# 7. ENREGISTREMENT DES ACTIONS CONSTANT + SIMULATION SPRING BONES + RENDU
# =========================================================
ANIMATIONS = [
    ("idle", make_idle_poses(), True),
    ("walk", make_walk_poses(), True),
    ("crouch", make_crouch_poses(), True),
    ("jump", make_jump_poses(), False),
    ("attack_light", make_attack_light_poses(), False),
    ("attack_heavy", make_attack_heavy_poses(), False),
    ("attack_low", make_attack_low_poses(), False),
    ("attack_up", make_attack_up_poses(), False),
    ("attack_air", make_attack_air_poses(), False),
    ("sing", make_sing_poses(), False),
    ("guard", make_guard_poses(), True),
    ("roll", make_roll_poses(), False),
    ("hit", make_hit_poses(), False),
    ("ko", make_ko_poses(), False),
]

HOLD_FRAMES = 5       # Espace entre poses cles STEPPED pour laisser reagir les Spring Bones
PREROLL_FRAMES = 6    # Frames de pre-simulation avant le 1er rendu
CAPTURE_OFFSET = 2    # Rendu 2 frames apres le snap CONSTANT (pic d'inertie cheveux/manches)

tmp_dir = tempfile.mkdtemp(prefix="sonya_2d_stepped_")
rendered_files = []
meta_anims = {}
global_idx = 0

for anim_name, pose_entries, is_loop in ANIMATIONS:
    clear_actions()

    # 1. Ecrire toutes les poses cles dans une Action Blender puis forcer CONSTANT
    #    Si boucle, on place un cycle de pre-roll devant pour que les cheveux bouclent naturellement.
    if is_loop:
        timeline_entries = pose_entries + pose_entries
        render_start_i = len(pose_entries)
    else:
        timeline_entries = pose_entries
        render_start_i = 0

    key_frames = []
    for k, (pose_fn, wind_vec) in enumerate(timeline_entries):
        f_num = 1 + PREROLL_FRAMES + k * HOLD_FRAMES
        pose_fn()
        insert_pose_keyframe(f_num)
        key_frames.append((f_num, wind_vec))

    # Dupliquer la premiere pose en frame 1 (debut du pre-roll)
    timeline_entries[0][0]()
    insert_pose_keyframe(1)

    # Forcer toutes les F-Curves sur CONSTANT (rendu 2D stepped net)
    set_all_fcurves_constant(arm)
    set_all_fcurves_constant(mic_smear_obj)

    end_frame = key_frames[-1][0] + CAPTURE_OFFSET
    scene.frame_start = 1
    scene.frame_end = end_frame

    # 2. Initialiser la physique Spring Bones sur frame 1 puis avancer frame par frame
    #    avec scene.frame_set() pour une inertie reelle des cheveux et vetements !
    scene.frame_set(1)
    spring_sim.reset_to_current_pose()

    capture_map = {}
    for k in range(render_start_i, len(key_frames)):
        capture_frame = key_frames[k][0] + CAPTURE_OFFSET
        capture_map[capture_frame] = k - render_start_i

    indices = []
    current_wind = timeline_entries[0][1]
    key_lookup = {f_num: w for (f_num, w) in key_frames}

    for f in range(1, end_frame + 1):
        scene.frame_set(f)
        if f in key_lookup:
            current_wind = key_lookup[f]
        # Simulation Spring Bones sur chaque tick de la timeline
        spring_sim.step(dt=1.0 / 60.0, wind=current_wind)

        if f in capture_map:
            fp = os.path.join(tmp_dir, f"f_{global_idx:03d}_{anim_name}.png")
            scene.render.filepath = fp
            bpy.ops.render.render(write_still=True)
            rendered_files.append(fp)
            indices.append(global_idx)
            global_idx += 1

    meta_anims[anim_name] = indices
    print(f"Rendered {anim_name}: {len(indices)} stepped key poses (F-Curves=CONSTANT, SpringBones=ON)")


# =========================================================
# 8. ASSEMBLAGE DE LA SPRITESHEET, PORTRAIT & METADONNEES JS
# =========================================================
total_frames = len(rendered_files)
rows = math.ceil(total_frames / COLS)
sheet_w = COLS * FRAME_SIZE
sheet_h = rows * FRAME_SIZE

sheet = bpy.data.images.new("SonyaSheet", width=sheet_w, height=sheet_h, alpha=True)
sheet_px = [0.0] * (sheet_w * sheet_h * 4)

# Planche d'apercu dediee aux attaques cles (attack_heavy + attack_up) pour inspection rapide
preview_indices = meta_anims["attack_heavy"] + meta_anims["attack_up"]
prev_w = len(preview_indices) * FRAME_SIZE
prev_img = bpy.data.images.new("AttackPreview", width=prev_w, height=FRAME_SIZE, alpha=True)
prev_px = [0.0] * (prev_w * FRAME_SIZE * 4)
preview_pos = {fi: p for p, fi in enumerate(preview_indices)}

for i, fp in enumerate(rendered_files):
    img = bpy.data.images.load(fp)
    px = list(img.pixels)
    col = i % COLS
    row = i // COLS
    dst_y0 = (rows - 1 - row) * FRAME_SIZE
    dst_x0 = col * FRAME_SIZE
    for y in range(FRAME_SIZE):
        src_row_start = y * FRAME_SIZE * 4
        dst_row_start = ((dst_y0 + y) * sheet_w + dst_x0) * 4
        sheet_px[dst_row_start : dst_row_start + FRAME_SIZE * 4] = px[
            src_row_start : src_row_start + FRAME_SIZE * 4
        ]
        if i in preview_pos:
            px0 = preview_pos[i] * FRAME_SIZE
            p_dst = (y * prev_w + px0) * 4
            prev_px[p_dst : p_dst + FRAME_SIZE * 4] = px[
                src_row_start : src_row_start + FRAME_SIZE * 4
            ]
    if i == 0:
        img.filepath_raw = PORTRAIT_PNG
        img.file_format = "PNG"
        img.save()
    bpy.data.images.remove(img)

sheet.pixels = sheet_px
sheet.filepath_raw = SHEET_PNG
sheet.file_format = "PNG"
sheet.save()

prev_img.pixels = prev_px
prev_img.filepath_raw = ATTACK_STRIP_PNG
prev_img.file_format = "PNG"
prev_img.save()

meta = {
    "frameWidth": FRAME_SIZE,
    "frameHeight": FRAME_SIZE,
    "cols": COLS,
    "rows": rows,
    "interpolation": "CONSTANT",
    "springBonesSimulated": True,
    "animations": meta_anims,
}
with open(SHEET_JS, "w", encoding="utf-8") as f:
    f.write("(function (root) {\n")
    f.write("  'use strict';\n")
    f.write("  root.SF = root.SF || {};\n")
    f.write("  root.SF.SONYA_SHEET = " + json.dumps(meta, indent=2) + ";\n")
    f.write("})(window);\n")

print(f"SPRITE_SHEET_DONE: {total_frames} frames -> {SHEET_PNG}")
