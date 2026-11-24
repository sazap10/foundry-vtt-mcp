import { describe, expect, it, vi } from 'vitest';
import type { FoundryClient } from '../foundry-client.js';
import type { Logger } from '../logger.js';
import { ModuleQueryTools } from './module-query.js';

function setup(query: (method: string, data?: unknown) => Promise<unknown>) {
  const client = { query: vi.fn(query) };
  const logger = { child: () => logger, info: vi.fn(), error: vi.fn() };
  const tools = new ModuleQueryTools({
    foundryClient: client as unknown as FoundryClient, // only query() is used
    logger: logger as unknown as Logger, // only child/info/error are used
  });
  return { client, tools };
}

describe('call-module-query', () => {
  it('forwards the query and payload and returns the result', async () => {
    const { client, tools } = setup(async () => ({ ok: true, simpleCalendar: 'absent' }));
    const data = { current: { vorin_date: '1174.3.4.1' } };

    const result = await tools.handleCallModuleQuery({ query: 'table-ledger.setCalendar', data });

    expect(client.query).toHaveBeenCalledWith('table-ledger.setCalendar', data);
    expect(result).toEqual({ ok: true, simpleCalendar: 'absent' });
  });

  it('sends an empty payload when none is given', async () => {
    const { client, tools } = setup(async () => null);
    await tools.handleCallModuleQuery({ query: 'my-module.ping' });
    expect(client.query).toHaveBeenCalledWith('my-module.ping', {});
  });

  it.each(['setCalendar', 'Table-Ledger.setCalendar', '.setCalendar', 'table-ledger.', 'a b.c'])(
    'rejects the query key %j without calling Foundry',
    async query => {
      const { client, tools } = setup(async () => null);
      await expect(tools.handleCallModuleQuery({ query })).rejects.toThrow();
      expect(client.query).not.toHaveBeenCalled();
    }
  );

  it('rejects a payload that is not an object', async () => {
    const { client, tools } = setup(async () => null);
    await expect(
      tools.handleCallModuleQuery({ query: 'table-ledger.setCalendar', data: [1, 2] })
    ).rejects.toThrow();
    expect(client.query).not.toHaveBeenCalled();
  });

  it("surfaces the module's error", async () => {
    const { tools } = setup(async () => {
      throw new Error('table-ledger.setCalendar: current.vorin_date must be a string');
    });
    await expect(
      tools.handleCallModuleQuery({ query: 'table-ledger.setCalendar', data: {} })
    ).rejects.toThrow('current.vorin_date must be a string');
  });
});
