import { Component, input } from '@angular/core';

export type PillTone = 'success' | 'warning' | 'error' | 'info' | 'neutral';

/** Small status label. Text always names the state, so colour is never the only signal. AA in both modes. */
@Component({
  selector: 'app-status-pill',
  host: {
    class: 'inline-flex items-center rounded-full px-2.5 py-0.5 text-label-md whitespace-nowrap',
    '[class.bg-success-container]': "tone() === 'success'",
    '[class.text-on-success-container]': "tone() === 'success'",
    '[class.bg-warning-container]': "tone() === 'warning'",
    '[class.text-on-warning-container]': "tone() === 'warning'",
    '[class.bg-error-container]': "tone() === 'error'",
    '[class.text-on-error-container]': "tone() === 'error'",
    '[class.bg-secondary-container]': "tone() === 'info'",
    '[class.text-on-secondary-container]': "tone() === 'info'",
    '[class.bg-surface-container-high]': "tone() === 'neutral'",
    '[class.text-on-surface]': "tone() === 'neutral'",
  },
  template: `<ng-content />`,
})
export class StatusPill {
  readonly tone = input<PillTone>('neutral');
}
