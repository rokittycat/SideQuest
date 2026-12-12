#!/usr/bin/env python3
"""Zero-dependency local HTTP server for the Nibiru & Beach, Please! 3D Map suite."""

from __future__ import annotations

import argparse
import functools
import http.server
import socketserver
from pathlib import Path


class MapHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".webp": "image/webp",
        ".svg": "image/svg+xml",
        ".woff2": "font/woff2",
        ".html": "text/html; charset=utf-8",
    }

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Serve the Costinesti 2026 3D Map Portal (Nibiru & Beach, Please!)."
    )
    parser.add_argument(
        "port",
        nargs="?",
        type=int,
        default=8765,
        help="Port to bind on 127.0.0.1 (default: 8765)",
    )
    parser.add_argument(
        "--port",
        dest="port_flag",
        type=int,
        default=None,
        help="Optional named port override",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    port = args.port_flag if args.port_flag is not None else args.port
    map_dir = Path(__file__).resolve().parent

    handler = functools.partial(MapHTTPRequestHandler, directory=str(map_dir))

    with ReusableTCPServer(("127.0.0.1", port), handler) as httpd:
        base = f"http://localhost:{port}"
        print("=" * 64)
        print("  Costinesti 2026 3D Map Engine — Local Server Running")
        print(f"  Root directory : {map_dir}")
        print("-" * 64)
        print(f"  Portal Home       : {base}/")
        print(f"  Nibiru 3D Map     : {base}/nibiru/")
        print(f"  Beach, Please! 3D : {base}/beach-please/")
        print("=" * 64)
        print("  Press Ctrl+C to stop.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")


if __name__ == "__main__":
    main()
