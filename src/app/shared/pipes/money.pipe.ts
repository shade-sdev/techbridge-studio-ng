import { Pipe, PipeTransform } from '@angular/core';

export const STORE_CURRENCY = 'CAD';

const whole = new Intl.NumberFormat('en-CA', { style: 'currency', currency: STORE_CURRENCY, maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('en-CA', { style: 'currency', currency: STORE_CURRENCY, minimumFractionDigits: 2 });

/** Integer cents → "$2,499" (whole dollars) or "$349.50" — Canadian dollars, en-CA formatting (design system: Voice & Content). */
export function formatMoney(amountCents: number): string {
  return amountCents % 100 === 0 ? whole.format(amountCents / 100) : cents.format(amountCents / 100);
}

@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(amountCents: number | null | undefined): string {
    return amountCents == null ? '' : formatMoney(amountCents);
  }
}
