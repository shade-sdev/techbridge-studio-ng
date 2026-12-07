import { Component, input } from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { TextField } from '../../../shared/components/text-field/text-field';
import { OptionModel } from './product-form.model';

export const MAX_OPTIONS = 10;
export const MAX_CHOICES = 20;

/** Choices a shopper picks on the product page (e.g. Warranty: 2 years / 5 years +$190). */
@Component({
  selector: 'app-product-options-field',
  imports: [TextField],
  templateUrl: './product-options-field.html',
  host: { class: 'flex flex-col gap-gutter-md' },
})
export class ProductOptionsField {
  readonly field = input.required<FieldTree<OptionModel[]>>();
  readonly disabled = input(false);

  protected readonly maxOptions = MAX_OPTIONS;
  protected readonly maxChoices = MAX_CHOICES;

  protected addOption(): void {
    this.field()().value.update((list) => [...list, { name: '', values: [{ label: '', delta: '' }, { label: '', delta: '' }] }]);
    this.field()().markAsDirty();
  }

  protected removeOption(index: number): void {
    this.field()().value.update((list) => list.filter((_, i) => i !== index));
    this.field()().markAsDirty();
  }

  protected addChoice(optionIndex: number): void {
    this.field()().value.update((list) =>
      list.map((o, i) => (i === optionIndex ? { ...o, values: [...o.values, { label: '', delta: '' }] } : o)),
    );
    this.field()().markAsDirty();
  }

  protected removeChoice(optionIndex: number, choiceIndex: number): void {
    this.field()().value.update((list) =>
      list.map((o, i) => (i === optionIndex ? { ...o, values: o.values.filter((_, j) => j !== choiceIndex) } : o)),
    );
    this.field()().markAsDirty();
  }
}
