"""Single-command source → Blender → optimized/validated offline runtime build."""
import argparse,subprocess,shutil,os
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--blender',default=shutil.which('blender'));parser.add_argument('--acquire',action='store_true');parser.add_argument('--render',action='store_true');args=parser.parse_args()
if not args.blender:parser.error('Set --blender to the Blender 5.2 executable')
def run(command):subprocess.run(command,cwd=ROOT,check=True)
python=shutil.which('python3') or shutil.which('python')
if args.acquire:run([python,'tools/acquire.py'])
run([python,'tools/source_receipts.py'])
command=[args.blender,'-b','--python','tools/process_assets.py','--','--all']
if args.render:command+=['--render']
run(command);run([python,'tools/optimize_glb.py']);run([python,'tools/repair_tangents.py']);run([python,'tools/inspect_glb.py']);run(['node','tools/validate.mjs']);run(['node','tools/offline_catalog.mjs'])
