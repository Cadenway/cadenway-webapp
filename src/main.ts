import { bootstrapApplication } from '@angular/platform-browser';

import { restoreLegacyLocale } from '@core/locale';

// A choice remembered by the former single build becomes the cookie of the next unprefixed
// address; this load keeps its own locale. The shell and its providers load as their own chunk,
// which keeps the entry chunk within the initial budget.
restoreLegacyLocale(window);
Promise.all([import('@app/app.component'), import('@app/app.config')])
  .then(
    async ([shell, config]: [
      typeof import('@app/app.component'),
      typeof import('@app/app.config'),
    ]): Promise<void> => {
      await bootstrapApplication(shell.App, config.appConfig);
    },
  )
  .catch((error: unknown) => {
    console.error(error);
  });
