import { z } from 'zod';
import { FoundryClient } from '../foundry-client.js';
import { Logger } from '../logger.js';

export interface ModuleQueryToolsOptions {
  foundryClient: FoundryClient;
  logger: Logger;
}

/** `<module-id>.<name>`: the key another module registered in `CONFIG.queries`. */
const QUERY_PATTERN = /^[a-z0-9_-]+\.[A-Za-z0-9_.-]+$/;

/**
 * Calls a query another Foundry module registered in `CONFIG.queries`. The
 * bridge looks the key up on the GM's client and runs it there, so modules can
 * accept data from an agent without the bridge knowing their payloads.
 */
export class ModuleQueryTools {
  private foundryClient: FoundryClient;
  private logger: Logger;

  constructor({ foundryClient, logger }: ModuleQueryToolsOptions) {
    this.foundryClient = foundryClient;
    this.logger = logger.child({ component: 'ModuleQueryTools' });
  }

  getToolDefinitions() {
    return [
      {
        name: 'call-module-query',
        description:
          "Call a query that another Foundry module registered in CONFIG.queries on the GM's client, for example table-ledger.setCalendar. The module defines the payload and the result; the query runs in the GM's browser with GM rights. Returns the query's result.",
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Query key as "<module-id>.<name>", e.g. "table-ledger.setCalendar"',
            },
            data: {
              type: 'object',
              description: 'Payload passed to the query (defaults to {})',
            },
          },
          required: ['query'],
        },
      },
    ];
  }

  async handleCallModuleQuery(args: unknown): Promise<unknown> {
    const schema = z.object({
      query: z.string().regex(QUERY_PATTERN, 'query must look like "<module-id>.<name>"'),
      data: z.record(z.unknown()).optional(),
    });
    const parsed = schema.parse(args);

    this.logger.info('Calling module query', { query: parsed.query });
    try {
      return await this.foundryClient.query(parsed.query, parsed.data ?? {});
    } catch (error) {
      this.logger.error('Module query failed', error);
      throw new Error(
        `Failed to call ${parsed.query}: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }
}
