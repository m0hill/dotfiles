#!/bin/bash
# Set up Blender's official MCP add-on and the local HTTP server Executor uses.
# Safe to run again. Run it after a Blender feature update (5.3 -> 5.4) too,
# because Blender keeps add-ons and startup scripts per version.
# Quit Blender first: this saves its preferences.
set -euo pipefail

version="v1.0.3"
data="$HOME/.local/share/blender-mcp"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

if pgrep -xq Blender; then
  echo "Quit Blender first, then run this again." >&2
  exit 1
fi

git -c advice.detachedHead=false clone -q --depth 1 --branch "$version" \
  https://projects.blender.org/lab/blender_mcp.git "$work/src"

mise exec uv@latest -- uv venv -q --clear --managed-python --python 3.11 "$data/venv"
mise exec uv@latest -- uv pip install -q --python "$data/venv/bin/python" "$work/src/mcp"

blender --command extension build --source-dir "$work/src/addon/blender_mcp_addon" --output-dir "$work"
blender --command extension install-file --repo user_default --enable "$work"/*.zip

# The add-on only starts when Blender's online access is on.
blender --background --python-exit-code 1 --python-expr '
import bpy, os
bpy.context.preferences.system.use_online_access = True
bpy.ops.wm.save_userpref()
folder = bpy.utils.user_resource("SCRIPTS", path="startup", create=True)
link = os.path.join(folder, "blender_mcp_http.py")
if os.path.lexists(link):
    os.remove(link)
os.symlink(os.path.expanduser("~/.config/blender-mcp/startup.py"), link)
print("Linked", link)
'
