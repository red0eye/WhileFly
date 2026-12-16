"""Embed the offline dashboard for installation on first boot."""
from pathlib import Path
from hashlib import sha256

Import("env")

root = Path(env.subst("$PROJECT_DATA_DIR"))
files = sorted(p for p in root.rglob("*") if p.is_file())
if not (root / "index.html").exists():
    raise RuntimeError("Run npm run build before compiling firmware")

header = Path(env.subst("$BUILD_DIR")) / "dashboard.h"
header.parent.mkdir(parents=True, exist_ok=True)
env.Append(CPPPATH=[str(header.parent)])
lines = ["#pragma once", "struct Asset { const char* path; const uint8_t* data; size_t size; };"]
entries = []
digest = sha256()
for i, path in enumerate(files):
    data = path.read_bytes()
    name = "/" + path.relative_to(root).as_posix()
    digest.update(name.encode())
    digest.update(data)
    lines.append(f"static const uint8_t file{i}[] = {{")
    lines.extend(",".join(map(str, data[j:j+32])) + "," for j in range(0, len(data), 32))
    lines.append("};")
    entries.append(f'  {{"{name}", file{i}, sizeof(file{i})}},')
lines.extend(["static const Asset assets[] = {", *entries, "};"])
lines.append(f'static const char siteVersion[] = "{digest.hexdigest()}";')
content = "\n".join(lines) + "\n"
if not header.exists() or header.read_text() != content:
    header.write_text(content)
