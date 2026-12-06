"""Prove the preview overlay does not alter a single existing game or package file."""
import argparse,hashlib,json
from pathlib import Path
from stage_preview import stage

def fingerprint(site):
    return {p.relative_to(site).as_posix():hashlib.sha256(p.read_bytes()).hexdigest()
        for p in site.rglob('*') if p.is_file() and not p.is_relative_to(site/'pickle-panic'/'studio')}

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--site',type=Path,required=True);args=parser.parse_args()
    site=args.site.resolve();before=fingerprint(site);stage(site);after=fingerprint(site)
    assert before==after,'Preview overlay changed deployed game/package content'
    report={'protectedFilesUnchanged':len(before),'route':'pickle-panic/studio/','allProtectedHashesIdentical':True}
    print(json.dumps(report,indent=2))
