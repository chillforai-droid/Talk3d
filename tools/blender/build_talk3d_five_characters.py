"""
TALK3D — Blender 3.6+ / 4.x Studio Sculpting & Rigging Pipeline
Generates clean, subdivision-ready 3D cartoon base meshes, 22-bone armatures,
22 facial shape keys (lip-sync visemes + expressions), Principled BSDF materials,
and glTF 2.0 (.glb) exports for:
  1. aarav  (Friendly Boy)
  2. siya   (Expressive Girl)
  3. bablu  (Comedy King)
  4. dadaji (Wise Mentor)
  5. rudra  (Attitude Boy)

Usage:
  blender --background --python tools/blender/build_talk3d_five_characters.py -- --out public/models
  blender --background --python tools/blender/build_talk3d_five_characters.py -- --character siya --save-blend
"""

import argparse
import math
import os
import sys

try:
    import bpy
    import bmesh
    from mathutils import Vector, Euler
except ImportError as exc:
    raise SystemExit(
        "This script must be executed inside Blender: "
        "blender --background --python tools/blender/build_talk3d_five_characters.py"
    ) from exc


BONE_NAMES = [
    "Hips",
    "Spine",
    "Chest",
    "Neck",
    "Head",
    "Jaw",
    "LeftEye",
    "RightEye",
    "LeftShoulder",
    "LeftUpperArm",
    "LeftForearm",
    "LeftHand",
    "RightShoulder",
    "RightUpperArm",
    "RightForearm",
    "RightHand",
    "LeftUpperLeg",
    "LeftLowerLeg",
    "LeftFoot",
    "RightUpperLeg",
    "RightLowerLeg",
    "RightFoot",
]

MORPH_TARGET_NAMES = [
    "jawOpen",
    "mouthClose",
    "mouthSmile",
    "mouthFrown",
    "viseme_aa",
    "viseme_E",
    "viseme_I",
    "viseme_O",
    "viseme_U",
    "viseme_FF",
    "viseme_PP",
    "eyeBlinkLeft",
    "eyeBlinkRight",
    "eyeLookIn",
    "eyeLookOut",
    "browInnerUp",
    "browDownLeft",
    "browDownRight",
    "exprHappy",
    "exprSad",
    "exprAngry",
    "exprSurprise",
]

CHARACTER_SPECS = {
    "aarav": {
        "display_name": "Aarav (Friendly Boy)",
        "skin": (0.953, 0.773, 0.639, 1.0),
        "hair": (0.165, 0.094, 0.063, 1.0),
        "iris": (0.294, 0.157, 0.086, 1.0),
        "outfit": (0.118, 0.337, 0.773, 1.0),     # Blue denim jacket
        "accent": (0.973, 0.980, 0.988, 1.0),     # White hoodie
        "pants": (0.118, 0.161, 0.231, 1.0),
        "lip": (0.76, 0.42, 0.39, 1.0),
        "head_scale": (1.0, 0.98, 1.0),
        "torso_scale": (0.94, 0.94, 1.0),
        "glasses": False,
        "beard": False,
        "moustache": False,
        "bindi": False,
    },
    "siya": {
        "display_name": "Siya (Expressive Girl)",
        "skin": (0.957, 0.780, 0.659, 1.0),
        "hair": (0.106, 0.078, 0.094, 1.0),
        "iris": (0.294, 0.157, 0.086, 1.0),
        "outfit": (0.925, 0.282, 0.600, 1.0),     # Pink traditional kurta
        "accent": (0.965, 0.769, 0.325, 1.0),     # Gold embroidery / jhumkas
        "pants": (0.745, 0.094, 0.365, 1.0),
        "lip": (0.83, 0.32, 0.44, 1.0),
        "head_scale": (0.97, 0.98, 0.98),
        "torso_scale": (0.86, 0.88, 0.96),
        "glasses": False,
        "beard": False,
        "moustache": False,
        "bindi": True,
    },
    "bablu": {
        "display_name": "Bablu (Comedy King)",
        "skin": (0.933, 0.725, 0.576, 1.0),
        "hair": (0.098, 0.078, 0.078, 1.0),
        "iris": (0.231, 0.137, 0.086, 1.0),
        "outfit": (0.980, 0.800, 0.082, 1.0),     # Yellow T-shirt
        "accent": (0.937, 0.267, 0.267, 1.0),     # Floral shirt & headband accent
        "pants": (0.122, 0.161, 0.216, 1.0),
        "lip": (0.72, 0.38, 0.36, 1.0),
        "head_scale": (1.06, 1.04, 1.03),
        "torso_scale": (1.16, 1.12, 1.0),
        "glasses": False,
        "beard": False,
        "moustache": True,
        "bindi": False,
    },
    "dadaji": {
        "display_name": "Dadaji (Wise Mentor)",
        "skin": (0.898, 0.706, 0.573, 1.0),
        "hair": (0.929, 0.945, 0.961, 1.0),       # Silver-white hair & beard
        "iris": (0.239, 0.153, 0.110, 1.0),
        "outfit": (0.961, 0.918, 0.843, 1.0),     # Cream kurta
        "accent": (0.651, 0.169, 0.169, 1.0),     # Patterned red shawl
        "pants": (0.898, 0.843, 0.749, 1.0),
        "lip": (0.73, 0.44, 0.40, 1.0),
        "head_scale": (1.01, 1.0, 1.02),
        "torso_scale": (1.04, 1.02, 1.0),
        "glasses": True,
        "beard": True,
        "moustache": True,
        "bindi": False,
    },
    "rudra": {
        "display_name": "Rudra (Attitude Boy)",
        "skin": (0.910, 0.714, 0.588, 1.0),
        "hair": (0.086, 0.078, 0.078, 1.0),
        "iris": (0.169, 0.106, 0.071, 1.0),
        "outfit": (0.094, 0.102, 0.122, 1.0),     # Black leather jacket
        "accent": (0.796, 0.835, 0.882, 1.0),     # Silver zippers & Om pendant
        "pants": (0.067, 0.075, 0.094, 1.0),
        "lip": (0.68, 0.37, 0.35, 1.0),
        "head_scale": (0.98, 1.0, 1.03),
        "torso_scale": (1.05, 0.98, 1.04),
        "glasses": False,
        "beard": True,
        "moustache": True,
        "bindi": False,
    },
}


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


def make_pbr_material(name, rgba, roughness=0.65, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def create_armature(name):
    arm_data = bpy.data.armatures.new(f"{name}_Armature")
    arm_obj = bpy.data.objects.new(f"{name}_Rig", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones
    bone_defs = [
        # (name, parent, head_xyz, tail_xyz) — Z-up in Blender, converts to Y-up on glTF export
        ("Hips", None, (0.0, 0.0, 0.88), (0.0, 0.0, 1.02)),
        ("Spine", "Hips", (0.0, 0.0, 1.02), (0.0, 0.0, 1.24)),
        ("Chest", "Spine", (0.0, 0.0, 1.24), (0.0, 0.0, 1.48)),
        ("Neck", "Chest", (0.0, 0.0, 1.48), (0.0, 0.0, 1.62)),
        ("Head", "Neck", (0.0, 0.0, 1.62), (0.0, 0.0, 1.96)),
        ("Jaw", "Head", (0.0, -0.08, 1.64), (0.0, -0.14, 1.56)),
        ("LeftEye", "Head", (-0.075, -0.16, 1.755), (-0.075, -0.22, 1.755)),
        ("RightEye", "Head", (0.075, -0.16, 1.755), (0.075, -0.22, 1.755)),
        ("LeftShoulder", "Chest", (-0.08, 0.0, 1.42), (-0.18, 0.0, 1.42)),
        ("LeftUpperArm", "LeftShoulder", (-0.18, 0.0, 1.42), (-0.21, 0.0, 1.17)),
        ("LeftForearm", "LeftUpperArm", (-0.21, 0.0, 1.17), (-0.22, 0.0, 0.93)),
        ("LeftHand", "LeftForearm", (-0.22, 0.0, 0.93), (-0.22, 0.0, 0.82)),
        ("RightShoulder", "Chest", (0.08, 0.0, 1.42), (0.18, 0.0, 1.42)),
        ("RightUpperArm", "RightShoulder", (0.18, 0.0, 1.42), (0.21, 0.0, 1.17)),
        ("RightForearm", "RightUpperArm", (0.21, 0.0, 1.17), (0.22, 0.0, 0.93)),
        ("RightHand", "RightForearm", (0.22, 0.0, 0.93), (0.22, 0.0, 0.82)),
        ("LeftUpperLeg", "Hips", (-0.115, 0.0, 0.84), (-0.115, 0.0, 0.44)),
        ("LeftLowerLeg", "LeftUpperLeg", (-0.115, 0.0, 0.44), (-0.115, 0.0, 0.06)),
        ("LeftFoot", "LeftLowerLeg", (-0.115, 0.0, 0.06), (-0.115, -0.14, 0.02)),
        ("RightUpperLeg", "Hips", (0.115, 0.0, 0.84), (0.115, 0.0, 0.44)),
        ("RightLowerLeg", "RightUpperLeg", (0.115, 0.0, 0.44), (0.115, 0.0, 0.06)),
        ("RightFoot", "RightLowerLeg", (0.115, 0.0, 0.06), (0.115, -0.14, 0.02)),
    ]

    created = {}
    for bname, parent_name, h, t in bone_defs:
        bone = eb.new(bname)
        bone.head = Vector(h)
        bone.tail = Vector(t)
        if parent_name and parent_name in created:
            bone.parent = created[parent_name]
        created[bname] = bone

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def add_uv_sphere(name, location, scale, material, segs=32, rings=20, parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if parent is not None:
        obj.parent = parent
    return obj


def build_head_with_shapekeys(char_id, spec, materials, arm_obj):
    sx, sy, sz = spec["head_scale"]
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=32, radius=0.23, location=(0.0, 0.0, 1.76))
    head = bpy.context.active_object
    head.name = f"{char_id}_HeadMorphMesh"
    head.scale = (sx, sy * 0.96, sz * 1.06)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    head.data.materials.append(materials["skin"])
    for poly in head.data.polygons:
        poly.use_smooth = True

    basis = head.shape_key_add(name="Basis", from_mix=False)
    basis.interpolation = "KEY_LINEAR"

    verts = head.data.vertices
    cx, cy, cz = 0.0, -0.20, 1.67  # Mouth anchor in Blender coordinates (-Y forward)

    for morph_name in MORPH_TARGET_NAMES:
        sk = head.shape_key_add(name=morph_name, from_mix=False)
        for i, v in enumerate(verts):
            x, y, z = v.co.x, v.co.y, v.co.z
            dx, dy, dz = 0.0, 0.0, 0.0

            d_mouth = math.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2)
            m_inf = max(0.0, 1.0 - d_mouth / 0.14)
            is_lower_mouth = z < cz + 0.006
            is_upper_mouth = z >= cz + 0.006

            if morph_name in ("jawOpen", "viseme_aa"):
                if is_lower_mouth:
                    dz -= m_inf * (0.042 if morph_name == "jawOpen" else 0.036)
                    dy += m_inf * 0.014
                else:
                    dz += m_inf * 0.008
            elif morph_name == "mouthClose" or morph_name == "viseme_PP":
                if is_lower_mouth:
                    dz += m_inf * 0.014
                else:
                    dz -= m_inf * 0.012
                dy += m_inf * 0.012
            elif morph_name in ("mouthSmile", "exprHappy"):
                corner = max(0.0, 1.0 - abs(abs(x) - 0.055) / 0.06) * max(0.0, 1.0 - abs(z - cz) / 0.08)
                if y < -0.05:
                    dz += corner * 0.022
                    dx += math.copysign(corner * 0.012, x)
                    dy += corner * 0.01
            elif morph_name in ("mouthFrown", "exprSad"):
                corner = max(0.0, 1.0 - abs(abs(x) - 0.055) / 0.06) * max(0.0, 1.0 - abs(z - cz) / 0.08)
                if y < -0.05:
                    dz -= corner * 0.022
            elif morph_name == "viseme_E":
                if y < -0.08:
                    dx += math.copysign(m_inf * 0.018, x)
                    if is_lower_mouth:
                        dz -= m_inf * 0.015
            elif morph_name == "viseme_I":
                if y < -0.08:
                    dx += math.copysign(m_inf * 0.014, x)
                    if is_lower_mouth:
                        dz -= m_inf * 0.020
            elif morph_name in ("viseme_O", "viseme_U"):
                pucker = 0.24 if morph_name == "viseme_O" else 0.34
                if y < -0.08 and m_inf > 0.02:
                    dx -= x * m_inf * pucker
                    dy -= m_inf * 0.020
                    if is_lower_mouth:
                        dz -= m_inf * (0.022 if morph_name == "viseme_O" else 0.012)
            elif morph_name == "viseme_FF":
                if is_lower_mouth and y < -0.08:
                    dy += m_inf * 0.016
                    dz += m_inf * 0.008
                elif is_upper_mouth and y < -0.08:
                    dz += m_inf * 0.012
            elif morph_name in ("eyeBlinkLeft", "eyeBlinkRight"):
                eye_side = -1.0 if morph_name == "eyeBlinkLeft" else 1.0
                d_eye = math.sqrt((x - eye_side * 0.078) ** 2 + (y + 0.19) ** 2 + (z - 1.79) ** 2)
                e_inf = max(0.0, 1.0 - d_eye / 0.07)
                if z > 1.77:
                    dz -= e_inf * 0.018
            elif morph_name in ("browInnerUp", "exprSurprise"):
                d_brow = math.sqrt((y + 0.18) ** 2 + (z - 1.845) ** 2)
                b_inf = max(0.0, 1.0 - d_brow / 0.08) * max(0.0, 1.0 - abs(x) / 0.11)
                dz += b_inf * 0.018
                if morph_name == "exprSurprise" and is_lower_mouth:
                    dz -= m_inf * 0.030
            elif morph_name in ("browDownLeft", "browDownRight", "exprAngry"):
                d_brow = math.sqrt((y + 0.18) ** 2 + (z - 1.845) ** 2)
                b_inf = max(0.0, 1.0 - d_brow / 0.08)
                if morph_name == "browDownLeft" and x > 0.01:
                    b_inf = 0.0
                if morph_name == "browDownRight" and x < -0.01:
                    b_inf = 0.0
                dz -= b_inf * 0.016

            sk.data[i].co = Vector((x + dx, y + dy, z + dz))

    mod = head.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    vg = head.vertex_groups.new(name="Head")
    vg.add([v.index for v in verts], 1.0, "REPLACE")
    head.parent = arm_obj
    return head


def add_actions(arm_obj):
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()

    for clip_name, end_frame in [("APose", 15), ("TPose", 15), ("Idle", 80), ("TalkTest", 60)]:
        action = bpy.data.actions.new(name=clip_name)
        arm_obj.animation_data.action = action
        pb_head = arm_obj.pose.bones.get("Head")
        pb_jaw = arm_obj.pose.bones.get("Jaw")
        pb_l_arm = arm_obj.pose.bones.get("LeftUpperArm")
        pb_r_arm = arm_obj.pose.bones.get("RightUpperArm")

        if pb_l_arm and pb_r_arm:
            if clip_name == "TPose":
                pb_l_arm.rotation_mode = "XYZ"
                pb_r_arm.rotation_mode = "XYZ"
                pb_l_arm.rotation_euler = Euler((0.0, -1.35, 0.0))
                pb_r_arm.rotation_euler = Euler((0.0, 1.35, 0.0))
            else:
                pb_l_arm.rotation_mode = "XYZ"
                pb_r_arm.rotation_mode = "XYZ"
                pb_l_arm.rotation_euler = Euler((0.0, 0.25, 0.0))
                pb_r_arm.rotation_euler = Euler((0.0, -0.25, 0.0))
            pb_l_arm.keyframe_insert(data_path="rotation_euler", frame=1)
            pb_r_arm.keyframe_insert(data_path="rotation_euler", frame=1)
            pb_l_arm.keyframe_insert(data_path="rotation_euler", frame=end_frame)
            pb_r_arm.keyframe_insert(data_path="rotation_euler", frame=end_frame)

        if pb_head and clip_name == "Idle":
            pb_head.rotation_mode = "XYZ"
            pb_head.rotation_euler = Euler((0.0, 0.0, -0.05))
            pb_head.keyframe_insert(data_path="rotation_euler", frame=1)
            pb_head.rotation_euler = Euler((0.0, 0.0, 0.05))
            pb_head.keyframe_insert(data_path="rotation_euler", frame=40)
            pb_head.rotation_euler = Euler((0.0, 0.0, -0.05))
            pb_head.keyframe_insert(data_path="rotation_euler", frame=end_frame)

        if pb_jaw and clip_name == "TalkTest":
            pb_jaw.rotation_mode = "XYZ"
            for f, angle in [(1, 0.0), (15, 0.22), (30, 0.05), (45, 0.24), (60, 0.0)]:
                pb_jaw.rotation_euler = Euler((angle, 0.0, 0.0))
                pb_jaw.keyframe_insert(data_path="rotation_euler", frame=f)


def build_character(char_id, out_dir, save_blend=False):
    spec = CHARACTER_SPECS[char_id]
    reset_scene()

    materials = {
        "skin": make_pbr_material(f"{char_id}_Skin", spec["skin"], roughness=0.62),
        "hair": make_pbr_material(f"{char_id}_Hair", spec["hair"], roughness=0.68),
        "iris": make_pbr_material(f"{char_id}_Iris", spec["iris"], roughness=0.14),
        "sclera": make_pbr_material(f"{char_id}_Sclera", (0.98, 0.985, 0.99, 1.0), roughness=0.18),
        "outfit": make_pbr_material(f"{char_id}_Outfit", spec["outfit"], roughness=0.58),
        "accent": make_pbr_material(f"{char_id}_Accent", spec["accent"], roughness=0.45, metallic=0.35 if char_id in ("siya", "rudra") else 0.05),
        "pants": make_pbr_material(f"{char_id}_Pants", spec["pants"], roughness=0.72),
    }

    arm_obj = create_armature(char_id)
    build_head_with_shapekeys(char_id, spec, materials, arm_obj)

    # Torso & Hair guide blocks for subdivision sculpting in Blender
    ts = spec["torso_scale"]
    add_uv_sphere(f"{char_id}_TorsoBase", (0.0, 0.0, 1.25), (0.19 * ts[0], 0.14 * ts[1], 0.24 * ts[2]), materials["outfit"], parent=arm_obj)
    add_uv_sphere(f"{char_id}_HairCrownBase", (0.0, 0.02, 1.84), (0.24, 0.23, 0.20), materials["hair"], parent=arm_obj)
    add_uv_sphere(f"{char_id}_LeftEyeSphere", (-0.075, -0.18, 1.76), (0.044, 0.04, 0.048), materials["sclera"], parent=arm_obj)
    add_uv_sphere(f"{char_id}_RightEyeSphere", (0.075, -0.18, 1.76), (0.044, 0.04, 0.048), materials["sclera"], parent=arm_obj)

    add_actions(arm_obj)

    os.makedirs(out_dir, exist_ok=True)
    if save_blend:
        blend_path = os.path.join(out_dir, f"{char_id}.blend")
        bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    glb_path = os.path.join(out_dir, f"{char_id}.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        export_morph=True,
        export_morph_normal=True,
        export_skins=True,
        export_animations=True,
        export_yup=True,
    )
    print(f"[TALK3D Blender] Exported {spec['display_name']} -> {glb_path}")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build TALK3D 5 cartoon character Blender bases/GLBs")
    parser.add_argument("--out", default="public/models", help="Output directory for .glb exports")
    parser.add_argument("--character", default="all", choices=["all", *CHARACTER_SPECS.keys()])
    parser.add_argument("--save-blend", action="store_true", help="Also save editable .blend files")
    args = parser.parse_args(argv)

    targets = list(CHARACTER_SPECS.keys()) if args.character == "all" else [args.character]
    for cid in targets:
        build_character(cid, args.out, save_blend=args.save_blend)


if __name__ == "__main__":
    main()
