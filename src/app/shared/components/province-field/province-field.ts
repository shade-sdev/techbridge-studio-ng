import { Component, computed, input } from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';
import { PROVINCES } from '../../models/canada';

let nextId = 0;

/** Province / territory picker bound to a Signal Forms field holding the two-letter code. Matches TextField. */
@Component({
  selector: 'app-province-field',
  imports: [FormField],
  host: { class: 'flex flex-col gap-gutter-sm' },
  template: `
    <label [for]="id" class="text-label-md text-heading">{{ label() }}</label>
    <select
      [id]="id"
      [formField]="field()"
      [attr.autocomplete]="autocomplete()"
      [attr.aria-invalid]="showError()"
      [attr.aria-describedby]="showError() ? id + '-error' : null"
      class="w-full rounded-md border border-outline-variant bg-surface-container-lowest/80 px-gutter-md py-3 text-body-md text-on-surface transition duration-state-change focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none aria-invalid:border-error disabled:opacity-70"
    >
      <option value="">Choose…</option>
      @for (p of provinces; track p.code) {
        <option [value]="p.code">{{ p.name }}</option>
      }
    </select>
    @if (showError()) {
      <p [id]="id + '-error'" class="text-body-sm text-error">{{ field()().errors()[0]?.message }}</p>
    }
  `,
})
export class ProvinceField {
  readonly field = input.required<FieldTree<string>>();
  readonly label = input('Province / territory');
  readonly autocomplete = input<string | null>('address-level1');

  protected readonly provinces = PROVINCES;
  protected readonly id = `pf-${nextId++}`;
  protected readonly showError = computed(() => this.field()().touched() && this.field()().invalid());
}
