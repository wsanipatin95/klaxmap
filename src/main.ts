import './seleccion-sin-cerrar';   // no cerrar ventanas al seleccionar texto (18-dic-2026)
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';

bootstrapApplication(AppComponent, appConfig)
  .catch((err) => console.error(err));
