import { Injectable, inject, signal } from '@angular/core';
import { FeedbackRegistro } from '../../../core/feedback/feedback-registro';

/** Resultado a mostrar en el modal notificador global del NOC. */
export interface NocNote {
  kind: 'ok' | 'err';
  title: string;
  text: string;
}

/**
 * Notificador GLOBAL del NOC: modal centrado de OK / error para altas, ediciones y
 * demas acciones. Cualquier pagina inyecta este servicio y llama ok()/error(); el
 * host (montado una vez en el shell) muestra el modal.
 */
@Injectable({ providedIn: 'root' })
export class NocNotify {
  private registro = inject(FeedbackRegistro);
  readonly note = signal<NocNote | null>(null);
  ok(text: string, title = 'Listo') { this.registro.marcar(); this.note.set({ kind: 'ok', title, text }); }
  error(text: string, title = 'No se pudo completar') { this.registro.marcar(); this.note.set({ kind: 'err', title, text }); }
  close() { this.note.set(null); }
}
