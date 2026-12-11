import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { FormDefinition, TemplateRecord } from '@shared/forms/models/form.models';
import { blankDefinition, templateById } from '@shared/forms/templates/templates';
import { ADMIN, STORE_B, call, close, data, errorOf, reset } from './helpers';

beforeEach(reset);
afterAll(close);

async function create(name = 'My template', definition: FormDefinition = templateById('classic-newsletter')!.create()): Promise<TemplateRecord> {
  const res = await call(`${ADMIN}/templates`, { method: 'POST', body: { name, definition } });
  expect(res.status).toBe(201);
  return data(res);
}

describe('templates', () => {
  it('needs a merchant token', async () => {
    expect((await call(`${ADMIN}/templates`, { store: null })).status).toBe(401);
  });

  it('accepts a blank template of each type', async () => {
    await create('Blank newsletter', blankDefinition('newsletter'));
    await create('Blank notification', blankDefinition('notification'));
    await create('Blank spin to win', blankDefinition('spin'));
    await create('Blank multi-step', blankDefinition('multistep'));
    expect(await data(await call(`${ADMIN}/templates`))).toHaveLength(4);
  });

  it('is edited with a version check', async () => {
    const template = await create();
    const definition = structuredClone(template.definition);
    definition.design.style.background = '#abcdef';
    const body = { name: 'Renamed', definition, expectedVersion: 1 };
    const saved = await data(await call(`${ADMIN}/templates/${template.id}`, { method: 'PUT', body }));
    expect(saved).toMatchObject({ name: 'Renamed', version: 2 });
    expect(saved.definition.design.style.background).toBe('#abcdef');
    expect((await call(`${ADMIN}/templates/${template.id}`, { method: 'PUT', body })).status).toBe(409);
  });

  it('refuses a used name and an unsafe definition', async () => {
    await create();
    const again = await call(`${ADMIN}/templates`, { method: 'POST', body: { name: 'MY TEMPLATE', definition: blankDefinition('newsletter') } });
    expect((await errorOf(again)).code).toBe('name_taken');
    const bad = blankDefinition('newsletter');
    bad.design.style.imageUrl = 'javascript:alert(1)';
    expect((await call(`${ADMIN}/templates`, { method: 'POST', body: { name: 'Bad', definition: bad } })).status).toBe(422);
  });

  it('duplicates and deletes', async () => {
    const template = await create();
    const copy = await data(await call(`${ADMIN}/templates/${template.id}/duplicate`, { method: 'POST' }));
    expect(copy.name).toBe('My template (copy)');
    expect((await call(`${ADMIN}/templates/${template.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await data(await call(`${ADMIN}/templates`))).map((t: TemplateRecord) => t.id)).toEqual([copy.id]);
  });

  it('lists every template of the store, last changed first, for the admin to page through', async () => {
    const names = Array.from({ length: 12 }, (_, i) => `Template ${i + 1}`);
    for (const name of names) await create(name);
    const deleted = await create('Deleted');
    await call(`${ADMIN}/templates/${deleted.id}`, { method: 'DELETE' });
    const list: TemplateRecord[] = await data(await call(`${ADMIN}/templates`));
    expect(list).toHaveLength(12);
    expect(new Set(list.map((t) => t.name))).toEqual(new Set(names));
    const times = list.map((t) => t.updatedAt);
    expect(times).toEqual([...times].sort().reverse());
  });

  it('is a copy: editing or deleting it leaves the forms made from it alone', async () => {
    const template = await create();
    const definition = { ...template.definition, templateId: template.id };
    const form = await data(await call(`${ADMIN}/forms`, { method: 'POST', body: { name: 'From template', definition } }));
    await call(`${ADMIN}/templates/${template.id}`, { method: 'PUT', body: { name: 'X', definition: blankDefinition('newsletter'), expectedVersion: 1 } });
    await call(`${ADMIN}/templates/${template.id}`, { method: 'DELETE' });
    const kept = await data(await call(`${ADMIN}/forms/${form.id}`));
    expect(kept.definition).toEqual(definition);
    const [item] = await data(await call(`${ADMIN}/forms`));
    expect(item.background).toBe(definition.design.style.background);
  });

  it('never lets one store reach the templates of another', async () => {
    const template = await create();
    const body = { name: 'x', definition: template.definition, expectedVersion: 1 };
    const tries = [
      call(`${ADMIN}/templates/${template.id}`, { store: STORE_B }),
      call(`${ADMIN}/templates/${template.id}`, { store: STORE_B, method: 'PUT', body }),
      call(`${ADMIN}/templates/${template.id}`, { store: STORE_B, method: 'DELETE' }),
      call(`${ADMIN}/templates/${template.id}/duplicate`, { store: STORE_B, method: 'POST' }),
    ];
    for (const res of await Promise.all(tries)) expect(res.status).toBe(404);
    expect(await data(await call(`${ADMIN}/templates`, { store: STORE_B }))).toEqual([]);
  });
});
