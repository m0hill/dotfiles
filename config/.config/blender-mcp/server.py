"""Serve Blender Lab's MCP tools over HTTP for Executor.

Upstream's own `--transport http` allows every web origin and turns off Host
checks, so any open web page could run Python through it. This registers the
same tools but keeps FastMCP's localhost-only Host and Origin checks.
"""

import importlib
import os
import pkgutil
import sys
import threading
from pathlib import Path

import blmcp
import blmcp.tools
import yaml
from mcp.server.fastmcp import FastMCP

PORT = 29980


def exit_with_blender() -> None:
    # Blender holds the other end of stdin, so this ends when Blender quits or crashes.
    sys.stdin.buffer.read()
    os._exit(0)


prompts = yaml.safe_load((Path(blmcp.__file__).parent / "data/prompts.yml").read_text())
mcp = FastMCP(
    "blender-mcp",
    instructions=prompts["initial_instructions"],
    host="127.0.0.1",
    port=PORT,
    stateless_http=True,
)
for module in pkgutil.iter_modules(blmcp.tools.__path__):
    if module.name.endswith("_toolcode") or module.name.startswith("_template_"):
        continue
    tool = importlib.import_module(f"blmcp.tools.{module.name}")
    if hasattr(tool, "register"):
        tool.register(mcp)

threading.Thread(target=exit_with_blender, daemon=True).start()
mcp.run(transport="streamable-http")
