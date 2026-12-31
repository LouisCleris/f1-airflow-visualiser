import bpy,bmesh
from mathutils import Matrix
import pathlib
R=str(pathlib.Path(__file__).resolve().parent.parent/'models')+'/'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=R+'F1 model.glb')
old={o.name:o.matrix_world.copy() for o in bpy.data.objects if o.type=='MESH'}
for o in list(bpy.data.objects):bpy.data.objects.remove(o)
for c in(bpy.data.meshes,bpy.data.materials,bpy.data.images):
    for x in list(c):c.remove(x)
bpy.ops.import_scene.fbx(filepath='/mnt/user-data/outputs/3d-models/F1 model.fbx')
WHEEL={'Front Wheelover','Front Tire','Front Inside Cover','Rear Wheelover','Rear Tire','Rear Inside Cover'}
def mat(n,c,m,r,a=1,emit=0):
    x=bpy.data.materials.new(n);x.use_nodes=True;b=x.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*c,1);b.inputs['Metallic'].default_value=m;b.inputs['Roughness'].default_value=r;b.inputs['Alpha'].default_value=a
    if emit:b.inputs['Emission Color'].default_value=(*c,1);b.inputs['Emission Strength'].default_value=emit
    x.use_backface_culling=False;return x
S={'Carbon':mat('Bodywork',(.53,.54,.56),.9,.36),'Steel':mat('Steel',(.62,.63,.65),1,.28),'Brass':mat('Brass',(.55,.44,.24),1,.4),
'Rubber dark':mat('Rubber',(.03,.03,.032),0,.75),'Buttons':mat('Buttons.',(.1,.1,.11),0,.6),'Glass dark':mat('Visor glass',(.03,.034,.04),0,.06,.6),
'Mirror':mat('Mirror glass',(.8,.8,.82),1,.05),'LED red':mat('LED r',(.85,.05,.04),0,.4,1,.6),'LED green':mat('LED g',(.05,.75,.15),0,.4,1,.6),
'Rear light':mat('Rain light',(.85,.05,.04),0,.4,1,.5),'Screen':mat('Display',(.015,.02,.03),0,.2),'Tyre':mat('Tyre rubber',(.022,.022,.024),0,.62)}
root=None;objs=[o for o in bpy.data.objects if o.type=='MESH']
for o in objs:
    mw=o.matrix_world.copy();o.parent=None;o.data=o.data.copy();n=o.name
    assert n in old,n
    if n in ('Front Tire','Rear Tire'):   # the light tyre: round it off, then keep the right one like the source file
        pass
    o.data.transform(old[n].inverted()@mw);o.matrix_world=old[n]
    if (old[n].inverted()@mw).determinant()<0:o.data.flip_normals()
    for i,m in enumerate(o.data.materials):o.data.materials[i]=S[m.name.split('.')[0]]
    if n in WHEEL:
        bm=bmesh.new();bm.from_mesh(o.data)
        W=o.matrix_world;bmesh.ops.delete(bm,geom=[v for v in bm.verts if (W@v.co).x<0],context='VERTS')
        if 'Tire' in n:bmesh.ops.subdivide_edges(bm,edges=[],cuts=0)
        bm.to_mesh(o.data);bm.free()
        if 'Tire' in n:
            s=o.modifiers.new('s','SUBSURF');s.levels=2;s.render_levels=2
    k={'Front Wheelover':.35,'Rear Wheelover':.35,'Rear Rods':.35,'Front Rods':.5,'Antennas':.4,'Mirrors':.5,'Handles':.4,'Steering Wheel':.6}.get(n)
    if k:
        d=o.modifiers.new('d','DECIMATE');d.ratio=k
    # flat plates whose thin edges smear when smoothed
    bpy.context.view_layer.objects.active=o
for o in [x for x in bpy.data.objects if x.type!='MESH']:bpy.data.objects.remove(o)
for o in objs:print(o.name,len(o.data.vertices),[round(x,2) for x in o.matrix_world.translation])
bpy.ops.export_scene.gltf(filepath=R+'F1 model detailed.glb',export_format='GLB',export_apply=True,export_texcoords=False,export_animations=False,export_yup=True)
