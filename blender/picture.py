import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np

import shape

SIZES = {"still": (1280, 960, 24), "turn": (640, 640, 8)}
FRAMES = 72
THREADS = 2
LENS = 65
SENSOR = 36
VIEW = (math.radians(-62), math.radians(24))
FAR = 0.36


def main(folder, kind, colour):
    source = os.path.join(folder, "model")
    with open(source, "rb") as file:
        data = file.read()
    os.unlink(source)
    try:
        points, joined, parts = shape.read(data)
    except shape.Refused as refused:
        print(f"hub refused {refused}", flush=True)
        return 3
    del data
    import bpy
    from mathutils import Vector

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    triangles = len(joined) // 3
    colours, which = shape.paint(parts, triangles, colour)

    def material(name, tint, rough):
        made = bpy.data.materials.new(name)
        made.use_nodes = True
        look = made.node_tree.nodes["Principled BSDF"]
        look.inputs["Base Color"].default_value = tint
        look.inputs["Roughness"].default_value = rough
        return made

    def placed(name, what):
        made = bpy.data.objects.new(name, what)
        scene.collection.objects.link(made)
        return made

    mesh = bpy.data.meshes.new("model")
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set("co", points.ravel())
    mesh.loops.add(len(joined))
    mesh.loops.foreach_set("vertex_index", joined)
    mesh.polygons.add(triangles)
    mesh.polygons.foreach_set("loop_start", np.arange(0, triangles * 3, 3, dtype=np.int32))
    for at, one in enumerate(colours):
        mesh.materials.append(material(f"plastic {at}", shape.linear(one), 0.42))
    mesh.polygons.foreach_set("material_index", which)
    mesh.update(calc_edges=True)
    mesh.validate()
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(35))
    model = placed("model", mesh)

    floor = bpy.data.meshes.new("floor")
    floor.from_pydata([(-40, -40, 0), (40, -40, 0), (40, 40, 0), (-40, 40, 0)], [], [(0, 1, 2, 3)])
    floor.materials.append(material("floor", (0.05, 0.055, 0.065, 1), 0.35))
    placed("floor", floor)

    width, height, samples = SIZES[kind]
    top = float(points[:, 2].max())
    for spot, size, watts, tint in (((1.5, -4.2, 4.6), 2.4, 270, (1, 0.9, 0.78)), ((-4.2, -0.4, 2.4), 2.2, 130, (0.5, 0.45, 1)), ((2.6, 3.6, 2.6), 2, 190, (0.5, 0.85, 1))):
        lamp = bpy.data.lights.new("lamp", "AREA")
        lamp.energy, lamp.size, lamp.color = watts, size, tint
        made = placed("lamp", lamp)
        made.location = spot
        made.rotation_euler = (Vector((0, 0, top / 2)) - Vector(spot)).to_track_quat("-Z", "Y").to_euler()
    world = bpy.data.worlds.new("world")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.02, 0.022, 0.03, 1)
    seen = world.node_tree.nodes.new("ShaderNodeLightPath")
    dimmer = world.node_tree.nodes.new("ShaderNodeMapRange")
    dimmer.inputs["To Min"].default_value, dimmer.inputs["To Max"].default_value = 1, FAR
    world.node_tree.links.new(seen.outputs["Is Camera Ray"], dimmer.inputs["Value"])
    world.node_tree.links.new(dimmer.outputs["Result"], world.node_tree.nodes["Background"].inputs["Strength"])

    half = SENSOR / 2 / LENS
    spot, x, y = shape.framed(shape.swept(points) if kind == "turn" else points, *VIEW, half, half * height / width)
    camera = bpy.data.cameras.new("camera")
    camera.lens, camera.sensor_width = LENS, SENSOR
    camera.shift_x, camera.shift_y = x / (2 * half), y / (2 * half)
    eye = placed("camera", camera)
    eye.location = spot
    eye.rotation_euler = (-Vector(spot)).to_track_quat("-Z", "Y").to_euler()
    scene.camera = eye

    render = scene.render
    render.engine = "CYCLES"
    render.resolution_x, render.resolution_y = width, height
    render.threads_mode, render.threads = "FIXED", THREADS
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.03
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.max_bounces = 5
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    done = [0]

    def told(*_):
        done[0] += 1
        print(f"hub done {done[0]}", flush=True)

    bpy.app.handlers.render_post.append(told)
    if kind == "still":
        render.image_settings.file_format = "JPEG"
        render.image_settings.quality = 90
        render.filepath = os.path.join(folder, "out.jpg")
        bpy.ops.render.render(write_still=True)
        return 0
    render.use_persistent_data = True
    render.fps = 24
    scene.frame_start, scene.frame_end = 1, FRAMES

    def turned(now, *_):
        model.rotation_euler = (0, 0, 2 * math.pi * (now.frame_current - 1) / FRAMES)

    bpy.app.handlers.frame_change_pre.append(turned)
    render.image_settings.media_type = "VIDEO"
    render.image_settings.file_format = "FFMPEG"
    render.ffmpeg.format = "MPEG4"
    render.ffmpeg.codec = "H264"
    render.ffmpeg.constant_rate_factor = "HIGH"
    render.ffmpeg.audio_codec = "NONE"
    render.filepath = os.path.join(folder, "out.mp4")
    bpy.ops.render.render(animation=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else ""))
