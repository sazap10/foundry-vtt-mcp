import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FoundryDataAccess } from '../../../foundry-module/src/data-access.js';
import { CharacterTools } from './character.js';

const actorEffect = {
  id: 'actor-effect-id',
  name: 'Actor Effect',
  toObject: () => ({
    _id: 'actor-effect-id',
    name: 'Actor Effect',
    description: 'Actor-owned effect',
    disabled: false,
    changes: [{ key: 'system.attributes.ac.bonus', value: '1' }],
  }),
};

const itemEffect = {
  id: 'x9OMIlFjG5VoBsis',
  name: 'MCP Test Effect',
  toObject: () => ({
    _id: 'x9OMIlFjG5VoBsis',
    name: 'MCP Test Effect',
    description: 'Item-owned effect',
    disabled: false,
    changes: [{ key: 'system.bonuses.mwak.attack', value: '1' }],
  }),
};

const item = {
  id: 'KYgn8Ax3JVmCb3WL',
  name: 'MCP Test Feature',
  type: 'feat',
  img: 'icons/test-feature.webp',
  effects: { contents: [itemEffect] },
  toObject: () => ({
    _id: 'KYgn8Ax3JVmCb3WL',
    name: 'MCP Test Feature',
    type: 'feat',
    img: 'icons/test-feature.webp',
    system: {
      description: { value: 'Test feature description' },
      activities: { activityId: { type: 'utility' } },
    },
    effects: [itemEffect.toObject()],
  }),
};

const actor = {
  id: 'YZk06eI9NHTN9PuN',
  name: 'MCP Test Actor',
  system: { actions: [] },
  items: { contents: [item] },
  effects: { contents: [actorEffect] },
};

function makeDataAccess(): FoundryDataAccess {
  return new FoundryDataAccess();
}

function makeCharacterTools(queryResult: unknown) {
  const query = vi.fn(async () => queryResult);
  const logger: any = { info: vi.fn(), error: vi.fn(), debug: vi.fn(), child: () => logger };
  const tools = new CharacterTools({ foundryClient: { query } as any, logger });
  return { tools, query };
}

beforeEach(() => {
  vi.stubGlobal('Hooks', { on: vi.fn() });
  vi.stubGlobal('game', {
    ready: true,
    world: { id: 'test-world' },
    user: { id: 'gm', isGM: true },
    actors: { contents: [actor] },
  });
});

describe('FoundryDataAccess.getCharacterEntity', () => {
  it('resolves an actor-owned effect by exact case-insensitive name', async () => {
    const result = await makeDataAccess().getCharacterEntity({
      characterIdentifier: 'mcp test actor',
      entityIdentifier: 'actor effect',
    });

    expect(result.entityType).toBe('effect');
    expect(result.entity).toMatchObject({
      id: 'actor-effect-id',
      name: 'Actor Effect',
      description: 'Actor-owned effect',
      scope: 'actor',
    });
  });

  it('resolves an Item-owned effect by ID with parent metadata', async () => {
    const result = await makeDataAccess().getCharacterEntity({
      characterIdentifier: 'YZk06eI9NHTN9PuN',
      entityIdentifier: 'x9OMIlFjG5VoBsis',
    });

    expect(result.entityType).toBe('effect');
    expect(result.entity).toMatchObject({
      id: 'x9OMIlFjG5VoBsis',
      name: 'MCP Test Effect',
      description: 'Item-owned effect',
      scope: 'item',
      parentItemId: 'KYgn8Ax3JVmCb3WL',
      parentItemName: 'MCP Test Feature',
    });
  });

  it('still resolves a normal Item and serializes its system and effects', async () => {
    const result = await makeDataAccess().getCharacterEntity({
      characterIdentifier: 'MCP Test Actor',
      entityIdentifier: 'mcp test feature',
    });

    expect(result.entityType).toBe('item');
    expect(result.entity.id).toBe('KYgn8Ax3JVmCb3WL');
    expect(result.entity.system.activities).toEqual({ activityId: { type: 'utility' } });
    expect(result.entity.effects).toEqual([itemEffect.toObject()]);
  });
});

describe('CharacterTools.handleGetCharacterEntity', () => {
  it('uses the direct Foundry query and preserves Item-owned effect metadata', async () => {
    const queryResult = {
      success: true,
      entityType: 'effect',
      entity: {
        id: 'x9OMIlFjG5VoBsis',
        name: 'MCP Test Effect',
        description: 'Item-owned effect',
        scope: 'item',
        parentItemId: 'KYgn8Ax3JVmCb3WL',
        parentItemName: 'MCP Test Feature',
      },
    };
    const { tools, query } = makeCharacterTools(queryResult);

    const result = await tools.handleGetCharacterEntity({
      characterIdentifier: 'MCP Test Actor',
      entityIdentifier: 'x9OMIlFjG5VoBsis',
    });

    expect(query).toHaveBeenCalledWith('foundry-mcp-bridge.getCharacterEntity', {
      characterIdentifier: 'MCP Test Actor',
      entityIdentifier: 'x9OMIlFjG5VoBsis',
    });
    expect(result).toMatchObject({
      entityType: 'effect',
      id: 'x9OMIlFjG5VoBsis',
      scope: 'item',
      parentItemId: 'KYgn8Ax3JVmCb3WL',
      parentItemName: 'MCP Test Feature',
    });
  });

  it('forwards parentItemIdentifier and preserves nested-item metadata', async () => {
    const nestedItems = [
      { id: 'ephdoc0000000000', name: 'Strike: Implant', type: 'action', ephemeral: false },
    ];
    const { tools, query } = makeCharacterTools({
      success: true,
      entityType: 'item',
      entity: {
        id: 'ephdoc0000000000',
        name: 'Strike: Implant',
        type: 'action',
        system: { activation: { consumption: [{ type: 'resource', resource: 'inv' }] } },
        nestedItems,
        parentItemId: 'weapon0000000001',
        parentItemName: 'Implant',
        ephemeral: false,
      },
    });

    const result = await tools.handleGetCharacterEntity({
      characterIdentifier: 'MCP Test Actor',
      entityIdentifier: 'Strike: Implant',
      parentItemIdentifier: 'Implant',
    });

    expect(query).toHaveBeenCalledWith('foundry-mcp-bridge.getCharacterEntity', {
      characterIdentifier: 'MCP Test Actor',
      entityIdentifier: 'Strike: Implant',
      parentItemIdentifier: 'Implant',
    });
    expect(result).toMatchObject({
      entityType: 'item',
      id: 'ephdoc0000000000',
      nestedItems,
      parentItemId: 'weapon0000000001',
      parentItemName: 'Implant',
      ephemeral: false,
    });
  });
});

describe('CharacterTools manage-world-items inside a parent item', () => {
  it('forwards parentItemId for add-to-actor', async () => {
    const { tools, query } = makeCharacterTools({ created: [] });
    const items = [{ name: 'Overcharge', type: 'action', system: { activation: {} } }];

    await tools.handleManageWorldItems({
      action: 'add-to-actor',
      actorIdentifier: 'actor-id',
      parentItemId: 'weapon0000000001',
      items,
    });

    expect(query).toHaveBeenCalledWith('foundry-mcp-bridge.addActorItems', {
      actorIdentifier: 'actor-id',
      parentItemId: 'weapon0000000001',
      items,
    });
  });

  it('forwards parentItemId for remove-from-actor', async () => {
    const { tools, query } = makeCharacterTools({ removed: [] });

    await tools.handleManageWorldItems({
      action: 'remove-from-actor',
      actorIdentifier: 'actor-id',
      parentItemId: 'weapon0000000001',
      itemIds: ['action0000000001'],
    });

    expect(query).toHaveBeenCalledWith('foundry-mcp-bridge.removeActorItems', {
      actorIdentifier: 'actor-id',
      parentItemId: 'weapon0000000001',
      itemIds: ['action0000000001'],
    });
  });
});

describe('CharacterTools.handleGetCharacter representation metadata', () => {
  it('preserves synthetic Token identity metadata in the public response', async () => {
    const queryResult = {
      id: 'YZk06eI9NHTN9PuN',
      actorId: 'YZk06eI9NHTN9PuN',
      tokenId: 'token00000000001',
      sceneId: 'scene00000000001',
      isToken: true,
      name: 'MCP Test Actor',
      type: 'character',
      system: {},
      items: [],
      effects: [],
    };
    const { tools } = makeCharacterTools(queryResult);

    const result = await tools.handleGetCharacter({ identifier: 'token00000000001' });

    expect(result).toMatchObject({
      id: 'YZk06eI9NHTN9PuN',
      actorId: 'YZk06eI9NHTN9PuN',
      tokenId: 'token00000000001',
      sceneId: 'scene00000000001',
      isToken: true,
    });
  });
});
