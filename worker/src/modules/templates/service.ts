import type { FormDefinition, TemplateRecord } from '@shared/forms/models/form.models';
import { ApiError, ConflictError, NotFoundError } from '../../shared/errors';
import { DEFAULT_LIMITS } from '../../config/environment';
import type { TemplatesRepository } from './repository';

export class TemplatesService {
  constructor(
    private readonly repo: TemplatesRepository,
    /** `MAX_TEMPLATES`. */
    private readonly maxTemplates = DEFAULT_LIMITS.maxTemplates,
  ) {}

  list(storeId: string): Promise<TemplateRecord[]> {
    return this.repo.list(storeId);
  }

  async get(storeId: string, id: string): Promise<TemplateRecord> {
    const template = await this.repo.find(storeId, id);
    if (!template) throw new NotFoundError('That template was not found.');
    return template;
  }

  async create(storeId: string, name: string, definition: FormDefinition): Promise<TemplateRecord> {
    if ((await this.repo.count(storeId)) >= this.maxTemplates) {
      throw new ApiError(409, 'too_many_templates', `A store can have ${this.maxTemplates} templates. Delete one first.`);
    }
    const id = crypto.randomUUID();
    await this.unique(storeId, name, () => this.repo.insert(storeId, { id, name, definition, now: iso() }));
    return this.get(storeId, id);
  }

  async update(
    storeId: string,
    id: string,
    input: { name: string; definition: FormDefinition; expectedVersion: number },
  ): Promise<TemplateRecord> {
    await this.get(storeId, id);
    const saved = await this.unique(storeId, input.name, () => this.repo.update(storeId, id, { ...input, now: iso() }), id);
    if (!saved) throw new ConflictError('This template was changed somewhere else. Reload it and try again.');
    return this.get(storeId, id);
  }

  async duplicate(storeId: string, id: string): Promise<TemplateRecord> {
    const source = await this.get(storeId, id);
    const base = source.name.slice(0, 85);
    for (let n = 1; n <= 50; n++) {
      const name = n === 1 ? `${base} (copy)` : `${base} (copy ${n})`;
      if (!(await this.repo.nameTaken(storeId, name))) return this.create(storeId, name, source.definition);
    }
    throw new ConflictError('Too many copies of this template exist. Rename one first.');
  }

  async remove(storeId: string, id: string): Promise<void> {
    if (!(await this.repo.remove(storeId, id, iso()))) throw new NotFoundError('That template was not found.');
  }

  private async unique<T>(storeId: string, name: string, write: () => Promise<T>, exceptId?: string): Promise<T> {
    const taken = () => new ApiError(409, 'name_taken', `A template named "${name}" already exists.`);
    if (await this.repo.nameTaken(storeId, name, exceptId)) throw taken();
    try {
      return await write();
    } catch (error) {
      if (/UNIQUE constraint failed/i.test(String(error))) throw taken();
      throw error;
    }
  }
}

const iso = () => new Date().toISOString();
