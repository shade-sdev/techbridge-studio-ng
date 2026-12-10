import { Component, Injector, afterNextRender, computed, inject, linkedSignal, signal } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { FormField, FormRoot, email, form, maxLength, pattern, required, validate } from '@angular/forms/signals';
import { AdminApi, adminErrorMessage } from '../../../core/services/admin-api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import { CompanySettings as Settings, OrderNumberSequence } from '../../../shared/models/site.models';
import { TextField } from '../../../shared/components/text-field/text-field';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';

const EMPTY: Settings = {
  storeName: '',
  businessAddress: '',
  businessEmail: '',
  businessPhone: '',
  businessWebsite: '',
  supportEmail: '',
  gstNumber: '',
  qstNumber: '',
  paymentInstructions: '',
  privacyOfficerName: '',
  privacyOfficerEmail: '',
};

interface OrderNumberForm {
  nextNumber: string;
}

/** /admin/settings/company — business details shown on receipts, invoices and the storefront. */
@Component({
  selector: 'app-company-settings',
  imports: [FormField, FormRoot, TextField, ConfirmDialog],
  templateUrl: './company-settings.html',
  host: {
    class: 'flex flex-col gap-gutter-lg',
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class CompanySettings implements HasUnsavedChanges {
  private readonly api = inject(AdminApi);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly auth = inject(AuthService);

  protected readonly readOnly = computed(() => !this.auth.canEdit());
  protected readonly settings = httpResource<Settings>(() => '/api/admin/settings');
  protected readonly orderNumberSequence = httpResource<OrderNumberSequence>(() => '/api/admin/settings/order-number');
  private readonly orderNumberModel = linkedSignal<OrderNumberForm>(() => ({
    nextNumber: this.orderNumberSequence.hasValue() ? String(this.orderNumberSequence.value().nextNumber) : '',
  }));
  protected readonly orderNumberConfirmOpen = signal(false);
  protected readonly orderNumberSaving = signal(false);
  protected readonly orderNumberError = signal('');
  private readonly requestedNextNumber = signal<number | null>(null);

  private readonly model = linkedSignal<Settings>(() => (this.settings.hasValue() ? { ...this.settings.value() } : { ...EMPTY }));

  protected readonly settingsForm = form(
    this.model,
    (s) => {
      required(s.storeName, { message: 'Enter the business name' });
      maxLength(s.storeName, 80, { message: 'Keep the name under 80 characters' });
      maxLength(s.businessAddress, 300, { message: 'Keep the address under 300 characters' });
      email(s.businessEmail, { message: 'Enter a valid email address' });
      email(s.supportEmail, { message: 'Enter a valid email address' });
      pattern(s.businessPhone, /^[0-9+().\-\s]{7,25}$/, { message: 'Enter a valid phone number' });
      pattern(s.businessWebsite, /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i, {
        message: 'Enter a website like techbridge.studio',
      });
      pattern(s.gstNumber, /^\d{9}\s?RT\s?\d{4}$/i, { message: 'Use the format 123456789 RT 0001' });
      pattern(s.qstNumber, /^\d{10}\s?TQ\s?\d{4}$/i, { message: 'Use the format 1234567890 TQ 0001' });
      maxLength(s.paymentInstructions, 1000, { message: 'Keep the instructions under 1,000 characters' });
      maxLength(s.privacyOfficerName, 80, { message: 'Keep the name under 80 characters' });
      email(s.privacyOfficerEmail, { message: 'Enter a valid email address' });
    },
    { submission: { action: async (f) => this.save(f().value()) } },
  );

  protected readonly orderNumberForm = form(
    this.orderNumberModel,
    (s) => {
      required(s.nextNumber, { message: 'Enter the next order number' });
      pattern(s.nextNumber, /^[1-9]\d{0,9}$/, { message: 'Enter a positive whole number' });
      validate(s.nextNumber, (ctx) =>
        Number(ctx.value()) > 2_147_483_647
          ? { kind: 'range', message: 'The number must be 2,147,483,647 or lower' }
          : undefined,
      );
    },
    {
      submission: {
        action: async (f) => {
          this.requestedNextNumber.set(Number(f().value().nextNumber));
          this.orderNumberConfirmOpen.set(true);
          return undefined;
        },
      },
    },
  );

  /** Live receipt-header preview, following unsaved edits. */
  protected readonly preview = computed(() => {
    const m = this.model();
    return {
      name: m.storeName.trim() || 'Business name',
      addressLines: m.businessAddress.split('\n').map((l) => l.trim()).filter(Boolean),
      contact: [m.businessEmail || m.supportEmail, m.businessPhone, m.businessWebsite].map((v) => v.trim()).filter(Boolean),
      gst: m.gstNumber.trim(),
      qst: m.qstNumber.trim(),
    };
  });

  protected readonly serverError = signal('');

  hasUnsavedChanges(): boolean {
    return !this.readOnly() && (this.settingsForm().dirty() || this.orderNumberForm().dirty());
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  protected readonly proposedOrderNumber = computed(() => {
    const year = this.orderNumberSequence.hasValue() ? this.orderNumberSequence.value().year : '';
    const next = this.requestedNextNumber();
    return next === null ? '' : `BRN-18750-${year}-${String(next).padStart(4, '0')}`;
  });

  protected async setNextOrderNumber(): Promise<void> {
    const next = this.requestedNextNumber();
    if (next === null || this.readOnly() || this.orderNumberSaving()) return;
    this.orderNumberSaving.set(true);
    this.orderNumberError.set('');
    try {
      const sequence = await this.api.setNextOrderNumber(next);
      this.orderNumberSequence.set(sequence);
      this.orderNumberForm().reset();
      this.toast.show(`Next order number set to BRN-18750-${sequence.year}-${String(sequence.nextNumber).padStart(4, '0')}.`, 'success');
    } catch (err) {
      this.orderNumberError.set(adminErrorMessage(err, "Couldn't update the order number counter. Please try again."));
    } finally {
      this.orderNumberSaving.set(false);
      this.requestedNextNumber.set(null);
    }
  }

  /** On a blocked submit, move focus to the first field with an error (WCAG 3.3.1). */
  protected focusFirstInvalid(formEl: HTMLFormElement): void {
    if (!this.settingsForm().invalid()) return;
    afterNextRender(() => formEl.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), { injector: this.injector });
  }

  protected focusOrderNumberInvalid(formEl: HTMLFormElement): void {
    if (!this.orderNumberForm().invalid()) return;
    afterNextRender(() => formEl.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), { injector: this.injector });
  }

  private async save(m: Settings): Promise<undefined> {
    if (this.readOnly()) return undefined;
    this.serverError.set('');
    try {
      const trimmed = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.trim()])) as unknown as Settings;
      const saved = await this.api.saveCompanySettings(trimmed);
      this.settings.set(saved);
      this.settingsForm().reset();
      this.toast.show('Saved company details.', 'success');
    } catch (err) {
      this.serverError.set(adminErrorMessage(err, "Couldn't save the company details. Please try again."));
    }
    return undefined;
  }
}
