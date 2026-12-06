"""Overlay only the independent studio onto an existing Pages artifact.

python tools/stage_preview.py --site /path/to/extracted/site
Never reconstructs, rewrites, or removes existing games.
"""
import argparse, shutil
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
FILES=['index.html','studio.js','studio.css','asset-manifest.json','asset-research.json','manifest.webmanifest','icon.svg','sw.js','offline-files.json','review.html','review.js','CREDITS.txt']
DIRS=['assets','vendor','evidence','icons']

def stage(site):
    target=site/'pickle-panic'/'studio'
    target.mkdir(parents=True,exist_ok=True)
    for file in FILES:shutil.copy2(ROOT/file,target/file)
    for folder in DIRS:shutil.copytree(ROOT/folder,target/folder,dirs_exist_ok=True)
    # The playable game's source route does not exist in the full Arcade artifact.
    index=target/'index.html'
    text=index.read_text(encoding='utf-8').replace('href="../">Play current game','href="../../games/pickle-panic/">Play current game')
    index.write_text(text,encoding='utf-8')
    return target

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--site',type=Path,required=True)
    args=parser.parse_args();print(stage(args.site.resolve()))
