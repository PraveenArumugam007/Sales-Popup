import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { answersText, type FormRecord, type SubmissionRow } from '@shared/forms/models/form.models';
import { FormPreviewComponent } from './form-preview.component';
import { FormsApiService } from './forms-api.service';
import { IconComponent } from './icon.component';
import { SkeletonComponent } from './skeleton.component';
import { UiService } from './ui.service';

const PAGE_SIZE = 25;

/** Read-only view of one form, with the emails it collected. */
@Component({
  selector: 'sp-form-details',
  imports: [DatePipe, RouterLink, FormPreviewComponent, IconComponent, SkeletonComponent],
  template: `
    <header class="page-head">
      <div>
        <a class="link back-link" routerLink="/forms"><sp-icon name="back" [size]="16" />Back to forms</a>
        @if (form() || failed()) {
          <h1>{{ form()?.name ?? 'Form' }}</h1>
        } @else {
          <h1><span class="visually-hidden">Form</span><i class="sk sk-title" aria-hidden="true"></i></h1>
        }
      </div>
    </header>
    @if (!form() && !failed()) {
      <sp-skeleton kind="details" label="Loading the form…" />
    }
    @if (form(); as f) {
      <sp-form-preview [definition]="f.definition" />
      @if (f.definition.type === 'newsletter') {
        <section class="card">
          <div class="card-head">
            <h2>Submissions ({{ total() }})</h2>
            <button type="button" [disabled]="!total() || exporting()" (click)="exportCsv(f)">Export CSV</button>
          </div>
          @if (rows().length) {
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Email</th>
                    <th>Name</th>
                    <th>Phone</th>
                    @if (shown().birthday) {
                      <th>Birthday</th>
                    }
                    @if (shown().answers) {
                      <th>Answers</th>
                    }
                    @if (shown().prize) {
                      <th>Prize</th>
                    }
                    <th>Consent</th>
                    @if (shown().sms) {
                      <th>SMS consent</th>
                    }
                    <th>Page</th>
                    <th>Device</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of rows(); track row.id) {
                    <tr>
                      <td>{{ row.email }}</td>
                      <td>{{ row.fields.firstName }} {{ row.fields.lastName }}</td>
                      <td>{{ row.fields.phone }}</td>
                      @if (shown().birthday) {
                        <td>{{ birthdayText(row.fields.birthday) }}</td>
                      }
                      @if (shown().answers) {
                        <td>{{ answersText(row.fields.answers) }}</td>
                      }
                      @if (shown().prize) {
                        <td>{{ row.fields.prize }}{{ row.fields.coupon ? ' (' + row.fields.coupon + ')' : '' }}</td>
                      }
                      <td [title]="row.consentText">{{ row.consent ? 'Yes' : 'No' }}</td>
                      @if (shown().sms) {
                        <td>{{ row.fields.smsConsent === 'yes' ? 'Yes' : 'No' }}</td>
                      }
                      <td>{{ row.pagePath }}</td>
                      <td>{{ row.device }}</td>
                      <td>{{ row.createdAt | date: 'medium' }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <div class="row">
              <button type="button" [disabled]="page() <= 1" (click)="open(page() - 1)">Previous</button>
              <span>Page {{ page() }} of {{ totalPages() }}</span>
              <button type="button" [disabled]="page() >= totalPages()" (click)="open(page() + 1)">Next</button>
            </div>
          } @else {
            <p class="empty">No submissions yet.</p>
          }
        </section>
      }
    }
  `,
})
export class FormDetailsComponent implements OnInit {
  readonly id = input.required<string>();

  private readonly api = inject(FormsApiService);
  private readonly ui = inject(UiService);
  protected readonly form = signal<FormRecord | null>(null);
  /** The form could not be loaded: no placeholder then (the error is shown). */
  protected readonly failed = signal(false);
  protected readonly rows = signal<SubmissionRow[]>([]);
  /** Columns for what only some forms collect: shown when a submission on this page has it. */
  protected readonly shown = computed(() => {
    const has = (key: keyof SubmissionRow['fields']) => this.rows().some((r) => !!r.fields[key]);
    return { birthday: has('birthday'), answers: has('answers'), prize: has('prize'), sms: has('smsConsent') };
  });
  protected readonly answersText = answersText;
  protected readonly total = signal(0);
  protected readonly totalPages = signal(0);
  protected readonly page = signal(1);
  protected readonly exporting = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      this.form.set(await this.api.get(this.id()));
      await this.open(1);
    } catch (error) {
      this.failed.set(true);
      this.ui.error(error);
    }
  }

  protected async open(page: number): Promise<void> {
    try {
      const result = await this.api.submissions(this.id(), page, PAGE_SIZE);
      this.rows.set(result.rows);
      this.total.set(result.total);
      this.totalPages.set(result.totalPages);
      this.page.set(page);
    } catch (error) {
      this.ui.error(error);
    }
  }

  protected async exportCsv(form: FormRecord): Promise<void> {
    this.exporting.set(true);
    try {
      const url = URL.createObjectURL(await this.api.csv(form.id));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${form.name.replace(/[^A-Za-z0-9 _-]/g, '').trim() || 'form'}-submissions.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      this.ui.error(error);
    } finally {
      this.exporting.set(false);
    }
  }

  /** "2 Apr" for a birthday without a year (sent as --MM-DD), else the date as sent. */
  protected birthdayText(value: string | undefined): string {
    const m = value && /^--(\d{2})-(\d{2})$/.exec(value);
    if (!m) return value ?? '';
    const month = new Date(Date.UTC(2000, Number(m[1]) - 1, 1)).toLocaleString('en', { month: 'short', timeZone: 'UTC' });
    return `${Number(m[2])} ${month}`;
  }
}
