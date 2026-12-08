import { Component, computed, input } from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';

let nextId = 0;

/**
 * Labelled Signal Forms text input with an accessible error message
 * (aria-invalid + aria-describedby, shown once the field is touched) and optional hint text.
 */
@Component({
  selector: 'app-text-field',
  imports: [FormField],
  host: { class: 'flex flex-col gap-gutter-sm' },
  template: `
    <label [for]="id" class="text-label-md text-heading" [class.sr-only]="hideLabel()">
      {{ label() }}
      @if (!required()) {
        <span class="text-on-surface-variant">(optional)</span>
      }
    </label>
    @if (multiline()) {
      <textarea
        [id]="id"
        [rows]="rows()"
        [formField]="field()"
        [attr.autocomplete]="autocomplete()"
        [attr.aria-invalid]="showError()"
        [attr.aria-describedby]="describedBy()"
        class="w-full rounded-md border border-outline-variant bg-surface-container-lowest/80 px-gutter-md py-3 text-body-md text-on-surface transition duration-state-change focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none aria-invalid:border-error disabled:opacity-70"
      ></textarea>
    } @else {
      <input
        [id]="id"
        [type]="type()"
        [formField]="field()"
        [attr.autocomplete]="autocomplete()"
        [attr.inputmode]="inputmode()"
        [attr.aria-invalid]="showError()"
        [attr.aria-describedby]="describedBy()"
        class="w-full rounded-md border border-outline-variant bg-surface-container-lowest/80 px-gutter-md py-3 text-body-md text-on-surface transition duration-state-change focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none aria-invalid:border-error disabled:opacity-70"
        [class.font-mono]="mono()"
      />
    }
    @if (hint()) {
      <p [id]="id + '-hint'" class="text-body-sm text-on-surface-variant">{{ hint() }}</p>
    }
    @if (showError()) {
      <p [id]="id + '-error'" class="text-body-sm text-error">{{ field()().errors()[0]?.message }}</p>
    }
  `,
})
export class TextField {
  readonly field = input.required<FieldTree<string>>();
  readonly label = input.required<string>();
  readonly type = input<'text' | 'email' | 'tel' | 'password'>('text');
  readonly autocomplete = input<string | null>(null);
  readonly inputmode = input<string | null>(null);
  readonly required = input(true);
  readonly multiline = input(false);
  readonly rows = input(3);
  readonly hint = input('');
  /** Keep the label for screen readers only (repeated rows where a column heading names the field). */
  readonly hideLabel = input(false);
  readonly mono = input(false);

  protected readonly id = `tf-${nextId++}`;
  protected readonly showError = computed(() => this.field()().touched() && this.field()().invalid());
  protected readonly describedBy = computed(
    () =>
      [this.hint() ? `${this.id}-hint` : '', this.showError() ? `${this.id}-error` : ''].filter(Boolean).join(' ') ||
      null,
  );
}
