"""Build the standalone viewer. Only named static assets and the bundled example are read."""
import base64
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"


def read(name):
    return (SRC / name).read_text(encoding="utf-8")


def build_page(page_data, standalone=False):
    """Create either the importer or a template for saved, read-only HTML files."""
    template = read("template.html")
    js = read("view.js")
    css = read("view.css")
    if not standalone:
        js += "\n" + read("import.js")
        css += "\n" + read("import.css")
    script_hash = base64.b64encode(hashlib.sha256(js.encode()).digest()).decode()
    help_text = (
        "<h3>다른 파일 열기와 저장</h3>"
        "<p>새 SQL 파일을 끌어다 놓거나 ‘다른 SQL 열기’를 누르면 현재 표가 교체됩니다. "
        "‘엑셀 저장’은 모든 표를 시트로 나눠 저장합니다. ‘HTML 저장’은 SQL 없이도 "
        "검색할 수 있는 파일을 만듭니다. 두 파일 모두 필터와 관계없이 전체 행을 담습니다.</p>"
    )
    values = {
        "@@WORKER@@": "" if standalone else "worker-src blob:;",
        "@@STATE@@": "" if standalone else ' class="waiting"',
        "@@IMPORT@@": "" if standalone else read("import.html"),
        "@@ACTIONS@@": "" if standalone else read("actions.html"),
        "@@HELP@@": "" if standalone else help_text,
        "@@CSS@@": css,
        "__SHA__": script_hash,
        "__SCRIPT__": js,
        "__PAYLOAD__": page_data,
    }
    for token, value in values.items():
        if template.count(token) != 1:
            raise ValueError(f"Template expects one {token!r}")
        template = template.replace(token, value)
    return template


def build():
    marker = "@@SAVED_DATA@@"
    prefix, suffix = build_page(marker, standalone=True).split(marker)
    kit = {
        "worker": "\n".join(read(name) for name in ("reader.js", "dialect.js", "excel.js")),
        "excel": {"styles": read("styles.xml"), "theme": read("theme.xml")},
        "example": (ROOT / "sample.sql").read_text(encoding="utf-8"),
        "prefix": prefix,
        "suffix": suffix,
    }
    payload = json.dumps(kit, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    output = build_page('<script id="kit" type="application/json">' + payload + "</script>")
    (ROOT / "index.html").write_bytes(output.encode("utf-8"))
    print("Built index.html")


if __name__ == "__main__":
    build()
