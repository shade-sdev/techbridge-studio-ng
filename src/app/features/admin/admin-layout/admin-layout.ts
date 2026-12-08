import { SkipLink } from '../../../shared/components/skip-link/skip-link';
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { BrandMark } from '../../../shared/components/brand-mark/brand-mark';
import { GlassBackdrop } from '../../../shared/components/glass-backdrop/glass-backdrop';

interface NavItem {
  path: string;
  label: string;
  icon: string;
  exact: boolean;
  adminOnly?: boolean;
}

@Component({
  selector: 'app-admin-layout',
  imports: [SkipLink, RouterOutlet, RouterLink, RouterLinkActive, BrandMark, GlassBackdrop],
  templateUrl: './admin-layout.html',
})
export class AdminLayout {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly allNav: readonly NavItem[] = [
    { path: '/admin', label: 'Overview', icon: 'dashboard', exact: true },
    { path: '/admin/orders', label: 'Orders', icon: 'receipt_long', exact: false },
    { path: '/admin/inventory', label: 'Inventory', icon: 'inventory_2', exact: false },
    { path: '/admin/categories', label: 'Categories', icon: 'category', exact: false },
    { path: '/admin/customers', label: 'Customers', icon: 'groups', exact: false },
    { path: '/admin/users', label: 'Users', icon: 'manage_accounts', exact: false, adminOnly: true },
  ];
  protected readonly nav = computed(() => this.allNav.filter((i) => !i.adminOnly || this.auth.canEdit()));

  constructor() {
    // Pick up role or name changes made by another admin since this session signed in.
    this.auth.refresh();
  }

  /** Page heading for the top bar — the deepest route's `title`. */
  private readonly routeTitle = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.deepestTitle()),
    ),
    { initialValue: this.deepestTitle() },
  );
  protected readonly heading = computed(() => this.routeTitle() ?? 'Backoffice');

  protected logout(): void {
    this.auth.logout();
  }

  private deepestTitle(): string | undefined {
    let r = this.route.snapshot;
    while (r.firstChild) r = r.firstChild;
    return r.title;
  }
}
