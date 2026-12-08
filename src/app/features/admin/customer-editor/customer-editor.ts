import { Component, Injector, afterNextRender, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { FormField, FormRoot, disabled, form, maxLength, pattern, required, validate } from '@angular/forms/signals';
import { AdminApi, adminErrorMessage } from '../../../core/services/admin-api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import { AdminCustomer, AdminOrderSummary, Page } from '../../../shared/models/admin.models';
import { MIN_CUSTOMER_PASSWORD } from '../../../shared/models/account.models';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { TextField } from '../../../shared/components/text-field/text-field';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { Pager } from '../../../shared/components/pager/pager';
import { OrderTable } from '../order-table/order-table';

interface CustomerFormModel {
  name: string;
  email: string;
  phone: string;
  company: string;
  isBlocked: boolean;
  password: string;
  confirmPassword: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** /admin/customers/:id — a shopper's account, their orders, and (admins) edit, block or delete. */
@Component({
  selector: 'app-customer-editor',
  imports: [RouterLink, DatePipe, FormRoot, FormField, MoneyPipe, TextField, ConfirmDialog, Pager, OrderTable],
  templateUrl: './customer-editor.html',
  host: {
    class: 'flex flex-col gap-gutter-lg',
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class CustomerEditor implements HasUnsavedChanges {
  private readonly api = inject(AdminApi);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  protected readonly auth = inject(AuthService);

  /** Route param. */
  readonly id = input.required<string>();

  protected readonly customer = httpResource<AdminCustomer>(() => `/api/admin/customers/${this.id()}`);

  protected readonly ordersPage = signal(1);
  protected readonly orders = httpResource<Page<AdminOrderSummary>>(() => ({
    url: '/api/admin/orders',
    params: { customer: this.id(), page: this.ordersPage() },
  }));

  private readonly model = linkedSignal<CustomerFormModel>(() => {
    const c = this.customer.hasValue() ? this.customer.value() : null;
    return {
      name: c?.name ?? '',
      email: c?.email ?? '',
      phone: c?.phone ?? '',
      company: c?.company ?? '',
      isBlocked: c?.isBlocked ?? false,
      password: '',
      confirmPassword: '',
    };
  });

  protected readonly customerForm = form(
    this.model,
    (c) => {
      // Viewers can look but not change anything (the API refuses too).
      disabled(c, () => !this.auth.canEdit());
      required(c.name, { message: 'Enter their name' });
      maxLength(c.name, 120, { message: 'Keep the name under 120 characters' });
      required(c.email, { message: 'Enter their email address' });
      pattern(c.email, EMAIL_RE, { message: 'Enter a valid email address' });
      maxLength(c.email, 254, { message: 'Keep it under 254 characters' });
      maxLength(c.phone, 40, { message: 'Keep it under 40 characters' });
      maxLength(c.company, 120, { message: 'Keep it under 120 characters' });
      validate(c.password, (ctx) => {
        const v = ctx.value();
        if (!v) return undefined;
        if (v.length < MIN_CUSTOMER_PASSWORD) return { kind: 'minLength', message: `Use at least ${MIN_CUSTOMER_PASSWORD} characters` };
        return v.length > 200 ? { kind: 'maxLength', message: 'Keep it under 200 characters' } : undefined;
      });
      validate(c.confirmPassword, (ctx) =>
        ctx.value() !== this.model().password ? { kind: 'mismatch', message: "The passwords don't match" } : undefined,
      );
    },
    { submission: { action: async (f) => this.save(f().value()) } },
  );

  protected readonly passwordHint = `Leave blank to keep their password. At least ${MIN_CUSTOMER_PASSWORD} characters; share it with them privately.`;
  protected readonly serverError = signal('');
  protected readonly confirmOpen = signal(false);
  protected readonly deleting = signal(false);
  protected readonly name = computed(() => (this.customer.hasValue() ? this.customer.value().name : 'Customer'));

  hasUnsavedChanges(): boolean {
    return this.customerForm().dirty();
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  /** On a blocked submit, move focus to the first field with an error (WCAG 3.3.1). */
  protected focusFirstInvalid(formEl: HTMLFormElement): void {
    if (!this.customerForm().invalid()) return;
    afterNextRender(() => formEl.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), { injector: this.injector });
  }

  protected async remove(): Promise<void> {
    this.deleting.set(true);
    this.serverError.set('');
    try {
      await this.api.deleteCustomer(this.id());
      const name = this.name();
      this.customerForm().reset();
      this.toast.show(`Deleted ${name}'s account. Their orders are kept.`, 'success');
      await this.router.navigate(['/admin/customers'], { replaceUrl: true });
    } catch (err) {
      this.serverError.set(adminErrorMessage(err, "Couldn't delete the account. Please try again."));
    } finally {
      this.deleting.set(false);
    }
  }

  private async save(m: CustomerFormModel): Promise<undefined> {
    this.serverError.set('');
    try {
      const saved = await this.api.updateCustomer(this.id(), {
        name: m.name.trim(),
        email: m.email.trim(),
        phone: m.phone.trim(),
        company: m.company.trim(),
        isBlocked: m.isBlocked,
        password: m.password,
      });
      this.customer.set(saved);
      this.customerForm().reset();
      this.toast.show(`Saved ${saved.name}.`, 'success');
    } catch (err) {
      this.serverError.set(adminErrorMessage(err, "Couldn't save the account. Please try again."));
    }
    return undefined;
  }
}
