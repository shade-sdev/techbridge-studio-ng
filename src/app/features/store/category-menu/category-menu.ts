import { Component, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { CatalogService } from '../../../core/services/catalog.service';

/**
 * Header "Categories" dropdown. A disclosure (button + list of links) rather than an ARIA menu:
 * the items are ordinary navigation links, so screen readers keep their normal link behaviour.
 * Lists every category from the database, so the header never changes size as categories are added.
 */
@Component({
  selector: 'app-category-menu',
  imports: [RouterLink],
  templateUrl: './category-menu.html',
  host: {
    class: 'relative',
    '(document:click)': 'onDocumentClick($event)',
    '(focusout)': 'onFocusOut($event)',
    '(keydown.escape)': 'closeAndFocusButton()',
  },
})
export class CategoryMenu {
  protected readonly catalog = inject(CatalogService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');

  protected readonly open = signal(false);
  protected readonly panelId = 'category-menu-panel';

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  /** Slug of the category being browsed, if any (drives aria-current and the button's active colour). */
  protected readonly activeSlug = computed(() => {
    const tree = this.router.parseUrl(this.url());
    const path = tree.root.children['primary']?.segments.map((s) => s.path).join('/');
    return path === 'catalog' ? (tree.queryParams['category'] ?? null) : null;
  });

  constructor() {
    // Close after following a link (including back/forward).
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.open.set(false));
  }

  protected toggle(): void {
    this.open.update((o) => !o);
  }

  /** ArrowDown on the button opens the list and moves into it, as people expect from a dropdown. */
  protected openAndFocus(where: 'first' | 'last'): void {
    this.open.set(true);
    afterNextRender(() => this.focusLink(where === 'first' ? 0 : -1), { injector: this.injector });
  }

  /** Up/Down/Home/End move between the links; Tab still leaves normally. */
  protected onListKeydown(event: KeyboardEvent): void {
    const links = this.links();
    const i = links.indexOf(document.activeElement as HTMLAnchorElement);
    const next =
      event.key === 'ArrowDown' ? i + 1 : event.key === 'ArrowUp' ? i - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? -1 : null;
    if (next === null) return;
    event.preventDefault();
    this.focusLink(next >= links.length ? 0 : next);
  }

  protected closeAndFocusButton(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.button().nativeElement.focus();
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }

  /** Tabbing out of the menu closes it. */
  protected onFocusOut(event: FocusEvent): void {
    const to = event.relatedTarget as Node | null;
    if (this.open() && to && !this.host.nativeElement.contains(to)) this.open.set(false);
  }

  private links(): HTMLAnchorElement[] {
    return [...this.host.nativeElement.querySelectorAll<HTMLAnchorElement>(`#${this.panelId} a`)];
  }

  private focusLink(index: number): void {
    const links = this.links();
    links.at(index)?.focus();
  }
}
