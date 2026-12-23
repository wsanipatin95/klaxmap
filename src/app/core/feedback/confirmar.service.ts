import { Injectable, inject, signal } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';

export interface Confirmacion {
  titulo: string;
  texto: string;
  boton?: string;
  peligro?: boolean;
}

interface Pendiente extends Confirmacion { responder: (si: boolean) => void; }

/**
 * Confirmador GLOBAL del ERP: un modal "¿Seguro?" que cualquier pantalla puede usar
 * ({@code await confirmar.preguntar({...})}). El interceptor de avisos lo usa antes de cada
 * cambio que la persona dispara con un clic, salvo que la pantalla ya haya preguntado.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmarService {
  readonly actual = signal<Pendiente | null>(null);
  private enCurso: Promise<boolean> | null = null;
  /** Último clic en un botón de confirmación de la propia pantalla ("Sí, eliminar", "Confirmar"...). */
  private ultimoSi = 0;
  /** Última acción de la persona (clic o Enter) y el texto del botón que tocó. */
  private ultimaAccion = 0;
  ultimoBoton = '';

  /**
   * Verbos de botones que CAMBIAN algo. Solo un clic en un botón así hace preguntar antes de
   * guardar/crear/cambiar. Abrir un equipo, cambiar de pestaña o tocar una fila nunca pregunta,
   * aunque la pantalla pida datos al servidor por POST.
   */
  private static readonly ACCION = /(guardar|crear|agregar|añadir|nuevo|nueva|enviar|aplicar|actualizar|cambiar|editar|reiniciar|resetear|apagar|encender|bajar|subir|activar|desactivar|eliminar|borrar|quitar|sincronizar|asignar|registrar|cortar|reactivar|enganchar|desenganchar|mover|importar|generar|programar|respaldar|restaurar|habilitar|deshabilitar|marcar|reaplicar|dar de baja|anular|aprobar|rechazar|cerrar caso|descartar)/i;

  constructor() {
    if (typeof document === 'undefined') return;
    document.addEventListener('click', (e) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest?.('app-confirmar-host')) return;
      const b = el?.closest?.('button, [role="button"], input[type="submit"]') as HTMLElement | null;
      // Fila, enlace, tarjeta o pestaña: no es una acción de cambio.
      if (!b) { this.ultimaAccion = 0; this.ultimoBoton = ''; return; }
      const t = (b.innerText || b.getAttribute('aria-label') || b.getAttribute('title') || (b as HTMLInputElement).value || '')
        .replace(/\s+/g, ' ').trim();
      if (t && /(^s[ií]\b|confirm|aceptar|continuar|^enviar a|reaplicar|^eliminar|^borrar)/i.test(t)) this.ultimoSi = Date.now();
      if (t && ConfirmarService.ACCION.test(t)) { this.ultimaAccion = Date.now(); this.ultimoBoton = t; }
      else { this.ultimaAccion = 0; this.ultimoBoton = ''; }
    }, true);
    // Al cambiar de pantalla se olvida el último clic: lo que la pantalla nueva pida al abrir no pregunta.
    window.addEventListener('popstate', () => { this.ultimaAccion = 0; });
    inject(Router).events.subscribe((ev) => { if (ev instanceof NavigationStart) this.ultimaAccion = 0; });
  }

  /** La persona acaba de confirmar (en la pantalla o en este modal): no se le vuelve a preguntar. */
  recienConfirmado(ms = 2500) { return Date.now() - this.ultimoSi < ms; }

  /** El pedido lo disparó la persona con un botón de acción hace un momento (no la pantalla sola). */
  porLaPersona(ms = 1500) { return Date.now() - this.ultimaAccion < ms; }

  /** Varias llamadas de un mismo clic comparten UNA sola pregunta. */
  preguntar(c: Confirmacion): Promise<boolean> {
    if (this.enCurso) return this.enCurso;
    this.enCurso = new Promise<boolean>((res) => {
      this.actual.set({
        ...c,
        responder: (si) => {
          this.actual.set(null);
          this.enCurso = null;
          if (si) this.ultimoSi = Date.now();
          res(si);
        },
      });
    });
    return this.enCurso;
  }
}
