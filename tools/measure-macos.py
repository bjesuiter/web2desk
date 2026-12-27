"""Measure a packaged .app and archive it without dereferencing symlinks."""
import os
from pathlib import Path
import sys
import zipfile

app = Path(sys.argv[1])
framework = app / 'Contents/Frameworks/Electron Framework.framework'
binary = framework / 'Versions/A/Electron Framework'
archive = Path(sys.argv[2])
sizes = {'app': 0, 'framework': 0}
with zipfile.ZipFile(archive, 'x', zipfile.ZIP_DEFLATED, compresslevel=6) as out:
    for path in sorted(app.rglob('*')):
        name = str(path.relative_to(app.parent))
        if path.is_symlink():
            entry = zipfile.ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = path.lstat().st_mode << 16
            out.writestr(entry, os.readlink(path))
        else:
            out.write(path, name)
            if path.is_dir():
                continue
        size = path.lstat().st_size
        sizes['app'] += size
        if framework in path.parents:
            sizes['framework'] += size
print(dict(binary=binary.stat().st_size, **sizes, zip=archive.stat().st_size))
