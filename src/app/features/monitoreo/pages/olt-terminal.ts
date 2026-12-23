import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, ViewChild, computed, inject, input, signal } from '@angular/core';
import { NocApi } from '../services/noc-api';

/**
 * Terminal de la OLT (reemplazo de SecureCRT) dentro de la ficha del equipo.
 *
 * Las teclas van tal cual a la OLT (Tab, ?, flechas, Ctrl+C funcionan como en la consola) y
 * la pantalla muestra lo que la OLT devuelve, con un mini-emulador de terminal (retroceso,
 * borrado de linea, retorno de carro). Lo que se teclea queda registrado con el usuario.
 */
@Component({
  selector: 'app-olt-terminal',
  standalone: true,
  styles: [`
    :host{display:block}
    /* Tema CLARO: fondo blanco, letra oscura. Mismo funcionamiento que una consola. */
    .ot{border-radius:14px;overflow:hidden;border:1px solid var(--border,#e3e6ee);background:#fff;box-shadow:0 8px 24px -18px rgba(23,10,21,.35)}
    .ot-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:6px 10px 6px 12px;background:#faf8fc;border-bottom:1px solid var(--border,#e3e6ee);color:#3d3747;font-size:12.5px}
    .ot-est{display:inline-flex;align-items:center;gap:8px;font-weight:600;min-width:0}
    .ot-est i{width:8px;height:8px;border-radius:50%;background:#b8b3c0;flex:none}
    .ot-est.on i{background:#16a34a;box-shadow:0 0 0 3px #16a34a22}
    .ot-est.wait i{background:#f59e0b}
    .ot-est small{color:#8a8296;font-weight:500}
    .ot-acc{margin-left:auto;display:flex;gap:6px;flex-wrap:wrap}
    .ot-b{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--border,#e3e6ee);background:#fff;color:#2a2430;border-radius:8px;padding:5px 11px;font:600 12px inherit;font-family:inherit;cursor:pointer}
    .ot-b:hover:not(:disabled){border-color:#7b0061;color:#7b0061}
    .ot-b.pri{background:#7b0061;border-color:#7b0061;color:#fff}
    .ot-b.pri:hover:not(:disabled){filter:brightness(1.1);color:#fff}
    .ot-b.rojo:hover:not(:disabled){border-color:#e11d48;color:#c0123a;background:#fff5f7}
    .ot-b:disabled{opacity:.45;cursor:default}
    .ot-scr{height:var(--ot-alto,calc(100vh - 200px));min-height:360px;overflow:auto;scrollbar-width:none;padding:12px 16px;outline:none;cursor:text;background:#fff;
            font-family:'JetBrains Mono',Consolas,monospace;font-size:13px;line-height:1.5;color:#1f1a26;white-space:pre-wrap;word-break:break-all}
    .ot-scr::-webkit-scrollbar{display:none}
    .ot-scr:focus{box-shadow:inset 0 0 0 2px #f3e3ee}
    .cur{display:inline-block;min-width:.6em;background:transparent}
    .ot-scr:focus .cur{background:#7b0061;color:#fff;animation:parp 1s steps(1) infinite}
    @keyframes parp{50%{background:transparent;color:#1f1a26}}
    .ot-vacio{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;height:100%;color:#6f6879;font-family:'Inter',system-ui,sans-serif;white-space:normal;text-align:center}
    .ot-vacio i{color:#c9b7c4}
    .ot-vacio b{color:#1f1a26;font-size:15px}
    .ot-espera{display:flex;flex-direction:column;align-items:center;gap:4px;color:#7b0061;font-weight:600;font-size:13px}
    .ot-espera i{font-size:18px;margin-bottom:2px}
    .ot-espera small{color:#8a8296;font-weight:500;font-size:11.5px}
    .ot-err-bar{font-size:12px;margin-right:4px;max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .ot-ayuda{position:relative;display:inline-grid;place-items:center;width:30px;height:30px;border-radius:8px;color:#8a8296;cursor:help;outline:none}
    .ot-ayuda:hover,.ot-ayuda:focus{background:#f3e3ee;color:#7b0061}
    .ot-tip{display:none;position:absolute;right:0;top:36px;z-index:5;width:300px;padding:10px 12px;border-radius:10px;background:#1f1a26;color:#f1edf4;font-size:12px;line-height:1.7;box-shadow:0 10px 30px rgba(0,0,0,.25);text-align:left;cursor:default}
    .ot-ayuda:hover .ot-tip,.ot-ayuda:focus .ot-tip{display:block}
    .ot-tip kbd{font-family:'JetBrains Mono',Consolas,monospace;font-size:10.5px;background:#3a3342;border:1px solid #4d4557;border-radius:4px;padding:0 5px;color:#fff}
    .ot-pie{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:7px 12px;background:#faf8fc;border-top:1px solid var(--border,#e3e6ee);color:#6f6879;font-size:11.5px}
    .ot-pie kbd{font-family:'JetBrains Mono',Consolas,monospace;font-size:10.5px;background:#fff;border:1px solid #ddd6e2;border-bottom-width:2px;border-radius:4px;padding:0 5px;color:#2a2430}
    .ot-err{color:#c0123a}
    .ot-otras{display:flex;flex-direction:column;gap:6px;min-width:340px;border:1px solid #f1d5dd;background:#fff8fa;border-radius:10px;padding:10px 12px;text-align:left}
    .ot-otras small{color:#c0123a;font-weight:600;font-size:11.5px}
    .ot-otra{display:flex;align-items:center;gap:8px;font-size:12.5px;color:#3d3747}
    .ot-otra i{color:#a08aa0;font-size:12px}
    .ot-otra span{color:#8a8296}
    .ot-otra .ot-b{margin-left:auto}
    .ot-b.sm{padding:3px 9px;font-size:11.5px}
  `],
  template: `
    <div class="ot">
      <div class="ot-bar">
        <span class="ot-est" [class.on]="estado() === 'conectado'" [class.wait]="estado() === 'conectando'">
          <i></i>
          @switch (estado()) {
            @case ('conectado') { Conectado <small>· {{ info()?.host }} · usuario {{ info()?.usuario_olt }}</small> }
            @case ('conectando') { Entrando a la OLT… <small>· {{ segEntrando() }} s</small> }
            @case ('cerrada') { Desconectado <small>· {{ motivo() }}</small> }
            @default { Sin conectar }
          }
        </span>
        <div class="ot-acc">
          @if (error() && estado() !== 'desconectado') { <span class="ot-err ot-err-bar">{{ error() }}</span> }
          <span class="ot-ayuda" tabindex="0" title="Haga clic en la pantalla y escriba. Tab completa · ? ayuda · ↑ ↓ historial · Ctrl+C corta · pegar (Ctrl+V) manda varias líneas."><i class="pi pi-question-circle"></i>
            <span class="ot-tip">Haga clic en la pantalla y escriba.<br><kbd>Tab</kbd> completa · <kbd>?</kbd> ayuda · <kbd>↑</kbd><kbd>↓</kbd> historial<br><kbd>Ctrl+C</kbd> corta · <kbd>Ctrl+V</kbd> pega varias líneas</span></span>
          @if (estado() === 'conectado') {
            <button class="ot-b" (click)="ctrlC()" title="Cortar el comando que está corriendo">Ctrl+C</button>
            <button class="ot-b" (click)="limpiar()" title="Limpiar la pantalla (no toca la OLT)"><i class="pi pi-eraser"></i></button>
            <button class="ot-b" (click)="copiar()" title="Copiar todo el texto"><i class="pi" [class.pi-copy]="!copiado()" [class.pi-check]="copiado()"></i></button>
            <button class="ot-b rojo" (click)="desconectar()"><i class="pi pi-power-off"></i> Desconectar</button>
          } @else if (estado() === 'cerrada') {
            <!-- Solo cuando se cortó: la pantalla conserva el texto y no tiene botón en el centro. -->
            <button class="ot-b pri" (click)="conectar()"><i class="pi pi-sign-in"></i> Volver a conectar</button>
          }
        </div>
      </div>

      <div class="ot-scr" #scr tabindex="0" (keydown)="onKey($event)" (paste)="onPaste($event)" (click)="foco()">
        @if (estado() === 'desconectado' || (estado() === 'conectando' && !texto())) {
          <div class="ot-vacio">
            <i class="pi pi-desktop" style="font-size:30px"></i>
            <b>Terminal de la OLT</b>
            <span>Consola de la OLT como en SecureCRT: Tab, ? y las flechas funcionan igual.<br>Todo lo que escriba queda registrado con su usuario.</span>
            @if (otras().length) {
              <div class="ot-otras" (click)="$event.stopPropagation()">
                <small>Sesiones abiertas en esta OLT</small>
                @for (o of otras(); track o.id) {
                  <div class="ot-otra">
                    <i class="pi pi-user"></i><b>{{ o.usuario }}</b><span>desde {{ hora(o.abierta) }}</span>
                    <button class="ot-b rojo sm" (click)="cerrarOtra(o)" [disabled]="cerrando() === o.id"><i class="pi pi-times"></i> {{ cerrando() === o.id ? 'Cerrando…' : 'Cerrar' }}</button>
                  </div>
                }
              </div>
            }
            @if (error()) { <span class="ot-err">{{ error() }}</span> }
            @if (estado() === 'conectando') {
              <span class="ot-espera"><i class="pi pi-spin pi-spinner"></i> Entrando a la OLT… {{ segEntrando() }} s
                @if (segEntrando() >= 8) { <small>La OLT tarda en contestar. Si pasa de 45 s, el NOC le dirá el motivo.</small> }</span>
              <button class="ot-b" (click)="cancelarEntrada(); $event.stopPropagation()"><i class="pi pi-times"></i> Cancelar</button>
            } @else {
              <button class="ot-b pri" (click)="conectar(); $event.stopPropagation()"><i class="pi pi-sign-in"></i> Conectar</button>
            }
          </div>
        } @else {<span>{{ antes() }}</span><span class="cur">{{ bajoCursor() }}</span><span>{{ despues() }}</span>}
      </div>

    </div>
  `,
})
export class OltTerminal implements OnDestroy, AfterViewInit {
  private api = inject(NocApi);
  deviceId = input.required<number>();
  nombre = input<string>('la OLT');

  @ViewChild('scr') scr?: ElementRef<HTMLDivElement>;

  estado = signal<'desconectado' | 'conectando' | 'conectado' | 'cerrada'>('desconectado');
  info = signal<any>(null);
  motivo = signal('');
  error = signal('');
  otras = signal<any[]>([]);
  copiado = signal(false);
  nombresOtras = computed(() => this.otras().map((o) => o.usuario).join(', '));
  cerrando = signal('');

  // ---- pantalla (mini emulador) ----
  private lineas: string[] = [''];
  private fila = 0;
  private col = 0;
  private resto = '';          // secuencia de escape cortada entre dos lecturas
  private ver = signal(0);     // cambia cuando hay que redibujar

  private tid = '';
  private desde = 0;
  private vivo = true;
  private cola = '';
  private envio: any;
  private enviando = false;

  constructor() {
    queueMicrotask(() => this.api.oltTermAbiertas(this.deviceId()).subscribe({ next: (l) => this.otras.set(l || []), error: () => {} }));
  }

  // ---- alto: la consola llega hasta el borde de abajo de la ventana ----
  private host = inject(ElementRef<HTMLElement>);
  private visto?: IntersectionObserver;

  ngAfterViewInit(): void {
    // La pestaña Terminal se monta escondida: se mide cuando se ve.
    this.visto = new IntersectionObserver(() => this.ajustarAlto());
    this.visto.observe(this.host.nativeElement);
    setTimeout(() => this.ajustarAlto());
  }

  @HostListener('window:resize')
  ajustarAlto() {
    const el = this.scr?.nativeElement;
    if (!el || !el.offsetParent) return;
    const arriba = el.getBoundingClientRect().top + window.scrollY;
    let alto = Math.max(300, window.innerHeight - arriba - 14);
    this.host.nativeElement.style.setProperty('--ot-alto', alto + 'px');
    // Lo que quede por debajo (márgenes de la página) no debe hacer aparecer la barra de la
    // página: si la página igual queda más alta que la ventana, se le resta esa diferencia.
    const sobra = document.documentElement.scrollHeight - window.innerHeight;
    if (sobra > 0 && alto - sobra >= 300) {
      alto -= sobra;
      this.host.nativeElement.style.setProperty('--ot-alto', alto + 'px');
    }
  }

  ngOnDestroy(): void {
    this.visto?.disconnect();
    clearInterval(this.reloj);
    if (this.estado() === 'conectando') this.abandonada = true;   // si la sesión llega después, se cierra sola
    this.vivo = false;
    clearTimeout(this.envio);
    if (this.tid && this.estado() === 'conectado') this.api.oltTermCerrar(this.deviceId(), this.tid).subscribe({ next: () => {}, error: () => {} });
  }

  // ------------------------------------------------------------------ conexion
  /** Segundos que lleva entrando (se ve en pantalla para que no parezca colgado). */
  segEntrando = signal(0);
  private reloj: any;
  /** Se canceló la entrada: si la sesión llega igual, se cierra sola. */
  private abandonada = false;

  cancelarEntrada() {
    this.abandonada = true;
    clearInterval(this.reloj);
    this.estado.set('desconectado');
    this.error.set('Entrada cancelada.');
  }

  conectar() {
    this.error.set('');
    this.abandonada = false;
    this.segEntrando.set(0);
    clearInterval(this.reloj);
    this.reloj = setInterval(() => this.segEntrando.update((v) => v + 1), 1000);
    this.estado.set('conectando');
    this.reiniciarPantalla();
    this.api.oltTermAbrir(this.deviceId()).subscribe({
      next: (r) => {
        clearInterval(this.reloj);
        if (this.abandonada) { if (r?.id) this.api.oltTermCerrar(this.deviceId(), r.id).subscribe({ next: () => {}, error: () => {} }); return; }
        this.tid = r.id; this.desde = 0; this.info.set(r);
        this.estado.set('conectado');
        this.leer();
        setTimeout(() => this.foco());
      },
      error: (e: any) => {
        clearInterval(this.reloj);
        if (this.abandonada) return;
        this.estado.set('desconectado');
        this.error.set(e?.error?.mensaje || e?.message || 'No se pudo conectar');
        this.api.oltTermAbiertas(this.deviceId()).subscribe({ next: (l) => this.otras.set(l || []), error: () => {} });
      },
    });
  }

  /** Cierra una sesion que quedo abierta (de otra pestaña, de Omni o colgada). */
  cerrarOtra(o: any) {
    this.cerrando.set(o.id);
    const fin = () => { this.cerrando.set(''); this.refrescarOtras(); };
    this.api.oltTermCerrar(this.deviceId(), o.id).subscribe({ next: fin, error: fin });
  }

  private refrescarOtras() {
    this.api.oltTermAbiertas(this.deviceId()).subscribe({ next: (l) => this.otras.set(l || []), error: () => {} });
  }

  hora(iso: string) {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(+d) ? '' : d.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });
  }

  desconectar() {
    if (!this.tid) return;
    this.api.oltTermCerrar(this.deviceId(), this.tid).subscribe({ next: () => {}, error: () => {} });
  }

  private leer() {
    if (!this.vivo || !this.tid) return;
    const tid = this.tid;
    this.api.oltTermLeer(this.deviceId(), tid, this.desde).subscribe({
      next: (r) => {
        if (tid !== this.tid) return;
        if (r.texto) this.procesar(r.texto);
        this.desde = r.hasta;
        if (r.cerrada) {
          this.estado.set('cerrada');
          this.motivo.set(r.motivo || 'sesión terminada');
          return;
        }
        this.leer();
      },
      error: (e: any) => {
        if (tid !== this.tid) return;
        this.estado.set('cerrada');
        this.motivo.set(e?.error?.mensaje || e?.message || 'se perdió la conexión con el NOC');
      },
    });
  }

  // ------------------------------------------------------------------ teclado
  foco() { this.scr?.nativeElement.focus(); }

  onKey(e: KeyboardEvent) {
    if (this.estado() !== 'conectado') return;
    const k = e.key;
    let s = '';
    if (e.ctrlKey && !e.altKey) {
      const lk = k.toLowerCase();
      if (lk === 'c' && window.getSelection()?.toString()) return;   // con texto marcado, Ctrl+C copia
      if (lk === 'v') return;                                        // pegar: lo maneja onPaste
      if (lk.length === 1 && lk >= 'a' && lk <= 'z') s = String.fromCharCode(lk.charCodeAt(0) - 96);
    } else if (k === 'Enter') s = '\r';
    else if (k === 'Backspace') s = '\b';
    else if (k === 'Tab') s = '\t';
    else if (k === 'Escape') s = '\x1b';
    else if (k === 'ArrowUp') s = '\x1b[A';
    else if (k === 'ArrowDown') s = '\x1b[B';
    else if (k === 'ArrowRight') s = '\x1b[C';
    else if (k === 'ArrowLeft') s = '\x1b[D';
    else if (k === 'Home') s = '\x1b[H';
    else if (k === 'End') s = '\x1b[F';
    else if (k === 'Delete') s = '\x1b[3~';
    else if (k.length === 1 && !e.metaKey) s = k;
    if (!s) return;
    e.preventDefault();
    this.tecla(s);
  }

  onPaste(e: ClipboardEvent) {
    if (this.estado() !== 'conectado') return;
    e.preventDefault();
    const t = (e.clipboardData?.getData('text') || '').replace(/\r\n/g, '\r').replace(/\n/g, '\r');
    if (t) this.tecla(t);
  }

  ctrlC() { this.tecla(String.fromCharCode(3)); this.foco(); }

  /** Junta lo tecleado unos milisegundos y lo manda en un solo pedido, en orden. */
  tecla(s: string) {
    if (!this.tid || this.estado() !== 'conectado') return;
    this.cola += s;
    if (!this.envio) this.envio = setTimeout(() => this.vaciar(), 25);
  }

  private vaciar() {
    this.envio = null;
    if (this.enviando || !this.cola) return;
    const t = this.cola;
    this.cola = '';
    this.enviando = true;
    this.api.oltTermTeclas(this.deviceId(), this.tid, t).subscribe({
      next: () => { this.enviando = false; if (this.cola) this.vaciar(); },
      error: (e: any) => { this.enviando = false; this.error.set(e?.error?.mensaje || e?.message || 'No se pudo enviar'); },
    });
  }

  // ------------------------------------------------------------------ pantalla
  private reiniciarPantalla() { this.lineas = ['']; this.fila = 0; this.col = 0; this.resto = ''; this.ver.update((v) => v + 1); }
  limpiar() { this.reiniciarPantalla(); this.tecla('\r'); }

  copiar() {
    try { navigator.clipboard.writeText(this.lineas.join('\n')); this.copiado.set(true); setTimeout(() => this.copiado.set(false), 1500); } catch { /* sin portapapeles */ }
  }

  private procesar(t: string) {
    t = this.resto + t;
    this.resto = '';
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (c === '\x1b') {
        if (i + 1 >= t.length) { this.resto = t.slice(i); break; }
        if (t[i + 1] !== '[') { i++; continue; }
        let j = i + 2;
        while (j < t.length && !/[A-Za-z~]/.test(t[j])) j++;
        if (j >= t.length) { this.resto = t.slice(i); break; }
        this.csi(t.slice(i + 2, j), t[j]);
        i = j;
        continue;
      }
      if (c === '\r') { this.col = 0; continue; }
      if (c === '\n') { this.nuevaLinea(); continue; }
      if (c === '\b') { this.col = Math.max(0, this.col - 1); continue; }
      if (c === '\t') { this.escribir(' '.repeat(8 - (this.col % 8))); continue; }
      if (c < ' ') continue;
      this.escribir(c);
    }
    if (this.lineas.length > 4000) {
      const sobra = this.lineas.length - 4000;
      this.lineas.splice(0, sobra);
      this.fila = Math.max(0, this.fila - sobra);
    }
    this.ver.update((v) => v + 1);
    setTimeout(() => { const el = this.scr?.nativeElement; if (el) el.scrollTop = el.scrollHeight; });
  }

  private escribir(s: string) {
    let l = this.lineas[this.fila] ?? '';
    if (l.length < this.col) l = l.padEnd(this.col);
    this.lineas[this.fila] = l.slice(0, this.col) + s + l.slice(this.col + s.length);
    this.col += s.length;
  }

  private nuevaLinea() {
    this.fila++;
    if (this.fila >= this.lineas.length) this.lineas.push('');
    this.col = 0;
  }

  private csi(p: string, f: string) {
    const n = parseInt(p, 10) || 1;
    const l = this.lineas[this.fila] ?? '';
    switch (f) {
      case 'K': this.lineas[this.fila] = p === '2' ? '' : p === '1' ? ' '.repeat(this.col) + l.slice(this.col) : l.slice(0, this.col); break;
      case 'D': this.col = Math.max(0, this.col - n); break;
      case 'C': this.col += n; break;
      case 'J': if (p === '2') { this.lineas = ['']; this.fila = 0; this.col = 0; } break;
      default: break;   // colores, posicion absoluta y demas: no hacen falta en la consola de la OLT
    }
  }

  texto = computed(() => { this.ver(); return this.lineas.length > 1 || this.lineas[0] !== ''; });
  antes = computed(() => {
    this.ver();
    const arriba = this.lineas.slice(0, this.fila).join('\n');
    const l = this.lineas[this.fila] ?? '';
    return (arriba ? arriba + '\n' : '') + l.slice(0, this.col);
  });
  bajoCursor = computed(() => { this.ver(); const l = this.lineas[this.fila] ?? ''; return l[this.col] ?? ' '; });
  despues = computed(() => {
    this.ver();
    const l = this.lineas[this.fila] ?? '';
    const abajo = this.lineas.slice(this.fila + 1).join('\n');
    return l.slice(this.col + 1) + (abajo ? '\n' + abajo : '');
  });
}
