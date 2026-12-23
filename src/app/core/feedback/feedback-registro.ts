import { Injectable } from '@angular/core';

/**
 * Hora del último aviso mostrado (toast o modal). El aviso automático de cambios
 * (feedback.interceptor) lo mira para no repetir lo que la pantalla ya dijo.
 */
@Injectable({ providedIn: 'root' })
export class FeedbackRegistro {
  ultimo = 0;
  marcar() { this.ultimo = Date.now(); }
}
