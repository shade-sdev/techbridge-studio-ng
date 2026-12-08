import { Component, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { AdminPageSummary } from '../../../shared/models/site.models';
import { StatusPill } from '../../../shared/components/status-pill/status-pill';

/** /admin/settings/pages — information pages (privacy policy, terms…) linked from the store footer. */
@Component({
  selector: 'app-pages',
  imports: [RouterLink, DatePipe, StatusPill],
  templateUrl: './pages.html',
  host: { class: 'flex flex-col gap-gutter-lg' },
})
export class Pages {
  protected readonly auth = inject(AuthService);

  protected readonly list = httpResource<AdminPageSummary[]>(() => '/api/admin/pages');
  protected readonly rows = computed(() => (this.list.hasValue() ? this.list.value() : []));
  protected readonly drafts = computed(() => this.rows().filter((p) => !p.isPublished).length);
}
