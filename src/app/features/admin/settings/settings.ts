import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';

interface Tab {
  path: string;
  label: string;
  icon: string;
  adminOnly?: boolean;
}

/** /admin/settings — tabs for company details, information pages and (admins only) backoffice users. */
@Component({
  selector: 'app-settings',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './settings.html',
  host: { class: 'flex flex-col gap-gutter-lg' },
})
export class Settings {
  private readonly auth = inject(AuthService);

  private readonly allTabs: readonly Tab[] = [
    { path: '/admin/settings/company', label: 'Company', icon: 'storefront' },
    { path: '/admin/settings/pages', label: 'Pages', icon: 'article' },
    { path: '/admin/settings/users', label: 'Users', icon: 'manage_accounts', adminOnly: true },
  ];
  protected readonly tabs = computed(() => this.allTabs.filter((t) => !t.adminOnly || this.auth.canEdit()));
}
