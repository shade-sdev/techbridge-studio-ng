import { Component, ElementRef, Injector, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';
import { markdownFromEditable, safeHref } from '../../models/markdown';
import { RichText } from '../rich-text/rich-text';

type FormatState = { bold: boolean; italic: boolean; orderedList: boolean; unorderedList: boolean };
type Alignment = 'left' | 'center' | 'right';

/** A visual editor that keeps the existing Markdown description format. */
@Component({
  selector: 'app-markdown-editor',
  imports: [FormField, RichText],
  templateUrl: './markdown-editor.html',
  host: { class: 'flex flex-col gap-gutter-sm' },
})
export class MarkdownEditor {
  private readonly injector = inject(Injector);
  readonly field = input.required<FieldTree<string>>();
  readonly maxLength = input(5000);
  readonly disabled = input(false);

  protected readonly sourceMode = signal(false);
  protected readonly showLinkForm = signal(false);
  protected readonly linkError = signal('');
  protected readonly formatState = signal<FormatState>({ bold: false, italic: false, orderedList: false, unorderedList: false });
  private readonly editedLength = signal<number | null>(null);
  private readonly editorHasContent = signal<boolean | null>(null);
  protected readonly characterCount = computed(() => this.editedLength() ?? this.field()().value().length);
  protected readonly showPlaceholder = computed(
    () => !(this.editorHasContent() ?? this.field()().value().length > 0),
  );
  private readonly editor = viewChild<ElementRef<HTMLDivElement>>('editor');
  private readonly editorShell = viewChild<ElementRef<HTMLDivElement>>('editorShell');
  private readonly linkAddress = viewChild<ElementRef<HTMLInputElement>>('linkAddress');
  private pendingMarkdown = '';
  private hasPendingChanges = false;
  private savedSelection: Range | null = null;

  protected toggleSourceMode(): void {
    this.showLinkForm.set(false);
    this.sourceMode.update((sourceMode) => !sourceMode);
    this.editedLength.set(null);
    this.editorHasContent.set(null);
  }

  protected preventLinkNavigation(event: MouseEvent): void {
    if ((event.target as Element | null)?.closest('a')) event.preventDefault();
  }

  protected preserveEditorFocus(event: MouseEvent): void {
    event.preventDefault();
  }

  protected onEditorInput(): void {
    this.pendingMarkdown = markdownFromEditable(this.editor()!.nativeElement);
    this.editedLength.set(this.pendingMarkdown.length);
    this.editorHasContent.set(this.pendingMarkdown.length > 0);
    this.hasPendingChanges = true;
    this.saveSelection();
    this.updateFormatState();
  }

  protected saveSelection(): void {
    const editor = this.editor()?.nativeElement;
    const selection = window.getSelection();
    if (editor && selection?.rangeCount && editor.contains(selection.anchorNode)) {
      this.savedSelection = selection.getRangeAt(0).cloneRange();
      this.updateFormatState();
    }
  }

  protected onEditorFocusOut(event: FocusEvent): void {
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && this.editorShell()?.nativeElement.contains(nextTarget)) return;
    this.commit();
  }

  protected formatInline(format: 'bold' | 'italic'): void {
    this.runCommand(format);
  }

  protected formatHeading(level: 2 | 3): void {
    this.runCommand('formatBlock', `<h${level}>`);
  }

  protected formatParagraph(): void {
    this.runCommand('formatBlock', '<p>');
  }

  protected formatList(kind: 'ordered' | 'unordered'): void {
    this.runCommand(kind === 'ordered' ? 'insertOrderedList' : 'insertUnorderedList');
  }

  protected insertLineBreak(): void {
    this.runCommand('insertLineBreak');
  }

  protected formatAlignment(alignment: Alignment): void {
    const command = { left: 'justifyLeft', center: 'justifyCenter', right: 'justifyRight' }[alignment];
    this.runCommand(command);
  }

  protected openLinkForm(): void {
    this.saveSelection();
    this.linkError.set('');
    this.showLinkForm.set(true);
    afterNextRender(() => this.linkAddress()?.nativeElement.focus(), { injector: this.injector });
  }

  protected applyLink(address: string): void {
    const trimmed = address.trim();
    const target = /^[a-z][a-z\d+.-]*:/i.test(trimmed) || trimmed.startsWith('/') ? trimmed : `https://${trimmed}`;
    const safeLink = safeHref(target);
    if (!safeLink) {
      this.linkError.set('Enter a valid website address, email link, or store page path.');
      return;
    }

    const editor = this.editor()?.nativeElement;
    const selection = window.getSelection();
    if (!editor || !selection) return;
    editor.focus();
    if (this.savedSelection && editor.contains(this.savedSelection.commonAncestorContainer)) {
      selection.removeAllRanges();
      selection.addRange(this.savedSelection);
    }

    const range = selection.rangeCount ? selection.getRangeAt(0) : document.createRange();
    const selectedText = range.toString();
    range.deleteContents();
    const anchor = document.createElement('a');
    anchor.href = safeLink.href;
    anchor.rel = 'noopener noreferrer';
    if (selectedText) anchor.textContent = selectedText;
    else anchor.textContent = 'link text';
    range.insertNode(anchor);

    const nextRange = document.createRange();
    nextRange.setStartAfter(anchor);
    nextRange.collapse(true);
    selection.removeAllRanges();
    selection.addRange(nextRange);
    this.savedSelection = nextRange.cloneRange();
    this.showLinkForm.set(false);
    this.linkError.set('');
    this.onEditorInput();
    editor.focus();
  }

  protected cancelLink(): void {
    this.showLinkForm.set(false);
    this.linkError.set('');
    this.editor()?.nativeElement.focus();
    this.restoreSelection();
  }

  private runCommand(command: string, value?: string): void {
    if (this.disabled()) return;
    const editor = this.editor()?.nativeElement;
    if (!editor) return;

    editor.focus();
    this.restoreSelection();
    document.execCommand(command, false, value);
    this.saveSelection();
    this.onEditorInput();
    editor.focus();
  }

  private restoreSelection(): void {
    const editor = this.editor()?.nativeElement;
    const selection = window.getSelection();
    if (!editor || !selection || !this.savedSelection || !editor.contains(this.savedSelection.commonAncestorContainer)) return;
    selection.removeAllRanges();
    selection.addRange(this.savedSelection);
  }

  private updateFormatState(): void {
    this.formatState.set({
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      orderedList: document.queryCommandState('insertOrderedList'),
      unorderedList: document.queryCommandState('insertUnorderedList'),
    });
  }

  private commit(): void {
    if (!this.hasPendingChanges) return;
    const field = this.field()();
    const next = this.pendingMarkdown;
    if (field.value() !== next) {
      field.value.set(next);
      field.markAsDirty();
    }
    this.pendingMarkdown = next;
    this.hasPendingChanges = false;
    this.editedLength.set(next.length);
    this.editorHasContent.set(next.length > 0);
  }
}
