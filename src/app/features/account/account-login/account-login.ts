import { Component, Injector, afterNextRender, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormRoot, email, form, required } from '@angular/forms/signals';
import { CustomerAuthService, safeReturnUrl } from '../../../core/services/customer-auth.service';
import { adminErrorMessage } from '../../../core/services/admin-api.service';
import { TextField } from '../../../shared/components/text-field/text-field';

/** /account/login — shopper sign-in. `returnUrl` brings them back (e.g. to checkout). */
@Component({
  selector: 'app-account-login',
  imports: [RouterLink, FormRoot, TextField],
  templateUrl: './account-login.html',
  host: { class: 'flex flex-col items-center' },
})
export class AccountLogin {
  private readonly auth = inject(CustomerAuthService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  readonly returnUrl = input<string>();

  protected readonly sessionExpired = !!this.router.currentNavigation()?.extras.state?.['sessionExpired'];
  protected readonly serverError = signal('');

  private readonly model = signal({ email: '', password: '' });
  protected readonly loginForm = form(
    this.model,
    (f) => {
      required(f.email, { message: 'Enter your email address' });
      email(f.email, { message: 'Enter a valid email address' });
      required(f.password, { message: 'Enter your password' });
    },
    {
      submission: {
        action: async (f) => {
          this.serverError.set('');
          const { email: mail, password } = f().value();
          try {
            await this.auth.login(mail.trim(), password);
            await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()), { replaceUrl: true });
          } catch (err) {
            this.serverError.set(adminErrorMessage(err, 'Something went wrong. Please try again.'));
          }
          return undefined;
        },
      },
    },
  );

  /** On a blocked submit, move focus to the first field with an error (WCAG 3.3.1). */
  protected focusFirstInvalid(formEl: HTMLFormElement): void {
    if (!this.loginForm().invalid()) return;
    afterNextRender(() => formEl.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), { injector: this.injector });
  }
}
