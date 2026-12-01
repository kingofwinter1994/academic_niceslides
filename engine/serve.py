"""Serve a project editor on localhost and save its deck.json safely."""
import argparse
import base64
import binascii
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import threading
import webbrowser


ENGINE = Path(__file__).resolve().parent


def build(project, style):
    cmd = [sys.executable, str(ENGINE / "build.py"), str(project)]
    if style:
        cmd += ["--styles", style]
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError((result.stderr or result.stdout).strip() or "构建失败")
    print(result.stdout.strip(), flush=True)


def unpack(deck):
    """Apply build.py's upload path and naming rules before writing deck.json."""
    uploads = deck.pop("uploads", None)
    if not uploads:
        return deck, {}
    if not isinstance(uploads, dict):
        raise ValueError("uploads 必须是对象")
    encoded = json.dumps(deck, ensure_ascii=False)
    files = {}
    for key, uri in uploads.items():
        if not isinstance(key, str) or not key.startswith("upload/") or not isinstance(uri, str):
            raise ValueError("图片数据无效")
        name = re.sub(r"[^\w.-]+", "_", key.split("/", 1)[1])
        if name in ("", ".", "..") or "," not in uri:
            raise ValueError("图片数据无效")
        try:
            files[name] = base64.b64decode(uri.split(",", 1)[1], validate=True)
        except (ValueError, binascii.Error):
            raise ValueError("图片数据无效") from None
        encoded = encoded.replace(json.dumps(key)[1:-1], "assets/uploads/" + name)
    return json.loads(encoded), files


def atomic_json(path, deck):
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as f:
        temp = Path(f.name)
        json.dump(deck, f, indent=1, ensure_ascii=False)
        f.flush()
        os.fsync(f.fileno())
    os.replace(temp, path)


BACKUP_EVERY = 120  # seconds; autosave runs often, so keep one backup per two minutes at most


def handler_for(project, style):
    save_lock = threading.Lock()
    rebuild = {"timer": None}

    def later_build():
        # rebuild out/deck.html in the background so a save returns at once
        if rebuild["timer"]:
            rebuild["timer"].cancel()
        def run():
            try:
                build(project, style)
            except Exception as exc:
                print("build failed:", exc, flush=True)
        rebuild["timer"] = threading.Timer(2.0, run)
        rebuild["timer"].daemon = True
        rebuild["timer"].start()

    class Handler(BaseHTTPRequestHandler):
        def valid_source(self):
            host = self.headers.get("Host", "")
            allowed = ("localhost", "127.0.0.1")
            if host.split(":")[0].lower() not in allowed:
                return False
            origin = self.headers.get("Origin")
            if origin:
                from urllib.parse import urlsplit
                try:
                    parsed = urlsplit(origin)
                    valid = parsed.scheme in ("http", "https") and parsed.hostname in allowed and parsed.port in (None, self.server.server_port)
                except ValueError:
                    valid = False
                if not valid:
                    return False
            return True

        def json_reply(self, status, value):
            data = json.dumps(value, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            if not self.valid_source():
                return self.json_reply(403, {"ok": False, "error": "来源无效"})
            if self.path == "/api/ping":
                return self.json_reply(200, {"ok": True, "project": project.name})
            if self.path in ("/", "/deck.html"):
                data = (project / "out/deck.html").read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(data)
                return
            self.json_reply(404, {"ok": False, "error": "页面不存在"})

        def do_POST(self):
            if not self.valid_source():
                return self.json_reply(403, {"ok": False, "error": "来源无效"})
            if self.path != "/api/save":
                return self.json_reply(404, {"ok": False, "error": "接口不存在"})
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if size < 1 or size > 100 * 1024 * 1024:
                    raise ValueError("文件大小无效")
                deck = json.loads(self.rfile.read(size))
                if not isinstance(deck, dict) or not isinstance(deck.get("meta"), dict) or not isinstance(deck.get("slides"), list) or not deck["slides"]:
                    raise ValueError("需要 meta 对象和非空 slides 列表")
                deck, files = unpack(deck)
            except (ValueError, json.JSONDecodeError) as exc:
                return self.json_reply(400, {"ok": False, "error": str(exc)})
            try:
                with save_lock:
                    self.save_deck(deck, files)
                self.json_reply(200, {"ok": True, "saved_at": datetime.now().strftime("%H:%M:%S")})
            except Exception as exc:
                self.json_reply(500, {"ok": False, "error": str(exc)})

        def save_deck(self, deck, files):
            original = project / "deck.json"
            history = project / ".history"
            history.mkdir(exist_ok=True)
            last = max((f.stat().st_mtime for f in history.glob("deck-*.json")), default=0)
            if datetime.now().timestamp() - last >= BACKUP_EVERY:
                stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
                backup = history / f"deck-{stamp}.json"
                count = 1
                while backup.exists():
                    backup = history / f"deck-{stamp}-{count}.json"
                    count += 1
                backup.write_bytes(original.read_bytes())
            if files:
                uploads_dir = project / "assets/uploads"
                uploads_dir.mkdir(parents=True, exist_ok=True)
                for name, data in files.items():
                    (uploads_dir / name).write_bytes(data)
            atomic_json(original, deck)
            later_build()

    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--style")
    parser.add_argument("--no-open", action="store_true")
    args = parser.parse_args()
    project = args.project.resolve()
    if not (project / "deck.json").is_file() or not (project / "facts.json").is_file():
        parser.error("项目需要 deck.json 和 facts.json")
    build(project, args.style)
    server = ThreadingHTTPServer(("127.0.0.1", args.port), handler_for(project, args.style))
    url = f"http://127.0.0.1:{server.server_port}/deck.html#edit"
    print(url, flush=True)
    if not args.no_open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
