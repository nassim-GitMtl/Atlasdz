import 'reflect-metadata';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import type { CatalogRepositoryPort } from '../src/catalog/catalog-infrastructure.js';
import { CatalogController } from '../src/catalog/catalog.controller.js';

const controllerWith = (listCategories: (query?: string) => Promise<{ items: [] }>) =>
  new CatalogController({ listCategories } as unknown as CatalogRepositoryPort, true);

describe('category menu kept a minute (owner, 2026-12-23: « cache the data that rarely changes »)', () => {
  afterEach(() => mock.timers.reset());

  it('asks the database once a minute for the menu, and every time for a search', async () => {
    mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
    const asked: (string | undefined)[] = [];
    const controller = controllerWith(async (query) => {
      asked.push(query);
      return { items: [] };
    });
    await controller.categories();
    await controller.categories();
    assert.deepEqual(asked, [undefined]);
    await controller.categories('robe');
    await controller.categories('robe');
    assert.deepEqual(asked, [undefined, 'robe', 'robe']);
    mock.timers.tick(59_999);
    await controller.categories();
    assert.equal(asked.length, 3);
    mock.timers.tick(1);
    await controller.categories();
    assert.deepEqual(asked, [undefined, 'robe', 'robe', undefined]);
  });

  it('asks again at once after a failure', async () => {
    mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
    let calls = 0;
    const controller = controllerWith(async () => {
      calls += 1;
      if (calls === 1) throw new Error('database unavailable');
      return { items: [] };
    });
    await assert.rejects(controller.categories(), /database unavailable/);
    assert.deepEqual(await controller.categories(), { items: [] });
    assert.equal(calls, 2);
  });
});
