import { Component, ElementRef, effect, input, model, output, viewChild } from '@angular/core';

let nextId = 0;

/**
 * Native modal <dialog> for confirming a consequential action. showModal() gives focus trapping,
 * Escape to close and an inert background for free; focus starts on the safe choice.
 */
@Component({
  selector: 'app-confirm-dialog',
  template: `
    <dialog
      #dialog
      [attr.aria-labelledby]="id + '-title'"
      [attr.aria-describedby]="id + '-message'"
      (close)="open.set(false)"
      class="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-outline-variant/60 bg-surface-container-lowest p-0 text-on-surface shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-sm"
    >
      <div class="flex flex-col gap-gutter-md p-gutter-lg">
        <h2 [id]="id + '-title'" class="font-headline text-title-lg text-heading">{{ title() }}</h2>
        <p [id]="id + '-message'" class="text-body-md text-on-surface-variant">{{ message() }}</p>
        <div class="flex flex-wrap justify-end gap-gutter-sm pt-gutter-sm">
          <button
            type="button"
            autofocus
            (click)="open.set(false)"
            class="focus-ring rounded-full border border-outline-variant px-gutter-lg py-2.5 text-label-lg text-heading transition duration-state-change hover:bg-surface-container-low"
          >
            {{ cancelLabel() }}
          </button>
          <button
            type="button"
            (click)="confirm()"
            class="focus-ring rounded-full px-gutter-lg py-2.5 text-label-lg transition duration-state-change"
            [class]="danger() ? 'bg-error text-on-error hover:bg-error/90' : 'bg-primary text-on-primary hover:bg-primary/90'"
          >
            {{ confirmLabel() }}
          </button>
        </div>
      </div>
    </dialog>
  `,
})
export class ConfirmDialog {
  readonly open = model(false);
  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly confirmLabel = input('Confirm');
  readonly cancelLabel = input('Keep as is');
  readonly danger = input(false);
  readonly confirmed = output<void>();

  protected readonly id = `confirm-${nextId++}`;
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => {
      const el = this.dialog().nativeElement;
      if (this.open() && !el.open) el.showModal();
      else if (!this.open() && el.open) el.close();
    });
  }

  protected confirm(): void {
    this.open.set(false);
    this.confirmed.emit();
  }
}
