"""SignBridge upper-body avatar -- Blender build script.

Jalankan (Blender 3.6 - 4.x):
    blender --background --python avatar_upperbody/blender/build_upperbody.py
    blender --background --python avatar_upperbody/blender/build_upperbody.py -- --out ./dist --no-render

Atau di Blender GUI: Scripting > Open > Run Script.

Keluaran (folder --out, default <repo>/avatar_upperbody/dist):
    signbridge_upperbody.blend   scene lengkap (Armature + Body + vertex groups)
    signbridge_upperbody.glb     ekspor glTF 2.0 (Y-up, skin, tanpa animasi)
    pose_tests/*.png             render uji pose (kecuali --no-render)

Seluruh data (bone, mesh, skin weights) berasal dari upperbody_spec.py sehingga hasilnya identik dengan
build_glb.py. Script ini hanya menerjemahkan data tersebut ke objek Blender.

Konversi koordinat: spec memakai glTF (x, y atas, z depan). Blender Z-atas / -Y depan:
    blender = (x, -z, y)     (rotasi murni, determinan +1)
Exporter glTF Blender mengonversi kembali ke Y-up, sehingga karakter menghadap +Z di Three.js.
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Euler, Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
sys.path.insert(0, os.path.dirname(HERE))
import upperbody_spec as S  # noqa: E402  (modul pure-Python, hanya butuh numpy)


# ---------------------------------------------------------------------------------------------- argumen
def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = os.path.join(os.path.dirname(HERE), "dist")
    render = True
    i = 0
    while i < len(argv):
        if argv[i] == "--out":
            out = os.path.abspath(argv[i + 1]); i += 1
        elif argv[i] == "--no-render":
            render = False
        i += 1
    return out, render


def g2b(v):
    """glTF (x, y, z) -> Blender (x, -z, y)."""
    return Vector((float(v[0]), -float(v[2]), float(v[1])))


# ---------------------------------------------------------------------------------------------- scene
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


# ---------------------------------------------------------------------------------------------- mesh
def build_mesh_object(data, bone_names):
    V, F = data["V"], data["F"]
    mesh = bpy.data.meshes.new("Body")
    mesh.from_pydata([tuple(g2b(v)) for v in V], [], [tuple(int(i) for i in f) for f in F])
    mesh.update(calc_edges=True)
    obj = bpy.data.objects.new("Body", mesh)
    bpy.context.collection.objects.link(obj)

    for poly in mesh.polygons:
        poly.use_smooth = True

    mat = bpy.data.materials.new("Skin")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        r, g, b = data["color"]
        bsdf.inputs["Base Color"].default_value = (r, g, b, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.75
    mesh.materials.append(mat)

    # vertex group per deform bone, bobot persis dari spec (maks 4 pengaruh)
    groups = {n: obj.vertex_groups.new(name=n) for n in bone_names}
    for vi, weights in enumerate(data["weights"]):
        top = sorted(weights.items(), key=lambda kv: -kv[1])[:4]
        total = sum(w for _, w in top)
        for bone, w in top:
            groups[bone].add([vi], w / total, "REPLACE")
    return obj


# ---------------------------------------------------------------------------------------------- armature
def build_armature(bones):
    arm_data = bpy.data.armatures.new("Armature")
    arm_obj = bpy.data.objects.new("Armature", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones
    created = {}
    for name, b in bones.items():                      # urutan spec: parent sebelum child
        e = eb.new(name)
        e.head = g2b(b["head"])
        e.tail = g2b(b["tail"])
        # roll: sumbu Z bone = arah depan (sisi R dicerminkan) sama dengan S.bone_frame()
        frame = S.bone_frame(b)
        e.align_roll(g2b(frame[:, 2]))
        e.use_deform = bool(b["deform"])
        e.use_connect = False
        created[name] = e
    for name, b in bones.items():
        if b["parent"]:
            created[name].parent = created[b["parent"]]
    bpy.ops.object.mode_set(mode="OBJECT")

    arm_data.display_type = "OCTAHEDRAL"
    arm_obj.show_in_front = True
    return arm_obj


def attach(mesh_obj, arm_obj):
    mesh_obj.parent = arm_obj
    mesh_obj.matrix_parent_inverse = arm_obj.matrix_world.inverted()
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    mod.use_vertex_groups = True


# ---------------------------------------------------------------------------------------------- uji gerak
def pose_rotate(arm_obj, bone_name, axis_local, degrees):
    """Putar pose bone pada sumbu LOKAL bone (Euler/quaternion pose space)."""
    pb = arm_obj.pose.bones[bone_name]
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = Quaternion(axis_local, math.radians(degrees)) @ pb.rotation_quaternion
    bpy.context.view_layer.update()


def clear_pose(arm_obj):
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        pb.location = Vector((0, 0, 0))
        pb.scale = Vector((1, 1, 1))
    bpy.context.view_layer.update()


def evaluated_vertices(mesh_obj):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = mesh_obj.evaluated_get(dg)
    m = ev.to_mesh()
    pts = [v.co.copy() for v in m.vertices]
    ev.to_mesh_clear()
    return pts


def run_pose_tests(arm_obj, mesh_obj, out_dir, render):
    """Uji gerak sederhana: bahu, siku, pergelangan, kepalan, jari independen, kedua tangan. Gagal -> exception."""
    os.makedirs(out_dir, exist_ok=True)
    results = []
    rest = evaluated_vertices(mesh_obj)

    def check(name, fn):
        clear_pose(arm_obj)
        fn()
        pts = evaluated_vertices(mesh_obj)
        moved = sum(1 for a, b in zip(rest, pts) if (a - b).length > 1e-4)
        bad = [i for i, p in enumerate(pts) if not all(math.isfinite(c) for c in p)]
        assert not bad, f"{name}: vertex NaN"
        results.append((name, moved))
        if render:
            render_view(os.path.join(out_dir, name.replace(" ", "_") + ".png"))
        return pts

    # Sumbu lokal bone pada T-pose (sisi L): Y = sepanjang lengan/jari, Z = depan, X = bawah (arah telapak).
    # Sisi R dicerminkan (Z = belakang) sehingga rotasi lokal yang sama menghasilkan gerak cermin.
    #   bahu naik : +Z lokal   | siku tekuk ke depan: +X lokal (L) | kurl jari: -Z lokal | puntir lengan: Y lokal
    check("T-pose", lambda: None)
    check("lengan kiri ke atas", lambda: pose_rotate(arm_obj, "upper_arm_L", (0, 0, 1), 90))
    check("lengan kanan ke atas", lambda: pose_rotate(arm_obj, "upper_arm_R", (0, 0, 1), 90))
    check("siku kiri 90", lambda: pose_rotate(arm_obj, "forearm_L", (1, 0, 0), 90))   # X lokal = tekuk siku ke depan

    def fist():
        for side in ("L", "R"):
            for f in S.FINGERS:
                for i, a in enumerate((80, 95, 65), start=1):
                    pose_rotate(arm_obj, f"{f}_{i}_{side}", (0, 0, -1), a)
            for i, a in enumerate((25, 45, 50), start=1):
                pose_rotate(arm_obj, f"thumb_{i}_{side}", (0, 0, -1), a)
    pts = check("kepalan kedua tangan", fist)

    def point_index():
        for side in ("L", "R"):
            for f in ("middle", "ring", "pinky"):
                for i, a in enumerate((80, 95, 65), start=1):
                    pose_rotate(arm_obj, f"{f}_{i}_{side}", (0, 0, -1), a)
    check("telunjuk menunjuk", point_index)
    check("pergelangan kiri tekuk", lambda: pose_rotate(arm_obj, "hand_L", (0, 0, 1), 45))
    check("pergelangan kanan putar", lambda: pose_rotate(arm_obj, "hand_R", (0, 1, 0), 90))

    # independensi jari: kurl telunjuk kiri tidak boleh menggerakkan jari lain
    clear_pose(arm_obj)
    base = evaluated_vertices(mesh_obj)
    for i, a in enumerate((80, 95, 65), start=1):
        pose_rotate(arm_obj, f"index_{i}_L", (0, 0, -1), a)
    after = evaluated_vertices(mesh_obj)
    groups = {g.index: g.name for g in mesh_obj.vertex_groups}
    stray = 0
    for v, a, b in zip(mesh_obj.data.vertices, base, after):
        if (a - b).length > 1e-4:
            names = {groups[g.group] for g in v.groups if g.weight > 0}
            if not any(n.startswith("index_") and n.endswith("_L") for n in names):
                stray += 1
    assert stray == 0, f"{stray} vertex non-telunjuk ikut bergerak"
    clear_pose(arm_obj)
    return results


def render_view(path):
    scene = bpy.context.scene
    if scene.camera is None:
        cam_data = bpy.data.cameras.new("Cam")
        cam = bpy.data.objects.new("Cam", cam_data)
        bpy.context.collection.objects.link(cam)
        scene.camera = cam
        cam.location = Vector((0, -3.4, 1.35))             # depan karakter (Blender -Y = depan)
        cam.rotation_euler = Euler((math.radians(90), 0, 0))
        light_data = bpy.data.lights.new("Sun", "SUN")
        light = bpy.data.objects.new("Sun", light_data)
        bpy.context.collection.objects.link(light)
        light.rotation_euler = Euler((math.radians(50), 0, math.radians(20)))
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x, scene.render.resolution_y = 800, 600
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------------------------------------- ekspor
def export_glb(path):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=False,          # mesh di-skin, jangan terapkan modifier Armature
        export_skins=True,
        export_def_bones=False,      # ekspor SEMUA bone (termasuk penanda ujung) agar arah child tersedia
        export_animations=False,
        export_morph=False,
        export_cameras=False,
        export_lights=False,
    )


# ---------------------------------------------------------------------------------------------- main
def main():
    out_dir, render = parse_args()
    os.makedirs(out_dir, exist_ok=True)
    reset_scene()

    bones = S.build_bones()
    data = S.build_mesh()
    deform = S.deform_bone_names(bones)

    mesh_obj = build_mesh_object(data, deform)
    arm_obj = build_armature(bones)
    attach(mesh_obj, arm_obj)

    # T-pose adalah rest pose. Pastikan pose kosong sebelum menguji / mengekspor.
    clear_pose(arm_obj)

    report = run_pose_tests(arm_obj, mesh_obj, os.path.join(out_dir, "pose_tests"), render)
    for name, moved in report:
        print(f"[uji] {name:28s} vertex berubah: {moved}")

    clear_pose(arm_obj)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out_dir, "signbridge_upperbody.blend"))
    export_glb(os.path.join(out_dir, "signbridge_upperbody.glb"))
    print("SELESAI ->", out_dir)


if __name__ == "__main__":
    main()
