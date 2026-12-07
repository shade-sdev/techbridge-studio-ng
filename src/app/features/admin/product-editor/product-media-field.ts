import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { UploadService } from '../../../core/services/upload.service';
import { adminErrorMessage } from '../../../core/services/admin-api.service';
import { ProductImage } from '../../../shared/models/catalog.models';
import { ProductVisual } from '../../../shared/components/product-visual/product-visual';
import { TextField } from '../../../shared/components/text-field/text-field';

export const MAX_IMAGES = 10;

/** Product photos: upload (pick or drop), describe, reorder, remove. The first image is the cover. */
@Component({
  selector: 'app-product-media-field',
  imports: [ProductVisual, TextField],
  templateUrl: './product-media-field.html',
  host: { class: 'flex flex-col gap-gutter-md' },
})
export class ProductMediaField {
  private readonly uploads = inject(UploadService);

  readonly field = input.required<FieldTree<ProductImage[]>>();
  readonly disabled = input(false);
  /** True while files are uploading, so the page can hold the save. */
  readonly busyChange = output<boolean>();

  protected readonly accept = this.uploads.accept;
  protected readonly maxImages = MAX_IMAGES;
  protected readonly pending = signal(0);
  protected readonly error = signal('');
  protected readonly dragging = signal(false);
  protected readonly count = computed(() => this.field()().value().length);
  protected readonly full = computed(() => this.count() + this.pending() >= MAX_IMAGES);

  protected onPick(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.addFiles(Array.from(input.files ?? []));
    input.value = ''; // allow picking the same file again
  }

  protected onDragOver(event: DragEvent): void {
    if (this.disabled()) return;
    event.preventDefault();
    this.dragging.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    if (!this.disabled()) this.addFiles(Array.from(event.dataTransfer?.files ?? []));
  }

  protected move(index: number, by: -1 | 1): void {
    this.field()().value.update((list) => {
      const next = [...list];
      const [img] = next.splice(index, 1);
      next.splice(index + by, 0, img!);
      return next;
    });
    this.field()().markAsDirty();
  }

  protected remove(index: number): void {
    this.field()().value.update((list) => list.filter((_, i) => i !== index));
    this.field()().markAsDirty();
  }

  private async addFiles(files: File[]): Promise<void> {
    this.error.set('');
    const room = MAX_IMAGES - this.count() - this.pending();
    if (files.length > room) this.error.set(`Only ${MAX_IMAGES} images per product — extra files were skipped.`);
    const batch = files.slice(0, Math.max(0, room));
    if (!batch.length) return;

    this.pending.update((n) => n + batch.length);
    this.busyChange.emit(true);
    // One at a time keeps requests small and the final order the same as the picked order.
    for (const file of batch) {
      try {
        const url = await this.uploads.uploadProductImage(file);
        this.field()().value.update((list) => [...list, { url, alt: '' }]);
        this.field()().markAsDirty();
      } catch (err) {
        this.error.set(adminErrorMessage(err, `${file.name} couldn't be uploaded.`));
      } finally {
        this.pending.update((n) => n - 1);
      }
    }
    this.busyChange.emit(false);
  }
}
