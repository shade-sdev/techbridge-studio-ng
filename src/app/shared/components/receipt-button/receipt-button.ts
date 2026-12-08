import { Component, computed, inject, input, signal } from '@angular/core';
import { HttpClient, HttpResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ToastService } from '../../../core/services/toast.service';

/**
 * "Download receipt / invoice" — fetches the order's PDF with the signed-in session (the auth
 * interceptor adds the token, which a plain link can't) and saves it under the server's file name.
 */
@Component({
  selector: 'app-receipt-button',
  templateUrl: './receipt-button.html',
})
export class ReceiptButton {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(ToastService);

  /** e.g. /api/account/orders/:id/receipt or /api/admin/orders/:id/receipt */
  readonly url = input.required<string>();
  /** Paid orders get a receipt; unpaid ones an invoice (same document, different title). */
  readonly paid = input(false);
  readonly orderNumber = input('');

  protected readonly busy = signal(false);
  protected readonly label = computed(() => (this.paid() ? 'Download receipt' : 'Download invoice'));

  protected async download(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.http.get(this.url(), { responseType: 'blob', observe: 'response' }));
      saveBlob(res, `${this.paid() ? 'receipt' : 'invoice'}-${this.orderNumber() || 'order'}.pdf`);
    } catch {
      this.toast.show(`Couldn't download the ${this.paid() ? 'receipt' : 'invoice'}. Please try again.`, 'error');
    } finally {
      this.busy.set(false);
    }
  }
}

function saveBlob(res: HttpResponse<Blob>, fallbackName: string): void {
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const name = /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(res.body!);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser a moment to start the download before releasing the file.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
