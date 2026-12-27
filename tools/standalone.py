"""Bundle the static player and winter animation into one offline HTML file."""
import base64
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
output = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "ANY-VISUALS.html"


def uri(file, mime):
    return "data:" + mime + ";base64," + base64.b64encode(file.read_bytes()).decode()


def source(name):
    return (ROOT / name).read_text(encoding="utf-8")


html = re.sub(r"\?v=[0-9.]+", "", source("index.html"))
html = html.replace("Vector.svg", uri(ROOT / "Vector.svg", "image/svg+xml"))
html = html.replace('<link rel="stylesheet" href="styles.css">',
                    "<style>\n" + source("styles.css") + "</style>")
strips = {p.stem: uri(p, "image/webp") for p in sorted((ROOT / "assets/winter").glob("*.webp"))}
for name, count in (("logo", 20), ("dancer", 12)):
    for i in range(count):
        key = f"{name}-{i:02d}"
        if key not in strips:
            raise FileNotFoundError(key)
scripts = ['window.winterFiles = ' + json.dumps(strips) + ';']
pattern = r'  <script defer src="([^"]+)"></script>\n'
scripts.extend(source(name) for name in re.findall(pattern, html))
html = re.sub(pattern, "", html)
html = html.replace("</body>", "<script>\n" + "\n".join(scripts) + "</script>\n</body>")
output.write_text(html, encoding="utf-8")
print(output, output.stat().st_size)
