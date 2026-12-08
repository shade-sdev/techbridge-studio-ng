import { ApplicationConfig, LOCALE_ID, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { ViewportScroller, registerLocaleData } from '@angular/common';
import localeEnCa from '@angular/common/locales/en-CA';
import {
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
} from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';

import { routes } from './app.routes';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { PageTitleStrategy } from './core/services/page-title.strategy';

// Canadian store: dates read "Dec 7, 2026, 11:09 p.m." (money uses en-CA/CAD in MoneyPipe).
registerLocaleData(localeEnCa);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: LOCALE_ID, useValue: 'en-CA' },
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'top', anchorScrolling: 'enabled' }),
    ),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
    { provide: TitleStrategy, useExisting: PageTitleStrategy },
    // Anchor links land below the sticky header (64px) with a little breathing room.
    provideAppInitializer(() => inject(ViewportScroller).setOffset([0, 88])),
  ],
};
