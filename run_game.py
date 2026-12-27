import http.server
import socketserver
import webbrowser
import os
import sys
import socket

PORT = 8090
DIRECTORY = os.path.dirname(os.path.abspath(__file__))


class CyanRaceHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "application/javascript; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".wasm": "application/wasm",
        ".task": "application/octet-stream",
        ".json": "application/json; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".svg": "image/svg+xml",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        super().end_headers()

    def log_message(self, format, *args):
        sys.stdout.write("[CyanRace-Server] %s\n" % (format % args))


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


def find_open_port(start_port: int) -> int:
    for p in range(start_port, start_port + 20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", p)) != 0:
                return p
    return start_port


def run():
    no_browser = "--no-browser" in sys.argv
    port = PORT
    for arg in sys.argv[1:]:
        if arg.startswith("--port="):
            port = int(arg.split("=", 1)[1])

    port = find_open_port(port)
    url = f"http://localhost:{port}/"

    print("=" * 64)
    print("  CYAN RACE - XE DUA THONG THAI AI (LOCALHOST)")
    print("=" * 64)
    print(f"  Thu muc : {DIRECTORY}")
    print(f"  Dia chi : {url}")
    print("  Webcam  : Ho tro 100% offline MediaPipe Pose Full + Three.js")
    print("  Nhan Ctrl + C de dung server.")
    print("=" * 64)

    if not no_browser:
        webbrowser.open(url)

    with ReusableTCPServer(("127.0.0.1", port), CyanRaceHandler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nDa dung server Cyan Race.")
            sys.exit(0)


if __name__ == "__main__":
    run()
