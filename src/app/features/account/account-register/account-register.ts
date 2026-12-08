import { Component, Injector, afterNextRender, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormRoot, email, form, maxLength, required, validate } from '@angular/forms/signals';
import { CustomerAuthService, safeReturnUrl } from '../../../core/services/customer-auth.service';
import { adminErrorMessage } from '../../../core/services/admin-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { MIN_CUSTOMER_PASSWORD } from '../../../shared/models/account.models';
import { TextField } from '../../../shared/components/text-field/text-field';

/** /account/register — create a shopper account. */
@Component({
  selector: 'app-account-register',
  imports: [RouterLink, FormRoot, TextField],
  templateUrl: './account-register.html',
  host: { class: 'flex flex-col items-center' },
})
export class AccountRegister {
  private readonly auth = inject(CustomerAuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);

  readonly returnUrl = input<string>();

  protected readonly serverError = signal('');
  protected readonly minPassword = MIN_CUSTOMER_PASSWORD;

  private readonly model = signal({ name: '', email: '', phone: '', company: '', password: '', confirmPassword: '' });
  protected readonly registerForm = form(
    this.model,
    (f) => {
      required(f.name, { message: 'Enter your name' });
      maxLength(f.name, 120, { message: 'Keep it under 120 characters' });
      required(f.email, { message: 'Enter your email address' });
      email(f.email, { message: 'Enter a valid email address' });
      maxLength(f.phone, 40, { message: 'Keep it under 40 characters' });
      maxLength(f.company, 120, { message: 'Keep it under 120 characters' });
      required(f.password, { message: 'Choose a password' });
      validate(f.password, (ctx) =>
        ctx.value() && ctx.value().length < MIN_CUSTOMER_PASSWORD
          ? { kind: 'minLength', message: `Use at least ${MIN_CUSTOMER_PASSWORD} characters` }
          : undefined,
      );
      validate(f.confirmPassword, (ctx) =>
        ctx.value() !== this.model().password ? { kind: 'mismatch', message: "The passwords don't match" } : undefined,
      );
    },
    {
      submission: {
        action: async (f) => {
          this.serverError.set('');
          const v = f().value();
          try {
            await this.auth.register({
              name: v.name.trim(),
              email: v.email.trim(),
              phone: v.phone.trim(),
              company: v.company.trim(),
              password: v.password,
            });
            this.toast.show(`Welcome, ${v.name.trim().split(/\s+/)[0]}! Your account is ready.`, 'success');
            await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()), { replaceUrl: true });
          } catch (err) {
            this.serverError.set(adminErrorMessage(err, "Couldn't create your account. Please try again."));
          }
          return undefined;
        },
      },
    },
  );

  /** On a blocked submit, move focus to the first field with an error (WCAG 3.3.1). */
  protected focusFirstInvalid(formEl: HTMLFormElement): void {
    if (!this.registerForm().invalid()) return;
    afterNextRender(() => formEl.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), { injector: this.injector });
  }
}
