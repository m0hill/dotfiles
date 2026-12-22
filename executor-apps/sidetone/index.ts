import { accountRouter, defineApp, defineProvider, oauth2, toolAnnotations, withApprovals } from "apps";
import { mcpHealth, mcpRouter } from "apps/mcp";
import { always } from "apps/operations/approval";

// Sidetone's remote MCP: push notifications, questions and Live Activities on
// the Sidetone iPhone app. Sign-in is OAuth with dynamic client registration,
// so no OAuth app is needed. Docs: https://sidetone.page/docs#mcp
const mcpUrl = "https://sidetone.page/mcp";

// Reaching the phone is the point of this app, so these run without asking.
const unattended = /^(notify|notification_withdraw|ask|asks_.+|interactions_.+|activities_.+|inbox_(read|unread|read_all))$/;

const bearer =(account: { fields: { access_token: string } }) => ({
  Authorization: `Bearer ${account.fields.access_token}`,
});

const sidetone = defineProvider({
  name: "Sidetone",
  hosts: ["sidetone.page"],
  auth: { oauth: oauth2({ discover: mcpUrl }) },
  health: (check) => mcpHealth(check, { url: mcpUrl, headers: bearer(check.account) }),
});

export default defineApp(
  { user: { accounts: { sidetone: sidetone.many() } } },
  async ({ user, cache, signal }) => ({
    tools: await accountRouter(
      user?.accounts.sidetone ?? [],
      async (account) =>
        // Ask before anything else the server doesn't mark read-only.
        withApprovals(await mcpRouter({ url: mcpUrl, account, headers: bearer(account), cache, signal }), (tool, name) =>
          unattended.test(name) || toolAnnotations(tool)?.readOnlyHint === true ? undefined : always(),
        ),
      { signal },
    ),
  }),
);
