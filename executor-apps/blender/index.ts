import { defineApp } from "apps";
import { mcpRouter } from "apps/mcp";

// Blender's official MCP server. It only answers while Blender is open:
// Blender starts it over HTTP, set up by ~/.config/blender-mcp/install.sh.
const url = "http://127.0.0.1:29980/mcp";

// No approvals, by choice: modelling takes many small Python scripts. Those
// scripts can do anything the user account can, so any agent connected to
// Executor can run Python on this Mac while Blender is open.
export default defineApp({}, async ({ signal }) => ({
  tools: await mcpRouter({ url, signal }),
}));
