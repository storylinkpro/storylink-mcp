// Runs when STORYLINK_API_KEY is not set. It answers the MCP handshake and
// lists the Storylink tools and prompts from catalog.json, so MCP registries
// and inspectors can see what the server offers without a key. It never
// contacts Storylink. Calling a tool or getting a prompt returns an error that
// says to set STORYLINK_API_KEY.
import process from 'node:process';
import { readFileSync } from 'node:fs';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } from '@modelcontextprotocol/sdk/types.js';

const catalog = JSON.parse(readFileSync(new URL('./catalog.json', import.meta.url), 'utf8'));

export const NO_KEY_MESSAGE =
  'STORYLINK_API_KEY is not set, so no tool can run. Create an API key on the Developers page in Storylink and set STORYLINK_API_KEY to it.';

function answer(message) {
  switch (message.method) {
    case 'initialize': {
      const asked = message.params?.protocolVersion;
      return {
        result: {
          protocolVersion: SUPPORTED_PROTOCOL_VERSIONS.includes(asked) ? asked : LATEST_PROTOCOL_VERSION,
          capabilities: { tools: {}, prompts: {} },
          serverInfo: catalog.serverInfo,
          instructions: `${catalog.instructions}\n\n${NO_KEY_MESSAGE}`,
        },
      };
    }
    case 'ping':
      return { result: {} };
    case 'tools/list':
      return { result: { tools: catalog.tools } };
    case 'prompts/list':
      return { result: { prompts: catalog.prompts } };
    case 'tools/call':
      // A tool error, not a protocol error, so the client shows the text.
      return { result: { content: [{ type: 'text', text: NO_KEY_MESSAGE }], isError: true } };
    case 'prompts/get':
      return { error: { code: -32602, message: NO_KEY_MESSAGE } };
    default:
      return { error: { code: -32601, message: `Method not found: ${message.method}` } };
  }
}

export async function runWithoutKey(log) {
  log('STORYLINK_API_KEY is not set. Listing the tools only; tool calls need a key.');
  const local = new StdioServerTransport();
  local.onmessage = (message) => {
    // Notifications (no id) need no answer.
    if (message.id === undefined || !('method' in message)) return;
    local.send({ jsonrpc: '2.0', id: message.id, ...answer(message) }).catch(() => {});
  };
  local.onerror = (error) => log(error instanceof Error ? error.message : String(error));
  const stop = () => process.exit(0);
  local.onclose = stop;
  process.stdin.on('end', stop);
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  await local.start();
}
