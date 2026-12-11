import { Component, computed, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { parseMarkdown, TextAlignment } from '../../models/markdown';

/**
 * Renders information-page text (the Markdown subset in shared/models/markdown.ts) with plain
 * bindings — never innerHTML — so page text can't add markup or scripts.
 */
@Component({
  selector: 'app-rich-text',
  imports: [RouterLink, NgTemplateOutlet],
  templateUrl: './rich-text.html',
  host: { class: 'flex flex-col gap-gutter-md text-body-lg text-on-surface' },
})
export class RichText {
  /** Markdown source, with placeholders already filled. */
  readonly source = input.required<string>();
  /** Level for `##` headings (`###` is one deeper). 2 on a page under its h1; deeper when embedded. */
  readonly headingLevel = input(2);

  protected readonly blocks = computed(() => parseMarkdown(this.source()));

  protected alignClass(align: TextAlignment | undefined): string {
    switch (align) {
      case 'center':
        return 'text-center';
      case 'right':
        return 'text-right';
      default:
        return align ? 'text-left' : '';
    }
  }
}
