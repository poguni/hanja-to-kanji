"""로컬 개발 서버: python tools/serve.py [포트]

기본 `python -m http.server`는 대기 연결이 5개뿐이라, ES 모듈 수십 개를 한꺼번에 받을 때
연결이 거부되는 일이 있다(ERR_CONNECTION_REFUSED). 대기 열을 늘리고, Windows 레지스트리 설정과
상관없이 .js를 JavaScript로 내보내도록 MIME 형식을 고정한다.
"""

from __future__ import annotations

import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class Handler(SimpleHTTPRequestHandler):
    # 연결을 재사용한다(keep-alive). 요청마다 새 연결을 열면 병렬 E2E에서 임시 포트가 바닥난다(ERR_ADDRESS_IN_USE).
    protocol_version = "HTTP/1.1"
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".json": "application/json",
        ".css": "text/css",
    }

    def log_message(self, format, *args):  # 요청마다 찍는 기록은 끈다
        pass


class Server(ThreadingHTTPServer):
    request_queue_size = 128
    daemon_threads = True

    def handle_error(self, request, client_address):
        # 브라우저가 내려받기 도중 페이지를 닫으면(테스트 끝 등) 연결이 끊긴다. 정상이므로 기록하지 않는다.
        if isinstance(sys.exc_info()[1], (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)):
            return
        super().handle_error(request, client_address)


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    with Server(("127.0.0.1", port), partial(Handler, directory=str(ROOT))) as httpd:
        print(f"http://localhost:{port}/ 에서 열려 있어요 (끝내려면 Ctrl+C)")
        httpd.serve_forever()


if __name__ == "__main__":
    main()
