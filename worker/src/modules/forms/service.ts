/** Business rules for merchants and shoppers. */

import type {
  Analytics,
  FormDefinition,
  FormListPage,
  FormRecord,
  StorefrontDesign,
  StorefrontRules,
  SubmissionInput,
  SubmissionResult,
  SubmissionRow,
} from '@shared/forms/models/form.models';
import {
  EMAIL_PLACEHOLDER,
  answersText,
  chanceTotal,
  channelOf,
  openSlices,
  pickSlice,
  forShoppers,
  requiredMessage,
  resultPage,
  type ConsentBlock,
  type Prize,
  type WheelBlock,
} from '@shared/forms/models/form.models';
import { DEFAULT_LIMITS, type Limits } from '../../config/environment';
import { ApiError, ConflictError, NotFoundError, ValidationError } from '../../shared/errors';
import type { FormsRepository, ListFilter, Range } from './repository';


/** The prize a stored submission won; null when it was made before the form had a wheel. */
function prizeOf(fields: Record<string, string>): Prize | null {
  if (!fields['prize'] || fields['slice'] === undefined) return null;
  return { slice: Number(fields['slice']), text: fields['prize'], coupon: fields['coupon'] ?? '' };
}

export class FormsService {
  constructor(
    private readonly repo: FormsRepository,
    private readonly limits: Pick<Limits, 'storefrontFormsLimit' | 'csvPageSize'> = DEFAULT_LIMITS,
    private readonly now: () => Date = () => new Date(),
    /** 0 up to (not including) 100, for the wheel. Unpredictable to shoppers. */
    private readonly roll: () => number = () => (crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * 100,
  ) {}

  // ---- merchant ----

  /** One page of the forms list, and how many forms are in each status tab. Tabs compare dates with now. */
  async list(storeId: string, filter: Omit<ListFilter, 'now'>): Promise<FormListPage> {
    const now = this.now().toISOString();
    const [{ rows, total, page }, counts] = await Promise.all([this.repo.list(storeId, { ...filter, now }), this.repo.counts(storeId, now)]);
    return { rows, page, pageSize: filter.pageSize, total, totalPages: Math.ceil(total / filter.pageSize), counts };
  }

  async analytics(storeId: string, current: Range, compare: Range | null): Promise<Analytics> {
    return {
      current: await this.repo.totals(storeId, current),
      compare: compare ? await this.repo.totals(storeId, compare) : null,
    };
  }

  async get(storeId: string, id: string): Promise<FormRecord> {
    const form = await this.repo.find(storeId, id);
    if (!form) throw new NotFoundError('That form was not found.');
    return form;
  }

  async create(storeId: string, name: string, definition: FormDefinition): Promise<FormRecord> {
    const id = crypto.randomUUID();
    await this.unique(storeId, name, () => this.repo.insert(storeId, { id, name, definition, now: this.iso() }));
    return this.get(storeId, id);
  }

  async update(
    storeId: string,
    id: string,
    input: { name: string; definition: FormDefinition; expectedVersion: number },
  ): Promise<FormRecord> {
    await this.get(storeId, id);
    const saved = await this.unique(storeId, input.name, () => this.repo.update(storeId, id, { ...input, now: this.iso() }), id);
    if (!saved) throw new ConflictError('This form was changed somewhere else. Reload it and try again.');
    return this.get(storeId, id);
  }

  async setEnabled(storeId: string, id: string, enabled: boolean): Promise<FormRecord> {
    if (!(await this.repo.setEnabled(storeId, id, enabled, this.iso()))) throw new NotFoundError('That form was not found.');
    return this.get(storeId, id);
  }

  /** The copy is disabled. */
  async duplicate(storeId: string, id: string): Promise<FormRecord> {
    const source = await this.get(storeId, id);
    const base = source.name.slice(0, 85);
    for (let n = 1; n <= 50; n++) {
      const name = n === 1 ? `${base} (copy)` : `${base} (copy ${n})`;
      if (!(await this.repo.nameTaken(storeId, name))) return this.create(storeId, name, source.definition);
    }
    throw new ConflictError('Too many copies of this form exist. Rename one first.');
  }

  async remove(storeId: string, ids: readonly string[]): Promise<number> {
    const removed = await this.repo.remove(storeId, [...new Set(ids)], this.iso());
    if (!removed) throw new NotFoundError('That form was not found.');
    return removed;
  }

  async submissions(storeId: string, id: string, page: number, pageSize: number): Promise<{ rows: SubmissionRow[]; total: number }> {
    await this.get(storeId, id);
    return {
      rows: await this.repo.submissions(storeId, id, pageSize, (page - 1) * pageSize),
      total: await this.repo.submissionCount(id),
    };
  }

  /** How many shoppers won each coupon code of the form's wheel (for its winners limits). */
  async couponWins(storeId: string, id: string): Promise<Record<string, number>> {
    await this.get(storeId, id);
    return Object.fromEntries(await this.repo.couponWins(id));
  }

  async csv(storeId: string, id: string): Promise<string> {
    await this.get(storeId, id);
    const lines = ['Email,First name,Last name,Phone,Birthday,Answers,Prize,Coupon,Marketing consent,Consent text,SMS consent,Page,Device,Submitted at'];
    const page = this.limits.csvPageSize;
    for (let offset = 0; ; offset += page) {
      const rows = await this.repo.submissions(storeId, id, page, offset);
      for (const r of rows) {
        const cells = [
          r.email,
          r.fields.firstName,
          r.fields.lastName,
          r.fields.phone,
          r.fields.birthday,
          answersText(r.fields.answers),
          r.fields.prize,
          r.fields.coupon,
          r.consent ? 'yes' : 'no',
          r.consentText,
          r.fields.smsConsent ? 'yes' : '',
          r.pagePath,
          r.device,
          r.createdAt,
        ];
        lines.push(cells.map(csvCell).join(','));
      }
      if (rows.length < page) return lines.join('\r\n') + '\r\n';
    }
  }

  // ---- shopper ----

  async rules(storeId: string): Promise<StorefrontRules> {
    const now = this.now();
    const open: FormRecord[] = [];
    for (const form of await this.repo.enabled(storeId, this.limits.storefrontFormsLimit)) {
      const { endAt } = form.definition.trigger;
      if (endAt && Date.parse(endAt) <= now.getTime()) continue;
      const limit = form.definition.settings.submissionLimit;
      if (limit !== null && (await this.repo.submissionCount(form.id)) >= limit) continue;
      // A wheel whose coupons have all reached their winners limit pauses itself: nothing left to win.
      const wheel = form.definition.design.subscribe.find((b): b is WheelBlock => b.kind === 'wheel');
      if (wheel?.slices.some((s) => s.maxWins !== undefined) && !openSlices(wheel.slices, await this.repo.couponWins(form.id))) continue;
      open.push(form);
    }
    return {
      serverTime: now.toISOString(),
      forms: open.map((f) => ({
        id: f.id,
        version: f.version,
        type: f.definition.type,
        createdAt: f.createdAt,
        trigger: f.definition.trigger,
      })),
    };
  }

  async design(storeId: string, id: string): Promise<StorefrontDesign> {
    const form = await this.live(storeId, id);
    const { style, subscribe } = form.definition.design;
    // The server picks the wheel's slice: coupon codes and chances stay here, as do the store's discount ids.
    const shown = subscribe.map(forShoppers);
    return { id: form.id, version: form.version, type: form.definition.type, style, subscribe: shown };
  }

  async view(storeId: string, id: string): Promise<void> {
    const form = await this.live(storeId, id);
    await this.repo.addView(storeId, form.id, this.iso().slice(0, 10));
  }

  async submit(storeId: string, id: string, input: SubmissionInput): Promise<SubmissionResult> {
    const form = await this.live(storeId, id);
    const { design, settings, type } = form.definition;
    if (type !== 'newsletter') throw new NotFoundError('That form does not collect submissions.');
    // People never see this field, so whatever fills it in is a bot. It gets no coupon and is not stored.
    if (input.website) {
      throw new ValidationError([{ path: 'fields', code: 'invalid', message: 'The form could not be submitted.' }]);
    }
    const result: SubmissionResult = {
      afterSubmit: settings.afterSubmit,
      redirectUrl: settings.afterSubmit === 'redirect' ? settings.redirectUrl : '',
      thankYou: settings.afterSubmit === 'success' ? design.thankYou.map(forShoppers) : [],
      thankYouBackground: design.thankYouBackground ?? null,
      confetti: design.confetti,
    };

    const wheel = design.subscribe.find((b): b is WheelBlock => b.kind === 'wheel');
    // The winning or losing page of a wheel, with the reward and its coupon filled in.
    const answer = (prize: Prize | null): SubmissionResult => {
      if (settings.afterSubmit !== 'success') return prize ? { ...result, prize } : result;
      const page = resultPage(design, prize);
      return { ...result, ...(prize ? { prize } : {}), thankYou: page.blocks.map(forShoppers), thankYouBackground: page.background };
    };

    // A retry of an accepted submission gets the same answer (the thank-you page, and the same prize), and is not
    // counted again.
    const earlier = await this.repo.submissionFields(form.id, input.submissionId);
    if (earlier) return answer(wheel ? prizeOf(earlier) : null);

    const fields: Record<string, string> = {};
    for (const block of design.subscribe) {
      if (block.kind !== 'input') continue;
      const value = input.fields[block.field]?.trim() ?? '';
      if (block.required && !value) {
        throw new ValidationError([{ path: `fields.${block.field}`, code: 'required', message: requiredMessage(block) }]);
      }
      if (value) fields[block.field] = value;
    }
    // The questions: only options the form offers; one for radio buttons and a dropdown.
    const answers: [string, string][] = [];
    for (const block of design.subscribe) {
      if (block.kind !== 'choice') continue;
      let chosen = [...new Set(input.answers?.[block.id] ?? [])].filter((o) => block.options.includes(o));
      if (block.control !== 'checkbox') chosen = chosen.slice(0, 1);
      if (block.required && !chosen.length) {
        throw new ValidationError([{ path: `answers.${block.id}`, code: 'required', message: `${block.label} is required.` }]);
      }
      if (chosen.length) answers.push([block.label, chosen.join(', ')]);
    }
    if (answers.length) fields['answers'] = JSON.stringify(answers);
    const consent = design.subscribe.find((b): b is ConsentBlock => b.kind === 'consent' && channelOf(b) === 'email');
    if (consent?.required && !input.consent) {
      throw new ValidationError([{ path: 'consent', code: 'required', message: 'Please accept to continue.' }]);
    }
    // SMS consent is kept on its own, and only when the form asks for it.
    const sms = design.subscribe.find((b): b is ConsentBlock => b.kind === 'consent' && channelOf(b) === 'sms');
    if (sms?.required && !input.smsConsent) {
      throw new ValidationError([{ path: 'smsConsent', code: 'required', message: 'Please accept to continue.' }]);
    }
    if (sms && input.smsConsent) fields['smsConsent'] = 'yes';
    const email = fields['email'];
    // One spin per email: an email that already spun this wheel (another browser, the storage cleared) is shown its
    // earlier prize again, and nothing new is stored.
    if (wheel && settings.oneSpinPerEmail !== false && email) {
      const before = await this.repo.firstSubmissionByEmail(storeId, form.id, email);
      const earlierPrize = before && prizeOf(before);
      if (earlierPrize) return answer(earlierPrize);
    }
    if (settings.blockExisting && (await this.repo.emailKnown(storeId, email))) {
      // `{{customer_email}}` in the merchant's message is the email the shopper typed (shown as text, never markup).
      const message = (settings.existingMessage || 'This email has already been used.').replaceAll(EMAIL_PLACEHOLDER, email);
      throw new ApiError(409, 'already_submitted', message);
    }

    // Winners so far by coupon, only when a slice has a winners limit.
    let wins = wheel?.slices.some((s) => s.maxWins !== undefined) ? await this.repo.couponWins(form.id) : new Map<string, number>();
    // A coupon can run out between the count and the insert (another shopper won it): the spin is picked again
    // without it. Each retry closes one coupon, so there are at most as many as slices.
    for (let attempt = 0; ; attempt++) {
      let prize: Prize | null = null;
      let couponLimit: { coupon: string; maxWins: number } | undefined;
      const stored: Record<string, string> = { ...fields };
      if (wheel) {
        const open = openSlices(wheel.slices, wins);
        if (!open) throw new ApiError(409, 'prizes_gone', 'Sorry, all the prizes have been won.');
        const slice = pickSlice(open, (this.roll() * chanceTotal(open)) / 100);
        const won = wheel.slices[slice];
        prize = { slice, text: won.text, coupon: won.coupon };
        stored['prize'] = won.text;
        stored['slice'] = String(slice);
        if (won.coupon) stored['coupon'] = won.coupon;
        if (won.coupon && won.maxWins !== undefined) couponLimit = { coupon: won.coupon, maxWins: won.maxWins };
      }
      const added = await this.repo.addSubmission({
        id: crypto.randomUUID(),
        storeId,
        formId: form.id,
        formVersion: form.version,
        clientId: input.submissionId,
        email,
        fields: stored,
        // No checkbox on the form means no marketing consent was given.
        consent: !!consent && input.consent,
        consentText: consent && input.consent ? consent.label : '',
        pagePath: input.pagePath,
        device: input.device,
        now: this.iso(),
        limit: settings.submissionLimit,
        couponLimit,
      });
      if (added) return answer(prize);
      // The same submission, accepted a moment ago by another request: its answer, not a second prize.
      const other = await this.repo.submissionFields(form.id, input.submissionId);
      if (other) return answer(wheel ? prizeOf(other) : null);
      if (couponLimit && attempt < (wheel?.slices.length ?? 0)) {
        wins = new Map(wins).set(couponLimit.coupon, couponLimit.maxWins);
        continue;
      }
      throw new ApiError(409, 'limit_reached', 'This form is no longer accepting submissions.');
    }
  }

  /** A form shoppers may use right now: enabled and inside its schedule. */
  private async live(storeId: string, id: string): Promise<FormRecord> {
    const form = await this.get(storeId, id);
    const { startAt, endAt } = form.definition.trigger;
    const now = this.now().getTime();
    if (!form.enabled || (startAt && Date.parse(startAt) > now) || (endAt && Date.parse(endAt) <= now)) {
      throw new NotFoundError('That form was not found.');
    }
    return form;
  }

  /** A friendly answer for a used name; the unique index still decides when two requests race. */
  private async unique<T>(storeId: string, name: string, write: () => Promise<T>, exceptId?: string): Promise<T> {
    const taken = () => new ApiError(409, 'name_taken', `A form named "${name}" already exists.`);
    if (await this.repo.nameTaken(storeId, name, exceptId)) throw taken();
    try {
      return await write();
    } catch (error) {
      if (/UNIQUE constraint failed/i.test(String(error))) throw taken();
      throw error;
    }
  }

  private iso(): string {
    return this.now().toISOString();
  }
}

/** Quotes a cell. A leading = + - @ would run as a formula in a spreadsheet, so it is made plain text. */
export function csvCell(value: string | undefined): string {
  let v = value ?? '';
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
