import { HttpErrorResponse, HttpInterceptorFn, HttpRequest, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap, tap, throwError } from 'rxjs';
import { NotifyService } from '../services/notify.service';
import { FeedbackRegistro } from '../feedback/feedback-registro';
import { ConfirmarService } from '../feedback/confirmar.service';

/**
 * AVISOS Y CONFIRMACIONES EN TODO EL ERP (22-dic-2026).
 *
 *  - Todo cambio (POST/PUT/PATCH/DELETE) que sale bien muestra "Cambios guardados" / "Eliminado" / "Listo";
 *    si el servidor contesta 200 pero dice que NO se pudo (success:false / ok:false), se muestra su mensaje
 *    en rojo. Los errores HTTP ya los muestra httpErrorInterceptor.
 *  - Antes de ELIMINAR (DELETE) se pregunta "¿Eliminar?", y antes de guardar/crear/cambiar algo que la
 *    persona disparó con un clic se pregunta "¿Confirmar «Guardar»?" (con el texto del botón), salvo que
 *    la pantalla acabe de preguntar. Varias llamadas de un mismo clic comparten una sola pregunta.
 *  - No se repite: si la pantalla ya mostró su propio aviso en ese momento, este se calla.
 *  - No avisa en lo que en realidad es lectura (buscar, refrescar, ping, terminal, login...) ni cuando
 *    la respuesta es una lista. Una llamada puede callarlo con la cabecera X-Sin-Aviso.
 */
const SILENCIO = new RegExp([
  'login', 'logout', 'refresh', 'token', 'heartbeat', 'keep-?alive', 'sesion', 'session', 'lock',
  'teclas', 'olt-terminal', '/terminal/', '/leer', 'ping', '/prueba', 'snmp-refresh', 'refrescar', 'ficha',
  'buscar', 'search', 'consulta', 'listar', 'list', 'filtr', 'preview', 'previa', 'probar', 'test',
  'validar', 'calcular', 'lectura', 'reporte', 'export', 'query', 'auditoria', 'evento', 'telemetr',
  'tracking', 'bbox', 'viewport', 'tiles', 'geocod', 'upload', 'subir-archivo', 'diferencia', 'cambios',
  'detener', 'cerrar', 'marcar-leid', 'leida', 'visto', 'notificacion', 'poll', 'en-vivo', 'vivo',
].join('|'), 'i');

function silenciosa(req: HttpRequest<unknown>) {
  return req.headers.has('X-Sin-Aviso') || SILENCIO.test(req.url.replace(/^https?:\/\/[^/]+/, ''));
}

function mensajeDe(b: any): string {
  const m = b?.mensaje ?? b?.message ?? b?.error ?? b?.data?.error ?? b?.data?.mensaje;
  return typeof m === 'string' ? m : '';
}

export const feedbackInterceptor: HttpInterceptorFn = (req, next) => {
  const metodo = req.method.toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(metodo)) return next(req);
  const callar = silenciosa(req);
  const notify = inject(NotifyService);
  const registro = inject(FeedbackRegistro);
  const confirmar = inject(ConfirmarService);

  const avisar = (r: HttpResponse<any>) => {
    const t0 = Date.now();
    const b = r.body;
    const fallo = b && typeof b === 'object' && (b.success === false || b.ok === false || b.data?.ok === false);
    if (!fallo && (callar || Array.isArray(b?.data ?? b))) return;
    // Se espera un momento: si la pantalla muestra su propio aviso, este no sale.
    setTimeout(() => {
      if (registro.ultimo >= t0) return;
      if (fallo) {
        notify.error('No se pudo completar', mensajeDe(b) || 'El servidor no aceptó el cambio.');
      } else {
        const m = mensajeDe(b);
        const titulo = metodo === 'DELETE' ? 'Eliminado' : metodo === 'POST' ? 'Listo' : 'Cambios guardados';
        notify.success(titulo, m && m.length < 160 && !/^ok$/i.test(m) ? m : undefined);
      }
    }, 400);
  };

  const enviar = () => next(req).pipe(tap({ next: (ev) => { if (ev instanceof HttpResponse) avisar(ev); } }));

  const cancelado = () => throwError(() => new HttpErrorResponse({
    status: 0, statusText: 'Cancelado', url: req.url, error: { mensaje: 'Cancelado: no se hizo ningún cambio.', cancelado: true },
  }));

  // ELIMINAR: siempre se pregunta (salvo que la pantalla acabe de preguntar).
  if (metodo === 'DELETE' && !callar && !confirmar.recienConfirmado()) {
    return from(confirmar.preguntar({
      titulo: '¿Eliminar?',
      texto: 'Esta acción borra el registro y no se puede deshacer.',
      boton: 'Sí, eliminar',
      peligro: true,
    })).pipe(switchMap((si) => si ? enviar() : cancelado()));
  }

  // GUARDAR / CREAR / CAMBIAR: se pregunta cuando lo disparó la persona con un clic o Enter
  // (no lo que la pantalla hace sola) y la pantalla no preguntó ya.
  if (!callar && confirmar.porLaPersona() && !confirmar.recienConfirmado()) {
    const b = confirmar.ultimoBoton.length <= 40 ? confirmar.ultimoBoton.replace(/[…:.]+$/, '') : '';
    const peligro = /(reinici|apagar|bajar|resetear|desactivar|quitar|anular|baja|cortar|desenganchar)/i.test(b);
    const verbo = b ? b.charAt(0).toUpperCase() + b.slice(1) : '';
    return from(confirmar.preguntar({
      titulo: verbo ? `¿${verbo}?` : '¿Guardar los cambios?',
      texto: peligro
        ? 'Esta acción afecta el servicio. Revise que sea el equipo correcto antes de continuar.'
        : metodo === 'POST' ? 'Se aplicará este cambio en el sistema.' : 'Se guardarán los cambios que hizo.',
      boton: verbo && verbo.length <= 22 ? `Sí, ${verbo.charAt(0).toLowerCase()}${verbo.slice(1)}` : 'Sí, continuar',
      peligro,
    })).pipe(switchMap((si) => si ? enviar() : cancelado()));
  }
  return enviar();
};
