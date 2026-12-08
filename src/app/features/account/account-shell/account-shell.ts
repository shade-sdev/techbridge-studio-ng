import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { CustomerAuthService } from '../../../core/services/customer-auth.service';
import { ToastService } from '../../../core/services/toast.service';

/** /account — the shopper's own area: greeting, section tabs and sign-out around the child page. */
@Component({
  selector: 'app-account-shell',
  imports: [RouterOutlet, RouterLink],
  templateUrl: './account-shell.html',
  host: { class: 'flex flex-col gap-gutter-lg' },
})
export class AccountShell {
  protected readonly auth = inject(CustomerAuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  /** "Orders" also covers an order's own page; "Profile & security" is its own section. */
  protected readonly section = computed(() => (this.url().startsWith('/account/profile') ? 'profile' : 'orders'));

  protected async signOut(): Promise<void> {
    this.auth.logout();
    this.toast.show("You're signed out.", 'success');
    await this.router.navigate(['/']);
  }
}
