import { Component, ElementRef, OnDestroy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Observable } from 'rxjs';
import { NotifyService } from 'src/app/core/services/notify.service';
import { SopCombo, SopLog, SopPagina, SopPanelApi, SopSenal, SopTicket, SopTicketRow, SopTile } from '../services/sop-panel.api';
import { OmniEmbed } from '../services/omni-embed';
import { MapaChromeService } from 'src/app/core/services/mapa-chrome.service';

type Seleccion = { modo: 'grupo' | 'mio' | 'estado'; estados: string; titulo: string; orden?: number };
type Dialogo = { titulo: string; texto: string; ok: () => void; okLabel?: string; peligro?: boolean };
type Agenda = { fec: Date | null; nivel: '' | 'vencida' | 'proxima' | 'futura'; retorno: boolean; hhmm: string };
type Cierre = { id: string; txt: string; orden: boolean; forzar: boolean; ayuda: string };
type Opcion = { id: string; txt: string; ic: string };
export type Modo = 'resultado' | 'diagnostico' | 'nota' | 'agenda' | 'escalar';

/** Colores de las tarjetas por "orden" (COLOR_VC del legacy). */
const COLORES: Record<number, string> = { 1: '#e5484d', 2: '#f5a524', 4: '#30a46c', 5: '#12a594' };

/** Resultado del contacto: mismos ids que la botonera del legacy (sup_IniciarSoporteForm). */
const RESULTADOS: Opcion[] = [
  { id: '31', txt: 'No contesta', ic: 'pi-phone' },
  { id: '32', txt: 'Directo a la operadora', ic: 'pi-volume-off' },
  { id: '33', txt: 'Número incorrecto', ic: 'pi-times-circle' },
  { id: '34', txt: 'Número equivocado', ic: 'pi-user-minus' },
  { id: '35', txt: 'Mensaje a 3ra persona', ic: 'pi-users' },
  { id: '30', txt: 'Interrupción', ic: 'pi-bolt' },
];

/**
 * SOPORTE GENERAL — copia del módulo legacy sopor/soporte.js (botón "Soporte" → sup_getPanel), con
 * las mismas reglas: tablero por estados (+ "Mío" y sub-estados), lista con agenda y refresco cada
 * 60 s, aceptación del ticket, contacto por Omni (llamada / WhatsApp / SMS), gestión (resultado del
 * contacto, acciones de diagnóstico, nota, agenda, escalar) y cierre (terminar, con orden, forzar).
 * Backend: klaxapi /api/erp/sop-panel (KxSopPanelService).
 */
@Component({
  selector: 'app-soporte-panel',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './soporte-panel.html',
  styleUrl: './soporte-panel.css',
  host: { '(document:click)': 'cerrarMenus()', '(document:keydown.escape)': 'escape()', '(window:resize)': 'ajustarAlto()' },
})
export class SoportePanel implements OnInit, OnDestroy {
  private api = inject(SopPanelApi);
  readonly omni = inject(OmniEmbed);
  /** El «Llamar» del chat de Omni abre el mismo «Contactar» del ticket. */
  /** Lo que se hace en la botonera de Omni (Reconectar, Reiniciar ONU…) queda en la actividad del ticket. */
  private ultimaAccionOmni = this.omni.accion()?.n ?? 0;
  private readonly _accionOmni = effect(() => {
    const a = this.omni.accion();
    if (!a || a.n === this.ultimaAccionOmni) return;
    this.ultimaAccionOmni = a.n;
    untracked(() => {
      const t = this.tk();
      if (!t) return;
      this.api.omniAccion(t.id_tic_ticket, a.accion, a.ok, a.mensaje).subscribe({
        next: () => this.recargarTicket(),
        error: (e) => this.toast.error('No se registró la acción en el ticket', e?.message),
      });
    });
  });
  /**
   * «Anotar en el ticket» (ficha técnica de Omni): el resumen cae en Diagnóstico si ya se contactó
   * al cliente y hay diagnósticos para elegir; si no, en Nota. El agente lo revisa y guarda.
   */
  private ultimoAnotar = this.omni.anotar()?.n ?? 0;
  private readonly _anotarOmni = effect(() => {
    const a = this.omni.anotar();
    if (!a || a.n === this.ultimoAnotar) return;
    this.ultimoAnotar = a.n;
    untracked(() => {
      if (!this.tk()) return;
      const m: Modo = this.contactado() && this.diagnosticos().length ? 'diagnostico' : 'nota';
      const previo = this.modo() === m ? this.obs.trim() : '';
      if (this.modo() !== m) this.cambiarModo(m);
      const max = this.maxObs() || 1500;
      this.obs = ((previo ? previo + '\n' : '') + a.texto).slice(0, max);
      this.toast.success('Resumen pegado en ' + (m === 'diagnostico' ? 'Diagnóstico' : 'Nota'), 'Revísalo y guárdalo.');
    });
  });
  private readonly _pideContactar = effect(() => {
    if (this.omni.pideContactar() > 0) untracked(() => { if (this.tk() && this.enAtencion()) this.contactarAbierto.set(true); });
  });
  /** Menu (hamburguesa): la pantalla va sin barra superior; ahi estan la navegacion, el usuario y Salir. */
  readonly chrome = inject(MapaChromeService);
  private sanitizer = inject(DomSanitizer);
  private toast = inject(NotifyService);
  private host = inject(ElementRef<HTMLElement>);

  /** Alto de la vista del ticket: lo que queda de pantalla, para que no haya desplazamiento de página. */
  altoTk = signal<number | null>(null);

  readonly resultados = RESULTADOS;
  readonly fechas = [
    { v: '', t: 'Todo' }, { v: '1', t: 'Hoy' }, { v: '2', t: 'Desde ayer' }, { v: '3', t: 'Semana' },
    { v: '4', t: 'Mes' }, { v: '5', t: 'Año' }, { v: '6', t: 'Rango' },
  ];

  // ---------------------------------------------------------------- estado general
  vista = signal<'panel' | 'ticket'>('panel');
  tiles = signal<SopTile[]>([]);
  cargandoTablero = signal(true);
  errorTablero = signal('');
  sel = signal<Seleccion | null>(null);
  pagina = signal<SopPagina | null>(null);
  cargandoLista = signal(false);
  menu = signal<number | null>(null);
  dlg = signal<Dialogo | null>(null);
  ahora = signal(Date.now());
  actualizado = signal<number | null>(null);

  opf = '';
  fi = '';
  ff = '';
  q = '';
  registros = 25;
  pag = 1;

  // ---------------------------------------------------------------- ticket abierto
  tk = signal<SopTicket | null>(null);
  cargandoTicket = signal(false);
  tab = signal<'chat' | 'actual' | 'historial' | 'equipos'>('actual');
  /** Chat de Omni embebido: número abierto y dirección del iframe (se conserva al cambiar de pestaña). */
  chatNum = signal<string | null>(null);
  /** Por qué no abrió el chat de Omni (se muestra en su lugar, con Reintentar). */
  chatErr = signal('');
  /** Checklist de la pestaña Equipos: se ve sólo lo marcado. */
  verEquipos = signal(true);
  verMateriales = signal(false);
  chatSrc = signal<SafeResourceUrl | null>(null);
  /** Botonera/ficha del cliente de Omni (Cliente, Servicio, Tickets, Estado de cuenta, Equipos), en el panel. */
  fichaSrc = signal<SafeResourceUrl | null>(null);
  private fichaTimer: any;
  contactado = signal(false);
  /** Modal «Contactar»: número + llamada o WhatsApp. */
  contactarAbierto = signal(false);
  /** 0981168357 → 098 116 8357 (como lo muestra Omni). */
  fmtTel(n: string) { const d = String(n || ''); return d.length === 10 ? d.slice(0, 3) + ' ' + d.slice(3, 6) + ' ' + d.slice(6) : d.length === 9 ? d.slice(0, 2) + ' ' + d.slice(2, 5) + ' ' + d.slice(5) : d; }
  senal = signal<SopSenal | null>(null);
  senalErr = signal('');
  senalCargando = signal(false);
  hist = signal<{ tickets: any[]; materiales: any[] } | null>(null);
  histCargando = signal(false);
  histAbierto = signal<number | null>(null);
  cxc = signal<any[] | null>(null);
  cxcAbierto = signal(false);
  prioridadSel: any = null;
  guardando = signal(false);

  // composer de gestión
  modo = signal<Modo>('resultado');
  selAccion = signal('');
  obs = '';
  derivar = '';
  derivarFiltro = '';
  agFecha = '';
  agHora = '';
  // cierre / mensajes
  menuCierre = signal(false);
  cierreSel = signal<Cierre | null>(null);
  obsCierre = '';
  msg = signal<{ medio: 'w' | 's'; numero: string } | null>(null);
  msgTxt = '';

  private timer: any;
  private reloj: any;
  private seqLista = 0;

  // ================================================================ ciclo de vida
  ngOnInit() {
    this.cargarTablero();
    this.timer = setInterval(() => this.tick(), 60000);
    this.reloj = setInterval(() => this.ahora.set(Date.now()), 30000);
  }

  ngOnDestroy() {
    clearInterval(this.timer);
    clearInterval(this.reloj);
  }

  /** Refresco de 60 s: solo con la pestaña visible y sin diálogos ni edición abierta (como el legacy). */
  private tick() {
    if (document.visibilityState !== 'visible' || this.dlg() || this.cxcAbierto()) return;
    const ae = document.activeElement as HTMLElement | null;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable)) return;
    if (this.vista() !== 'panel') return;
    this.cargarTablero(true);
    if (this.sel()) this.cargarLista(true);
  }

  escape() {
    if (this.dlg()) this.dlg.set(null);
    else if (this.contactarAbierto()) this.contactarAbierto.set(false);
    else if (this.cierreSel()) this.cierreSel.set(null);
    else if (this.msg()) this.msg.set(null);
    else if (this.cxcAbierto()) this.cxcAbierto.set(false);
    else { this.menu.set(null); this.menuCierre.set(false); }
  }

  // ================================================================ tablero
  cargarTablero(silencioso = false) {
    if (!silencioso) this.cargandoTablero.set(true);
    this.api.tablero().subscribe({
      next: (t) => {
        this.tiles.set(t || []);
        this.errorTablero.set('');
        // Sin bandeja elegida se abre la primera (Sin leer): nada de pantalla vacía.
        if (!this.sel() && (t || []).length) this.abrirGrupo(t[0]);
        this.cargandoTablero.set(false);
        this.actualizado.set(Date.now());
      },
      error: (e) => {
        this.cargandoTablero.set(false);
        if (!silencioso) this.errorTablero.set(e?.message || 'No se pudo cargar el tablero.');
      },
    });
  }

  color(t: SopTile) { return COLORES[t.orden] || '#8e4ec6'; }

  abrirGrupo(t: SopTile) {
    this.menu.set(null);
    this.seleccionar({ modo: 'grupo', estados: t.estados.join(','), titulo: t.detalle, orden: t.orden });
  }
  abrirMio(t: SopTile, ev: Event) {
    ev.stopPropagation();
    this.menu.set(null);
    this.seleccionar({ modo: 'mio', estados: t.estados.join(','), titulo: t.detalle + ' · Míos', orden: t.orden });
  }
  abrirEstado(t: SopTile, it: { id: number; estado: string }, ev: Event) {
    ev.stopPropagation();
    this.menu.set(null);
    this.seleccionar({ modo: 'estado', estados: String(it.id), titulo: it.estado, orden: t.orden });
  }
  toggleMenu(t: SopTile, ev: Event) {
    ev.stopPropagation();
    this.menu.set(this.menu() === t.orden ? null : t.orden);
  }
  esActivo(t: SopTile) { return this.sel()?.orden === t.orden; }

  private seleccionar(s: Seleccion) {
    this.sel.set(s);
    this.pag = 1;
    this.cargarLista();
  }

  // ================================================================ lista
  cargarLista(silencioso = false) {
    const s = this.sel();
    if (!s) return;
    if (this.opf === '6' && (!this.fi || !this.ff)) return;
    const n = ++this.seqLista;
    if (!silencioso) this.cargandoLista.set(true);
    const wrap = document.querySelector('.sp-tabla-wrap');
    const scroll = silencioso && wrap ? wrap.scrollTop : 0;
    this.api.tickets({
      estados: s.estados, mio: s.modo === 'mio', opf: this.opf, fi: this.fi, ff: this.ff,
      q: this.q.trim(), pagina: this.pag, registros: this.registros,
    }).subscribe({
      next: (p) => {
        if (n !== this.seqLista) return; // ya se pidió otra lista
        p.items = this.vencidasPrimero(p.items || []);
        this.pagina.set(p);
        this.cargandoLista.set(false);
        this.actualizado.set(Date.now());
        if (silencioso) setTimeout(() => { const w = document.querySelector('.sp-tabla-wrap'); if (w) w.scrollTop = scroll; });
      },
      error: (e) => {
        if (n !== this.seqLista) return;
        this.cargandoLista.set(false);
        if (!silencioso) this.toast.error('No se pudo cargar la lista', e?.message);
      },
    });
  }

  buscar() { this.pag = 1; this.cargarLista(); }
  cambiarFecha(v: string) { this.opf = v; if (v !== '6') { this.pag = 1; this.cargarLista(); } }
  aplicarRango() { if (this.fi && this.ff) { this.pag = 1; this.cargarLista(); } }
  cambiarRegistros() { this.pag = 1; this.cargarLista(); }
  irPagina(p: number) {
    const tot = this.pagina()?.paginas || 1;
    if (p < 1 || p > tot || p === this.pag) return;
    this.pag = p;
    this.cargarLista();
  }
  paginas = computed(() => {
    const p = this.pagina();
    if (!p) return [] as number[];
    const tot = p.paginas, cur = p.pagina, out: number[] = [];
    const ini = Math.max(1, Math.min(cur - 2, tot - 4)), fin = Math.min(tot, ini + 4);
    for (let i = ini; i <= fin; i++) out.push(i);
    return out;
  });
  refrescarTodo() {
    this.cargarTablero();
    if (this.sel()) this.cargarLista();
  }
  haceCuanto(): string {
    const a = this.actualizado();
    if (!a) return '';
    const s = Math.max(0, Math.round((this.ahora() - a) / 1000));
    return s < 60 ? 'Actualizado hace instantes' : 'Actualizado hace ' + Math.round(s / 60) + ' min';
  }
  totalTablero() { return this.tiles().reduce((s, t) => s + (Number(t.contador) || 0), 0); }
  totalMio() { return this.tiles().filter((t) => t.orden !== 1).reduce((s, t) => s + (Number(t.mio) || 0), 0); }

  // ---------------------------------------------------------------- celdas de la lista
  ultimoLog(t: SopTicketRow): SopLog | null { return this.ordenados(t.logs)[0] || null; }
  estadoTxt(t: SopTicketRow): string {
    const ag = this.agenda(t);
    if (ag.retorno) return 'RETORNO POR AGENDA ' + ag.hhmm;
    const l = this.ultimoLog(t);
    return l ? (l.accion || '') : '';
  }
  estadoUsuario(t: SopTicketRow): string {
    if (this.agenda(t).retorno) return '';
    return this.ultimoLog(t)?.usuario || '';
  }
  requerTitulo(t: SopTicketRow): string {
    if (String(t['id_tic_requer'] ?? t['id_tic_requer_fk']) !== '5' || !t.logs?.length) return '';
    return t.logs[t.logs.length - 1]?.observacion || '';
  }
  esRequer5(t: SopTicketRow) { return String(t['id_tic_requer'] ?? t['id_tic_requer_fk']) === '5'; }
  /** Transcurrido: abiertos desde el primer log hasta ahora; cerrados/anulados = duración total. */
  transcurrido(t: SopTicketRow): { txt: string; nivel: string } {
    const logs = t.logs || [];
    if (!logs.length) return { txt: '—', nivel: '' };
    const ini = this.fecha(logs[logs.length - 1].fecha);
    const est = Number(t['id_tic_estado'] ?? t['id_tic_estado_fk']);
    const cerrado = est === 0 || est === 4 || est === 15;
    const fin = cerrado ? this.fecha(logs[0].fecha) : new Date(this.ahora());
    if (!ini || !fin) return { txt: '—', nivel: '' };
    const min = Math.max(0, Math.round((fin.getTime() - ini.getTime()) / 60000));
    const nivel = cerrado ? 'ok' : min >= 1440 ? 'alto' : min >= 240 ? 'medio' : 'bajo';
    return { txt: this.duracion(min), nivel };
  }
  duracion(min: number) {
    const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  }
  prioridadColor(t: any) { return '#' + String(t?.['prioridad_color'] || t?.['color'] || '8e8e93').replace('#', ''); }
  prioridadOscura(t: any) { const p = String(t?.['prioridad'] ?? ''); return p === '2' || p === '3'; }

  // ---------------------------------------------------------------- agenda (sup_agendaInfo)
  fecha(iso?: string | null): Date | null {
    if (!iso) return null;
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (!m) {
      const d = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
      return d ? new Date(+d[1], +d[2] - 1, +d[3]) : null;
    }
    return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  }
  private ordenados(logs: SopLog[] = []) {
    return logs.slice().sort((a, b) => (Number(b.id_tic_log) || 0) - (Number(a.id_tic_log) || 0));
  }
  agenda(t: SopTicketRow): Agenda {
    const res: Agenda = { fec: null, nivel: '', retorno: false, hhmm: '' };
    const ord = this.ordenados(t.logs);
    if (!ord.length) return res;
    const obs = String(ord[0].observacion ?? '');
    if (obs.toUpperCase().startsWith('RETORNO POR AGENDA')) {
      res.retorno = true;
      const fr = this.fecha(ord[0].agenda_fec);
      res.hhmm = fr ? this.hm(fr) : (obs.match(/(\d{1,2}:\d{2})/)?.[1] || '');
    }
    const est = Number(t['id_tic_estado'] ?? t['id_tic_estado_fk']);
    if (est === 0 || est === 4 || est === 15) return res;
    for (let i = 0; i < ord.length; i++) {
      const f = this.fecha(ord[i].agenda_fec);
      if (!f) continue;
      for (let j = 0; j < i; j++) {
        const fg = this.fecha(ord[j].fecha);
        if (fg && fg.getTime() >= f.getTime()) return res; // ya se atendió después de la hora agendada
      }
      const dif = f.getTime() - this.ahora();
      res.fec = f;
      res.nivel = dif <= 0 ? 'vencida' : dif <= 30 * 60000 ? 'proxima' : 'futura';
      break;
    }
    return res;
  }
  agendaTitulo(a: Agenda) {
    if (!a.fec) return '';
    const pre = a.retorno ? 'Retorno por agenda: ' : a.nivel === 'vencida' ? 'Agenda vencida: ' : 'Agendado: ';
    return pre + this.dm(a.fec) + '/' + a.fec.getFullYear() + ' ' + this.hm(a.fec);
  }
  private vencidasPrimero(rs: SopTicketRow[]) {
    const v: SopTicketRow[] = [], o: SopTicketRow[] = [];
    rs.forEach((t) => (this.agenda(t).nivel === 'vencida' ? v : o).push(t));
    return v.concat(o);
  }
  hm(f: Date) { return String(f.getHours()).padStart(2, '0') + ':' + String(f.getMinutes()).padStart(2, '0'); }
  dm(f: Date) { return String(f.getDate()).padStart(2, '0') + '/' + String(f.getMonth() + 1).padStart(2, '0'); }
  fmt(iso?: string | null) {
    const f = this.fecha(iso);
    if (!f) return '';
    const d = this.dm(f) + '/' + f.getFullYear();
    return String(iso).length > 10 ? d + ' ' + this.hm(f) : d;
  }
  /** "hace 3 h", "ayer 14:20", "12/11 09:30" — para la actividad. */
  relativo(iso?: string | null) {
    const f = this.fecha(iso);
    if (!f) return '';
    const min = Math.round((this.ahora() - f.getTime()) / 60000);
    if (min < 1) return 'ahora';
    if (min < 60) return `hace ${min} min`;
    if (min < 600) return `hace ${Math.floor(min / 60)} h`;
    const hoy = new Date(this.ahora()); hoy.setHours(0, 0, 0, 0);
    if (f >= hoy) return 'hoy ' + this.hm(f);
    if (f.getTime() >= hoy.getTime() - 86400000) return 'ayer ' + this.hm(f);
    return this.dm(f) + (f.getFullYear() !== hoy.getFullYear() ? '/' + f.getFullYear() : '') + ' ' + this.hm(f);
  }
  dinero(v: any) { return '$' + (Number(v) || 0).toFixed(2); }
  iniciales(n?: string | null) {
    const p = String(n || '').trim().split(/\s+/).filter((x) => x);
    return ((p[0]?.[0] || '?') + (p.length > 2 ? p[2][0] : p[1]?.[0] || '')).toUpperCase();
  }
  titulo(n?: string | null) {
    return String(n || '').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  }

  // ================================================================ abrir ticket
  clicFila(t: SopTicketRow) {
    const est = Number(t['id_tic_estado'] ?? t['id_tic_estado_fk']);
    if (String(t['id_tic_requer_fk']) === '7') {
      this.toast.info('Ticket de infraestructura', 'Este tipo de ticket todavía se gestiona en el ERP legacy.');
      return;
    }
    if (est === 1) {
      this.confirmar({
        titulo: 'Atender ticket #' + t.id_tic_ticket,
        texto: `¿Desea contactarse con el cliente ${this.titulo(t['nombre'] || '')}? El ticket pasará a ser suyo.`,
        okLabel: 'Aceptar ticket',
        ok: () => this.aceptar(t),
      });
      return;
    }
    this.abrirTicket(t.id_tic_ticket);
  }

  private aceptar(t: SopTicketRow) {
    if (this.guardando()) return;
    this.guardando.set(true);
    this.api.aceptar(t.id_tic_ticket).subscribe({
      next: (r) => {
        this.guardando.set(false);
        this.toast.success(r.mensaje || 'Ticket aceptado');
        this.abrirTicket(t.id_tic_ticket, true);
        this.cargarTablero(true);
        // Igual que el legacy: tras aceptar, la lista pasa a "mis" tickets en atención.
        this.sel.set({ modo: 'mio', estados: '2,3', titulo: 'En atención · Míos', orden: undefined });
        this.pag = 1;
        this.cargarLista(true);
      },
      error: (e) => {
        this.guardando.set(false);
        this.toast.error('No se pudo aceptar', e?.message);
        this.cargarLista(true);
        this.cargarTablero(true);
      },
    });
  }

  abrirTicket(id: number, registrarSenal = false) {
    this.vista.set('ticket');
    this.tab.set('actual');
    this.chatNum.set(null);
    this.chatSrc.set(null);
    this.chatErr.set('');
    this.fichaSrc.set(null);
    clearTimeout(this.fichaTimer);
    this.contactado.set(false);
    this.limpiarComposer('resultado');
    this.cierreSel.set(null);
    this.menuCierre.set(false);
    this.msg.set(null);
    this.hist.set(null);
    this.histAbierto.set(null);
    this.cxc.set(null);
    this.cxcAbierto.set(false);
    this.senal.set(null);
    this.senalErr.set('');
    this.tk.set(null);
    this.cargandoTicket.set(true);
    window.scrollTo({ top: 0 });
    this.api.ticket(id).subscribe({
      next: (t) => {
        this.tk.set(t);
        this.prioridadSel = t['id_adm_prioridad_fk'] || null;
        this.cargandoTicket.set(false);
        setTimeout(() => this.ajustarAlto());
        if (Number(t['con']) > 0) this.leerSenal(registrarSenal);
        // El chat aparece solo si el cliente YA escribió por Omni (su última conversación). Si no,
        // queda vacío hasta que el agente use Contactar → WhatsApp. NO cuenta como contacto.
        this.abrirChatCliente();
      },
      error: (e) => {
        this.cargandoTicket.set(false);
        this.toast.error('No se pudo abrir el ticket', e?.message);
        this.volver();
      },
    });
  }

  private recargarTicket() {
    const t = this.tk();
    if (!t) return;
    this.api.ticket(t.id_tic_ticket).subscribe({ next: (n) => this.tk.set(n), error: () => {} });
  }

  volver() {
    this.vista.set('panel');
    this.tk.set(null);
    this.refrescarTodo();
  }

  // ---------------------------------------------------------------- datos del ticket
  campo(...k: string[]): any {
    const t: any = this.tk();
    if (!t) return '';
    for (const x of k) if (t[x] !== undefined && t[x] !== null && t[x] !== '') return t[x];
    return '';
  }
  ubicacion() {
    const v = [this.campo('barrio'), this.campo('parroquia'), this.campo('canton'), this.campo('provincia')].filter((x) => x);
    return v.filter((x, i) => v.indexOf(x) === i).map((x) => this.titulo(x)).join(', ');
  }
  gps() {
    const la = this.campo('latitud'), lo = this.campo('longitud');
    return la && lo && Number(la) !== 0 ? `${la},${lo}` : '';
  }
  mapa() { return 'https://maps.google.com/?q=' + this.gps(); }
  /** IP solo si de verdad es una IP (la vista a veces trae el id). */
  ip() { const v = String(this.campo('con_ip') || ''); return v.includes('.') ? v : ''; }
  estadoTicket(): number { return Number(this.campo('id_tic_estado_fk', 'id_tic_estado')) || 0; }
  enAtencion() { const e = this.estadoTicket(); return e < 4 || e === 8; }
  estadoTicketTxt() { return this.campo('estado', 'detalle') || ''; }
  abiertoHace() {
    const f = this.fecha(this.campo('fec_gen'));
    if (!f) return '';
    return this.duracion(Math.max(0, Math.round((this.ahora() - f.getTime()) / 60000)));
  }
  /** Semáforo de atención por tiempo abierto: verde < 4 h, ámbar < 24 h, rojo desde 24 h. Cerrado = gris. */
  semaforo(): 'verde' | 'ambar' | 'rojo' | 'gris' {
    if (!this.enAtencion()) return 'gris';
    const f = this.fecha(this.campo('fec_gen'));
    if (!f) return 'gris';
    const min = (this.ahora() - f.getTime()) / 60000;
    return min < 240 ? 'verde' : min < 1440 ? 'ambar' : 'rojo';
  }
  semaforoTxt() {
    return ({ verde: 'A tiempo (menos de 4 h)', ambar: 'Atención: más de 4 h abierto', rojo: 'Urgente: más de 24 h abierto', gris: 'Ticket cerrado' } as any)[this.semaforo()];
  }
  contactos(): { id: number; numero: string; tipo?: string }[] {
    const t = this.tk();
    if (!t) return [];
    // Un número por línea: el ERP guarda el mismo celular con y sin el 0 (989727444 / 0989727444).
    // Se muestran ya con el 0, que es como Omni identifica al cliente.
    const out: { id: number; numero: string; tipo?: string }[] = [];
    const vistos = new Set<string>();
    const agregar = (numero: any, id: number, tipo?: string) => {
      const n = OmniEmbed.numero(String(numero ?? '').trim());
      if (!n || n.replace(/0/g, '') === '' || vistos.has(n)) return;
      vistos.add(n);
      out.push({ id, numero: n, tipo });
    };
    // Primero el número con el que se generó el ticket (si vino de Omni, el WhatsApp del cliente):
    // es el chat que se abre solo. Después los de la ficha.
    agregar(t['movil'], 0, 'Del ticket');
    for (const c of t.contactos || []) agregar(c.numero, c.id, c.tipo);
    return out;
  }
  logsTicket(): SopLog[] { return this.tk()?.logs || []; }
  /** Equipos = lo que tiene serie (ONU, router…); materiales = el resto (tubillo, pigtail…). */
  cuentaEq(equipo: boolean) { return (this.hist()?.materiales || []).filter((m) => !!m.serie === equipo).length; }
  materialesVisibles() {
    const e = this.verEquipos(), m = this.verMateriales();
    return (this.hist()?.materiales || []).filter((x) => (x.serie ? e : m));
  }
  prioridadActual(): SopCombo | null {
    const t = this.tk();
    return t?.prioridades?.find((p) => String(p.id) === String(t['id_adm_prioridad_fk'])) || null;
  }
  servicioActivo() { return String(this.campo('estado_servicio')).toLowerCase().startsWith('activ'); }

  /** Acciones del catálogo del grupo que NO cierran (estado 3): pasos de diagnóstico. */
  diagnosticos(): Opcion[] {
    const t = this.tk();
    if (!t || !this.enAtencion()) return [];
    return (t.acciones || [])
      .filter((a) => String(a.id).split(';')[1] !== '4')
      .map((a) => ({ id: String(a.id), txt: this.capital(a.valor), ic: 'pi-check-square' }));
  }
  /** Acciones que cierran (x;4) con las mismas condiciones que el legacy. */
  cierres(): Cierre[] {
    const t = this.tk();
    if (!t || !this.enAtencion()) return [];
    const out: Cierre[] = [];
    for (const a of t.acciones || []) {
      const id = String(a.id);
      if (id.split(';')[1] !== '4') continue;
      const txt = this.capital(a.valor);
      if (id === '281;4') {
        out.push({ id, txt, orden: false, forzar: false, ayuda: 'El problema quedó resuelto' });
        out.push({ id, txt: txt + ' con orden de trabajo', orden: true, forzar: false, ayuda: 'Se genera la orden para el técnico' });
      } else if (id === '283;4') {
        if (this.estadoTicket() !== 15 && this.diasDesdeGen() > (t.config?.tiempo_forzar_c || 0)) {
          out.push({ id, txt, orden: false, forzar: true, ayuda: 'Cierra sin gestión adicional' });
        }
      } else {
        out.push({ id, txt, orden: false, forzar: false, ayuda: '' });
      }
    }
    return out;
  }
  capital(s?: string | null) { const x = String(s || '').toLowerCase(); return x.charAt(0).toUpperCase() + x.slice(1); }
  private diasDesdeGen() {
    const f = this.fecha(this.campo('fec_gen'));
    if (!f) return 0;
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const g = new Date(f); g.setHours(0, 0, 0, 0);
    return Math.round((hoy.getTime() - g.getTime()) / 86400000);
  }

  /** Ajusta el ticket a la pantalla. En pantallas chicas se deja la página fluir normal. */
  ajustarAlto() {
    if (this.vista() !== 'ticket' || window.innerWidth < 1100) { this.altoTk.set(null); return; }
    const el = (this.host.nativeElement as HTMLElement).querySelector('.tk') as HTMLElement | null;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    this.altoTk.set(Math.max(560, Math.floor(window.innerHeight - top)));
  }

  /** Por que no se puede cerrar todavia (vacio = se puede). */
  motivoNoCierre(): string {
    if (!this.contactado()) return 'Contacte al cliente para poder cerrar';
    if (!this.cierres().length) return 'Este grupo no tiene cierres configurados';
    return '';
  }

  // ---------------------------------------------------------------- señal de la ONU
  leerSenal(registrar = false) {
    const t = this.tk();
    if (!t || !(Number(t['con']) > 0) || this.senalCargando()) return;
    this.senalCargando.set(true);
    this.senalErr.set('');
    this.api.senal(t.id_tic_ticket, Number(t['con']), registrar).subscribe({
      next: (s) => {
        this.senal.set(s);
        this.senalCargando.set(false);
        if (registrar) this.recargarTicket();
      },
      error: (e) => { this.senalCargando.set(false); this.senalErr.set(e?.message || 'No conecta con la OLT.'); },
    });
  }
  senalDetalle(s: SopSenal): string {
    const p = [s.olt ? 'OLT ' + s.olt : '', s.onu ? 'Puerto ' + String(s.onu).replace('gpon-onu_', '') : '', this.ip() ? 'IP ' + this.ip() : ''];
    return p.filter((x) => x).join(' · ');
  }
  nivelTxt(n?: string) {
    return ({ fuerte: 'Fuerte', ideal: 'Ideal', debil: 'Débil', muy_debil: 'Muy débil', sin: 'Sin lectura' } as any)[n || 'sin'];
  }
  /** Posición de la marca en la barra de -32 a -5 dBm. */
  senalPct(rx?: number) {
    if (rx == null) return 0;
    return Math.max(0, Math.min(100, ((rx + 32) / 27) * 100));
  }
  num(v: any, d = 2) { const n = Number(v); return v == null || isNaN(n) ? '—' : n.toFixed(d); }

  // ---------------------------------------------------------------- deuda / prioridad / historial
  verCxc(ev?: Event) {
    ev?.stopPropagation();
    this.cxcAbierto.set(true);
    if (this.cxc()) return;
    this.api.cxc(Number(this.campo('dni'))).subscribe({
      next: (r) => this.cxc.set(r || []),
      error: (e) => { this.cxc.set([]); this.toast.error('No se pudo leer la deuda', e?.message); },
    });
  }
  totalCxc() { return (this.cxc() || []).reduce((s, r) => s + (Number(r.cxc_deuda) || 0), 0); }

  prioridadCambiada() { const t = this.tk(); return !!t && this.prioridadSel != null && String(this.prioridadSel) !== String(t['id_adm_prioridad_fk']); }
  guardarPrioridad() {
    const t = this.tk();
    if (!t || !this.prioridadCambiada()) return;
    const nueva = t.prioridades.find((p) => String(p.id) === String(this.prioridadSel));
    const valor = this.prioridadSel;
    this.confirmar({
      titulo: 'Cambiar prioridad',
      texto: `¿Cambiar la prioridad del ticket a «${nueva?.valor || valor}»?`,
      okLabel: 'Cambiar',
      ok: () => {
        this.api.prioridad(t.id_tic_ticket, valor).subscribe({
          next: (r) => {
            this.toast.success(r.mensaje || 'Prioridad actualizada');
            const cur = this.tk();
            if (cur) this.tk.set({ ...cur, id_adm_prioridad_fk: valor });
          },
          error: (e) => { this.toast.error('No se pudo cambiar la prioridad', e?.message); this.prioridadSel = t['id_adm_prioridad_fk'] || null; },
        });
      },
    });
  }
  cancelarPrioridad() { this.prioridadSel = this.tk()?.['id_adm_prioridad_fk'] || null; }

  verTab(x: 'chat' | 'actual' | 'historial' | 'equipos') {
    this.tab.set(x);
    if ((x === 'historial' || x === 'equipos') && !this.hist() && !this.histCargando()) {
      this.histCargando.set(true);
      this.api.historial(Number(this.campo('con'))).subscribe({
        next: (h) => { this.hist.set(h); this.histCargando.set(false); },
        error: (e) => { this.histCargando.set(false); this.hist.set({ tickets: [], materiales: [] }); this.toast.error('No se pudo leer el historial', e?.message); },
      });
    }
  }
  toggleHist(id: number) { this.histAbierto.set(this.histAbierto() === id ? null : id); }
  /** Icono y tono de cada evento de la actividad según la acción. */
  tipoLog(l: SopLog): string {
    const a = String(l.accion || '').toUpperCase();
    if (l.agenda_fec) return 'agenda';
    if (a.includes('LLAMADA') || a.includes('CONTEST') || a.includes('OPERADORA')) return 'llamada';
    if (a.includes('WHATSAPP')) return 'whatsapp';
    if (a.includes('POTENCIA')) return 'senal';
    if (a.includes('TERMIN') || a.includes('CIERRE')) return 'cierre';
    if (a.includes('ESCAL') || a.includes('DERIV')) return 'escalar';
    if (a.includes('CREA') || a.includes('INGRES')) return 'creado';
    return 'nota';
  }
  icoLog(l: SopLog): string {
    return ({ agenda: 'pi-calendar', llamada: 'pi-phone', whatsapp: 'pi-whatsapp', senal: 'pi-wave-pulse', cierre: 'pi-check-circle',
      escalar: 'pi-share-alt', creado: 'pi-flag', nota: 'pi-comment' } as any)[this.tipoLog(l)];
  }

  // ================================================================ contacto
  llamar(c: { numero: string }) {
    if (!this.tk()) return;
    this.confirmar({
      titulo: 'Llamar al ' + c.numero,
      texto: 'Se marcará desde el softphone de Omni y quedará registrado como contacto en el ticket.',
      okLabel: 'Llamar',
      ok: () => {
        this.omni.llamar(c.numero).catch((e: any) => this.toast.error('No se pudo abrir el softphone', e?.message));
        this.registrarContacto('l', c.numero, '');
      },
    });
  }
  /** Desde el modal Contactar: WhatsApp = su chat a la derecha; llamada = softphone. Ambos se registran. */
  contactarPor(medio: 'l' | 'w', c: { numero: string }) {
    this.contactarAbierto.set(false);
    if (medio === 'w') {
      this.abrirChat(c, false);
    } else {
      this.omni.llamar(c.numero).catch((e: any) => this.toast.error('No se pudo abrir el softphone', e?.message));
    }
    this.registrarContacto(medio, c.numero, '');
  }
  abrirMensaje(medio: 'w' | 's', c: { numero: string }) { this.msgTxt = ''; this.msg.set({ medio, numero: c.numero }); }

  /**
   * WhatsApp del cliente DENTRO del ticket: Omni embebido en la columna derecha, con todo el
   * historial del número, plantillas y la caja de escritura. Abrirlo cuenta como contacto
   * (WhatsApp saliente, igual que el legacy) y habilita la gestión.
   */
  async abrirChat(c: { numero: string }, registrar = true) {
    const t = this.tk();
    if (!t) return;
    if (OmniEmbed.numero(c.numero) !== OmniEmbed.numero(this.chatNum() || '')) {
      this.chatNum.set(c.numero);
      this.chatSrc.set(null);
      this.chatErr.set('');
      try {
        const url = await this.omni.urlChat(c.numero, t['con'], '', 'completa');
        this.chatSrc.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));

      } catch (e: any) {
        // Se queda en ese número y se muestra el motivo en el lugar del chat (con Reintentar).
        this.chatErr.set(e?.error?.mensaje || e?.message || 'Omni no respondió.');
        return;
      }
    }
    if (registrar && !this.contactado()) this.registrarContacto('w', c.numero, '');
  }
  /** Registra el contacto por WhatsApp del chat abierto (habilita la gestión y el cierre). */
  contactoPorChat() {
    const n = this.chatNum();
    if (n && !this.contactado()) this.registrarContacto('w', n, '');
  }
  /** Busca en Omni la conversación que el cliente ya tiene (contrato o cualquiera de sus números). */
  async abrirChatCliente() {
    const t = this.tk();
    if (!t) return;
    this.chatNum.set(null);
    this.chatSrc.set(null);
    this.chatErr.set('');
    try {
      const url = await this.omni.urlChatCliente(t['con'], this.contactos().map((c) => c.numero));
      this.chatSrc.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
    } catch (e: any) {
      this.chatErr.set(e?.error?.mensaje || e?.message || 'Omni no respondió.');
    }
  }
  recargarChat() {
    const n = this.chatNum();
    if (!n) { this.abrirChatCliente(); return; }
    this.chatNum.set(null);
    this.chatErr.set('');
    this.abrirChat({ numero: n }, false);
  }
  enviarMensaje() {
    const p = this.msg();
    const t = this.tk();
    if (!p || !t) return;
    const txt = this.msgTxt.trim();
    if (p.medio === 's' && !txt) { this.toast.error('El mensaje es obligatorio'); return; }
    this.msg.set(null);
    if (p.medio === 'w') {
      this.chatNum.set(null);
      this.omni.urlChat(p.numero, t['con'], txt)
        .then((url) => { this.chatNum.set(p.numero); this.chatSrc.set(this.sanitizer.bypassSecurityTrustResourceUrl(url)); })
        .catch((e: any) => this.toast.error('No se pudo abrir WhatsApp', e?.message));
    } else {
      window.location.href = 'sms:' + p.numero + '?body=' + encodeURIComponent('Contactando al ' + p.numero + ' ' + txt);
    }
    this.registrarContacto(p.medio, p.numero, txt);
  }
  private registrarContacto(medio: 'l' | 'w' | 's', numero: string, msg: string) {
    const t = this.tk();
    if (!t) return;
    // La botonera se habilita en el acto; si el registro falla, vuelve a como estaba.
    const antes = this.contactado();
    this.contactado.set(true);
    this.api.contacto(t.id_tic_ticket, medio, numero, msg).subscribe({
      next: () => this.recargarTicket(),
      error: (e) => { this.contactado.set(antes); this.toast.error('No se registró el contacto', e?.message); },
    });
  }

  // ================================================================ composer de gestión
  cambiarModo(m: Modo) { this.limpiarComposer(m); }
  private limpiarComposer(m: Modo) {
    this.modo.set(m);
    this.selAccion.set('');
    this.obs = '';
    this.derivar = '';
    this.derivarFiltro = '';
    if (m === 'agenda') this.agendaRapida(60);
  }
  elegir(id: string) { this.selAccion.set(this.selAccion() === id ? '' : id); }
  derivadosFiltrados(): SopCombo[] {
    const f = this.derivarFiltro.trim().toUpperCase();
    const l = this.tk()?.derivados || [];
    return (f ? l.filter((d) => String(d.valor).toUpperCase().includes(f)) : l).slice(0, 60);
  }
  derivarNombre() { return this.tk()?.derivados?.find((d) => String(d.id) === this.derivar)?.valor || ''; }
  maxObs() { return this.tk()?.config?.max_size_comentario || 150; }
  iso(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  hoyIso() { return this.iso(new Date()); }
  maxIso() { return this.iso(new Date(Date.now() + 31 * 86400000)); }
  agendaRapida(min: number) {
    const d = new Date(Date.now() + min * 60000);
    this.agFecha = this.iso(d);
    this.agHora = this.hm(d);
  }
  puedeGuardar(): boolean {
    const m = this.modo();
    if (!this.contactado() || this.guardando()) return false;
    if (m === 'resultado' || m === 'diagnostico') return !!this.selAccion();
    if (m === 'nota') return !!this.obs.trim();
    if (m === 'agenda') return !!this.obs.trim() && !!this.agFecha && !!this.agHora;
    if (m === 'escalar') return !!this.derivar;
    return false;
  }
  textoGuardar(): string {
    return ({ resultado: 'Registrar resultado', diagnostico: 'Registrar acción', nota: 'Guardar nota', agenda: 'Agendar', escalar: 'Escalar ticket' } as any)[this.modo()];
  }

  guardarComposer() {
    const t = this.tk();
    if (!t || !this.puedeGuardar()) return;
    const m = this.modo();
    const obs = this.obs.trim();
    if (m === 'agenda') {
      const fecha = this.agFecha, hora = this.agHora;
      this.ejecutar(this.api.agenda(t.id_tic_ticket, fecha, hora, obs), false);
      return;
    }
    if (m === 'escalar') {
      const der = this.derivar;
      this.confirmar({
        titulo: 'Escalar ticket',
        texto: `El ticket pasará a ${this.derivarNombre()} y saldrá de su bandeja.`,
        okLabel: 'Escalar',
        ok: () => this.ejecutar(this.api.accion(t.id_tic_ticket, '40;8', obs, false, der), true),
      });
      return;
    }
    const accion = m === 'nota' ? '4' : this.selAccion();
    const enviar = () => this.ejecutar(this.api.accion(t.id_tic_ticket, accion, obs, false), false);
    if (!obs && m !== 'nota') {
      this.confirmar({ titulo: 'Sin observación', texto: '¿Registrar sin escribir una observación?', okLabel: 'Registrar', ok: enviar });
    } else {
      enviar();
    }
  }

  // ---------------------------------------------------------------- cierre
  toggleMenuCierre(ev: Event) { ev.stopPropagation(); this.menuCierre.set(!this.menuCierre()); }
  elegirCierre(c: Cierre) { this.menuCierre.set(false); this.obsCierre = ''; this.cierreSel.set(c); }
  confirmarCierre() {
    const c = this.cierreSel();
    const t = this.tk();
    if (!c || !t || this.guardando()) return;
    this.ejecutar(this.api.accion(t.id_tic_ticket, c.id, this.obsCierre.trim(), c.orden), true, () => this.cierreSel.set(null));
  }

  private ejecutar(obs: Observable<{ data: any; mensaje: string }>, salir: boolean, alTerminar?: () => void) {
    this.guardando.set(true);
    obs.subscribe({
      next: (r) => {
        this.guardando.set(false);
        alTerminar?.();
        this.toast.success(r.mensaje || 'Registrado correctamente');
        if (salir) this.volver();
        else { this.limpiarComposer(this.modo()); this.recargarTicket(); }
      },
      error: (e) => { this.guardando.set(false); this.toast.error('No se pudo registrar', e?.message); },
    });
  }

  // ================================================================ diálogo de confirmación
  confirmar(d: Dialogo) { this.dlg.set(d); }
  aceptarDlg() { const d = this.dlg(); this.dlg.set(null); d?.ok(); }
  cerrarDlg() { this.dlg.set(null); }
  cerrarMenus() { this.menu.set(null); this.menuCierre.set(false); }
  parar(ev: Event) { ev.stopPropagation(); }
}
