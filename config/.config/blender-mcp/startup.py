"""Blender startup script: run the MCP HTTP server while Blender's window is open.

install.sh links this into Blender's scripts/startup folder.
"""

import os
import subprocess
from pathlib import Path

import bpy

VENV_PYTHON = Path.home() / ".local/share/blender-mcp/venv/bin/python"
SERVER = Path.home() / ".config/blender-mcp/server.py"
LOG = Path.home() / "Library/Logs/blender-mcp.log"

_server = None


def register():
    global _server
    if bpy.app.background or not VENV_PYTHON.exists():
        return
    with LOG.open("w") as log:
        _server = subprocess.Popen(
            [VENV_PYTHON, SERVER],
            stdin=subprocess.PIPE,
            stdout=log,
            stderr=log,
            env={**os.environ, "BLENDER_PATH": bpy.app.binary_path},
        )


def unregister():
    global _server
    if _server:
        _server.terminate()
        _server.wait()
        _server = None
