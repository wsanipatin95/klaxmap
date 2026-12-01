import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ENVIRONMENT } from 'src/app/core/config/environment.token';
import { ApiEnvelope, unwrapOrThrow } from 'src/app/core/api/api-envelope';

/** Datos del panel de Soporte (copia del legacy sup_getPanel). Backend: klaxapi /api/erp/sop-panel. */
export interface SopTile {
  orden: number; detalle: string; estados: number[]; contador: number; mio: number;
  items: { id: number; estado: string; contador: number; mio: number }[];
}
export interface SopLog {
  id_tic_log?: number; fecha?: string; accion?: string; usuario?: string; observacion?: string; agenda_fec?: string;
  [k: string]: any;
}
export interface SopTicketRow { id_tic_ticket: number; logs: SopLog[]; [k: string]: any; }
export interface SopPagina { items: SopTicketRow[]; total: number; pagina: number; registros: number; paginas: number; }
export interface SopCombo { id: string | number; valor: string; [k: string]: any; }
export interface SopTicket {
  id_tic_ticket: number; logs: SopLog[]; contactos: { id: number; numero: string; tipo?: string }[];
  vencido: number; acciones: SopCombo[]; prioridades: SopCombo[]; derivados: SopCombo[];
  config: { hora_inicio?: string; hora_fin?: string; intervalo?: string; tiempo_forzar_c: number; max_size_comentario: number };
  [k: string]: any;
}
export interface SopSenal {
  olt?: string; onu?: string; serial?: string; rx?: number; tx?: number; olt_rx?: number; olt_tx?: number;
  edad_s?: number; viva?: boolean; estado?: string; nivel: 'fuerte' | 'ideal' | 'debil' | 'muy_debil' | 'sin';
}

@Injectable({ providedIn: 'root' })
export class SopPanelApi {
  private http = inject(HttpClient);
  private env = inject(ENVIRONMENT);
  private base = `${this.env.apiBaseUrl}/api/erp/sop-panel`;

  private get<T>(url: string, params?: HttpParams): Observable<T> {
    return this.http.get<ApiEnvelope<T>>(url, { params }).pipe(map((r) => unwrapOrThrow(r)));
  }
  private post<T>(url: string, body: any = {}): Observable<{ data: T; mensaje: string }> {
    return this.http.post<ApiEnvelope<T>>(url, body).pipe(map((r) => ({ data: unwrapOrThrow(r), mensaje: r.mensaje })));
  }

  tablero() { return this.get<SopTile[]>(`${this.base}/tablero`); }

  tickets(f: { estados: string; mio?: boolean; opf?: string; fi?: string; ff?: string; q?: string; pagina?: number; registros?: number }) {
    let p = new HttpParams().set('estados', f.estados);
    if (f.mio) p = p.set('mio', 'true');
    if (f.opf) p = p.set('opf', f.opf);
    if (f.fi) p = p.set('fi', f.fi);
    if (f.ff) p = p.set('ff', f.ff);
    if (f.q) p = p.set('q', f.q);
    p = p.set('pagina', String(f.pagina ?? 1)).set('registros', String(f.registros ?? 10));
    return this.get<SopPagina>(`${this.base}/tickets`, p);
  }

  ticket(id: number) { return this.get<SopTicket>(`${this.base}/ticket/${id}`); }
  aceptar(id: number) { return this.post<any>(`${this.base}/ticket/${id}/aceptar`); }
  contacto(id: number, medio: 'l' | 'w' | 's', numero: string, mensaje = '') {
    return this.post<any>(`${this.base}/ticket/${id}/contacto`, { medio, numero, mensaje });
  }
  accion(id: number, accion: string, observacion: string, orden = false, derivar = '') {
    return this.post<any>(`${this.base}/ticket/${id}/accion`, { accion, observacion, orden, derivar });
  }
  agenda(id: number, fecha: string, hora: string, observacion: string) {
    return this.post<any>(`${this.base}/ticket/${id}/agenda`, { fecha, hora, observacion });
  }
  prioridad(id: number, valor: number | string) { return this.post<any>(`${this.base}/ticket/${id}/prioridad`, { valor }); }
  /** Acción hecha desde el chat de Omni: queda en la actividad del ticket. */
  omniAccion(id: number, accion: string, ok: boolean, mensaje: string) {
    return this.post<unknown>(`${this.base}/ticket/${id}/omni-accion`, { accion, ok, mensaje });
  }
  senal(id: number, con: number, registrar = false) {
    let p = new HttpParams().set('con', String(con));
    if (registrar) p = p.set('registrar', 'true');
    return this.get<SopSenal>(`${this.base}/ticket/${id}/senal`, p);
  }
  cxc(dni: number) { return this.get<any[]>(`${this.base}/cxc`, new HttpParams().set('dni', String(dni))); }
  historial(con: number) { return this.get<{ tickets: any[]; materiales: any[] }>(`${this.base}/historial`, new HttpParams().set('con', String(con))); }
  omniCode() { return this.post<{ code: string; omni_url: string }>(`${this.base}/omni/code`); }
}
