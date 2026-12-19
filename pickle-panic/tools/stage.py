"""Stage just Pickle Panic for browser tests, optionally in an extracted Arcade."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts'))
import package_offline_games as pack

pack.copy_dir(pack.ROOT/'pickle-panic',pack.GAMES/'pickle-panic',exclude_top={'studio','tools','docs'})
pack.GAME_ENTRIES={'picklepanic':pack.GAME_ENTRIES['picklepanic']}
pack.add_game_return_navigation()
if '--catalog' in sys.argv:
    # Use only in a complete extracted site. Keep its other routes intact.
    import json
    file=pack.SITE/'game-packages.json'
    old=json.loads(file.read_text())
    pack.SPECS={'picklepanic':pack.SPECS['picklepanic']}
    pack.create_catalog()
    old['packages']['picklepanic']=json.loads(file.read_text())['packages']['picklepanic']
    file.write_text(json.dumps(old,indent=2)+'\n')
else:
    import shutil
    shutil.copy(pack.ROOT/'offline-return.js',pack.SITE/'offline-return.js')

