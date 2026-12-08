import { Component, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { AdminApi, adminErrorMessage } from '../../../core/services/admin-api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { STAFF_ROLE_LABELS, StaffMember } from '../../../shared/models/admin.models';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { StatusPill } from '../../../shared/components/status-pill/status-pill';

/** /admin/settings/users — backoffice accounts (admins only). */
@Component({
  selector: 'app-users',
  imports: [RouterLink, DatePipe, ConfirmDialog, StatusPill],
  templateUrl: './users.html',
  host: { class: 'flex flex-col gap-gutter-lg' },
})
export class Users {
  private readonly api = inject(AdminApi);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  protected readonly auth = inject(AuthService);

  protected readonly list = httpResource<StaffMember[]>(() => '/api/admin/staff');
  protected readonly rows = computed(() => (this.list.hasValue() ? this.list.value() : []));
  protected readonly roleLabels = STAFF_ROLE_LABELS;
  protected readonly meId = computed(() => this.auth.user()?.id);

  protected readonly deleting = signal<StaffMember | null>(null);
  protected readonly confirmOpen = signal(false);
  protected readonly busy = signal(false);

  protected askDelete(member: StaffMember): void {
    this.deleting.set(member);
    this.confirmOpen.set(true);
  }

  protected async remove(): Promise<void> {
    const member = this.deleting();
    if (!member || this.busy()) return;
    this.busy.set(true);
    try {
      await this.api.deleteStaff(member.id);
      this.list.set(this.rows().filter((r) => r.id !== member.id));
      this.toast.show(`Deleted ${member.name}'s account.`, 'success');
      // The row (and its button) is gone: keep focus on the page instead of letting it drop to <body>.
      afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('#add-user')?.focus(), { injector: this.injector });
    } catch (err) {
      this.toast.show(adminErrorMessage(err, "Couldn't delete the account."), 'error');
    } finally {
      this.busy.set(false);
      this.deleting.set(null);
    }
  }
}
