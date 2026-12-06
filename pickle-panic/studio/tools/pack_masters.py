"""Pack existing editable master libraries without regenerating runtime meshes."""
from pathlib import Path
import bpy
root=Path(__file__).resolve().parents[1]
for path in sorted((root/'work').glob('*-master.blend')):
    bpy.ops.wm.open_mainfile(filepath=str(path))
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(path))
    print('Packed source master:',path.name,flush=True)
