import { Component, inject } from '@angular/core';
import { ToastService, ToastType } from '../../../core/services/toast.service';

const ICONS: Record<ToastType, string> = { success: 'check_circle', error: 'error', info: 'info' };

/** Global toast stack. Announced politely to screen readers (errors assertively). */
@Component({
  selector: 'app-toast-outlet',
  template: `
    <div class="pointer-events-none fixed inset-x-4 bottom-24 z-50 flex flex-col items-end gap-gutter-sm sm:inset-x-auto sm:right-6 sm:bottom-6">
      @for (toast of toastSvc.toasts(); track toast.id) {
        <div
          [attr.role]="toast.type === 'error' ? 'alert' : 'status'"
          class="glass-panel pointer-events-auto flex w-full max-w-sm animate-surface-enter items-center gap-gutter-sm rounded-md px-gutter-md py-3 text-body-md text-on-surface"
        >
          <span
            class="material-symbols-outlined text-title-lg"
            [class.text-success]="toast.type === 'success'"
            [class.text-error]="toast.type === 'error'"
            [class.text-primary]="toast.type === 'info'"
            aria-hidden="true"
            >{{ icons[toast.type] }}</span
          >
          <p class="flex-1">{{ toast.message }}</p>
          <button
            type="button"
            class="focus-ring inline-flex size-8 items-center justify-center rounded-full text-on-surface-variant transition duration-state-change hover:bg-surface-container-high hover:text-on-surface"
            aria-label="Dismiss notification"
            (click)="toastSvc.dismiss(toast.id)"
          >
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">close</span>
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastOutlet {
  protected readonly toastSvc = inject(ToastService);
  protected readonly icons = ICONS;
}
