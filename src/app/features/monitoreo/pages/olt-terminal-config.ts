import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NocApi } from '../services/noc-api';
import { FeedbackRegistro } from '../../../core/feedback/feedback-registro';

/**
 * Configuracion > Terminal OLT: con que usuario entran las terminales de personas (Equipos y
 * Omni) a las OLT, separado del usuario del monitoreo.
 */
@Component({
  selector: 'app-olt-terminal-config',
  standalone: true,
  imports: [FormsModule],
  styles: [`
    .mk{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start}
    .fila{display:flex;align-items:center;gap:14px;padding:14px 16px;border-bottom:1px solid #f3f0f6}
    .fila:last-child{border-bottom:none}
    .fila .t{flex:1;min-width:0}
    .fila .t b{display:block;font-size:13.5px}
    .fila .t small{display:block;color:var(--muted);font-size:12px;margin-top:2px;line-height:1.4}
    .fila .inp{width:220px}
    .sw{position:relative;width:44px;height:24px;flex:none;border-radius:20px;background:#d9d4df;border:none;cursor:pointer;transition:background .15s}
    .sw i{position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:left .15s}
    .sw.on{background:#7b0061} .sw.on i{left:23px}
    .pie{display:flex;align-items:center;gap:10px;padding:12px 16px;background:#fbfafc;border-top:1px solid var(--border);border-radius:0 0 14px 14px}
    .inp-mal{border-color:#e11d48 !important}
    .fila .t small.mal{color:#c0123a;font-weight:600}
    .ok{color:#0b7a3b;font-weight:600;font-size:12.5px} .mal{color:#c0123a;font-weight:600;font-size:12.5px}
    .estado{display:inline-flex;align-items:center;gap:7px;font-weight:700;font-size:12.5px;padding:4px 10px;border-radius:20px}
    .estado.on{background:#f8e9f3;color:#7b0061} .estado.off{background:#f1eef4;color:#6b6577}
    .ayuda{font-size:12.5px;line-height:1.55;color:#3d3747}
    .ayuda ol{margin:6px 0 0;padding-left:18px} .ayuda li{margin-bottom:7px}
    .ayuda pre{font-family:'JetBrains Mono',Consolas,monospace;font-size:11.5px;background:#f6f3f8;padding:8px 10px;border-radius:8px;margin:6px 0 0;white-space:pre-wrap}
    .ayuda code{font-family:'JetBrains Mono',Consolas,monospace;font-size:11.5px;background:#f6f3f8;padding:1px 5px;border-radius:4px}
    .cnt{font-size:11.5px;font-weight:700;background:#f3e3ee;color:#7b0061;border-radius:999px;padding:2px 9px;margin-left:8px;white-space:nowrap}
    .olts{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:6px;padding:12px 14px}
    .olt{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;padding:7px 10px;border:1px solid #efeaf2;border-radius:9px;font-size:12px;min-width:0;background:#fff}
    .olt .onom{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:'JetBrains Mono',Consolas,monospace;font-size:11.5px;color:#2a2430}
    .ost{flex:none;font-style:normal;font-size:10.5px;font-weight:700;border-radius:999px;padding:2px 9px;display:inline-flex;align-items:center;gap:5px;white-space:nowrap;background:#f1eef4;color:#6b6577}
    .ost i{font-size:9.5px}
    .ost.ok{background:#ecfdf3;color:#15803d} .ost.falta{background:#fff7ed;color:#b45309} .ost.mal{background:#fdecef;color:#c0123a}
    .ost.va{background:#eef4ff;color:#1d4ed8} .ost.cola{background:#f4f2f6;color:#8a8296}
    .avance{margin:12px 14px 0;padding:10px 12px;border:1px solid #e6dcef;border-radius:10px;background:#fbf8fd}
    .avance.fin{background:#f3fbf6;border-color:#cdeedb}
    .av-l1{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12.5px}
    .av-l1 b{display:inline-flex;align-items:center;gap:7px;color:#2a2430}
    .av-l1 b i{color:#7b0061} .avance.fin .av-l1 b i{color:#15803d}
    .av-n{margin-left:auto;color:#6f6879;font-size:12px}
    .av-n em{font-style:normal} .av-n em.ok{color:#15803d;font-weight:600} .av-n em.mal{color:#c0123a;font-weight:600}
    .av-bar{height:6px;border-radius:999px;background:#ece6f1;overflow:hidden;margin-top:8px}
    .av-bar i{display:block;height:100%;background:#7b0061;border-radius:999px;transition:width .4s}
    .avance.fin .av-bar i{background:#16a34a}
    .errs{margin:0 14px 10px;padding:8px 12px;border-radius:9px;background:#fdf2f4;color:#9f1239;font-size:12px;display:flex;flex-direction:column;gap:3px}
    .conf{margin:4px 14px 14px;padding:12px 14px;border:1px solid var(--border);border-radius:12px;background:#fbfafc;font-size:12.5px;display:flex;flex-direction:column;gap:8px}
    .conf pre{margin:0;font-family:'JetBrains Mono',Consolas,monospace;font-size:11.5px;background:#fff;border:1px solid var(--border);border-radius:8px;padding:8px 10px;white-space:pre-wrap}
    .conf small{color:#6f6879;line-height:1.45}
    .conf .acc{display:flex;gap:8px;justify-content:flex-end}
    .mut{color:var(--muted);font-size:12px}
    @media(max-width:1100px){.mk{grid-template-columns:1fr}.fila .inp{width:160px}}
  `],
  template: `
    <div class="mk">
      <div class="panel">
        <div class="ph"><span class="t"><i class="pi pi-desktop"></i> Terminal de las OLT</span>
          <span class="estado" [class.on]="!!usuario.trim() && claveGuardada" [class.off]="!usuario.trim() || !claveGuardada">
            {{ usuario.trim() && claveGuardada ? 'Usuario propio: ' + usuario.trim() : 'Usa el usuario del monitoreo' }}</span></div>

        <div class="fila">
          <div class="t"><b>Terminal encendida</b><small>Apagada: nadie puede abrir la consola de las OLT (ni en Equipos ni en Omni). El monitoreo sigue igual.</small></div>
          <button type="button" class="sw" [class.on]="encendida" (click)="encendida = !encendida" [attr.aria-pressed]="encendida"><i></i></button>
        </div>
        <div class="fila">
          <div class="t"><b>Usuario de la terminal en la OLT</b><small>El usuario creado en las OLT solo para las personas. <b>Solo letras y números</b> (la OLT no acepta guion ni punto). Vacío = entra con el usuario del monitoreo.</small>
            @if (usuario.trim() && !usuarioValido()) { <small class="mal">«{{ usuario.trim() }}» no sirve en la OLT: quite el guion o el punto (por ejemplo nocterminal).</small> }</div>
          <input class="inp" [(ngModel)]="usuario" placeholder="nocterminal" autocomplete="off" [class.inp-mal]="usuario.trim() && !usuarioValido()">
        </div>
        <div class="fila">
          <div class="t"><b>Clave</b><small>{{ claveGuardada ? 'Hay una clave guardada (no se muestra). Escriba otra solo para cambiarla.' : 'Todavía no hay clave guardada.' }}</small></div>
          <input class="inp" type="password" [(ngModel)]="clave" [placeholder]="claveGuardada ? '••••••••' : 'Clave del usuario'" autocomplete="new-password">
        </div>
        <div class="fila">
          <div class="t"><b>Terminales a la vez por OLT</b><small>Para no llenar las líneas de la OLT (el monitoreo también usa algunas).</small></div>
          <input class="inp" type="number" min="1" max="4" [(ngModel)]="maximo" style="width:90px">
        </div>
        <div class="fila">
          <div class="t"><b>Cerrar sola tras (minutos sin teclear)</b><small>Libera la línea de la OLT si alguien deja la terminal abierta.</small></div>
          <input class="inp" type="number" min="1" [(ngModel)]="inactividad" style="width:90px">
        </div>
        <div class="pie">
          <button class="btn" (click)="guardar()" [disabled]="guardando()"><i class="pi pi-save"></i> {{ guardando() ? 'Guardando…' : 'Guardar' }}</button>
          @if (msg()) { <span [class]="msgMal() ? 'mal' : 'ok'">{{ msg() }}</span> }
        </div>
      </div>

      <div class="panel">
        <div class="ph"><span class="t"><i class="pi pi-server"></i> Usuario en las OLT</span>
          @if (filas().length) { <span class="cnt">{{ conUsuario() }} de {{ filas().length }} lo tienen</span> }
          <button type="button" class="btn ghost sm" style="margin-left:auto" (click)="revisar()" [disabled]="revisando() || corriendo() || !listo()">
            <i class="pi pi-refresh" [class.pi-spin]="revisando()"></i> {{ revisando() ? 'Revisando…' : 'Revisar' }}</button>
        </div>

        @if (!listo()) {
          <div class="pb ayuda">Primero guarde el usuario y la clave. Luego aquí ve en qué OLT ya existe y lo crea en todas con un botón.</div>
        } @else {
          @if (prog(); as p) {
            <div class="avance" [class.fin]="p.terminado">
              <div class="av-l1">
                <b>@if (!p.terminado) { <i class="pi pi-spin pi-spinner"></i> Creando… {{ p.hechas }} de {{ p.total }} } @else { <i class="pi pi-check-circle"></i> Terminado en {{ p.segundos }} s }</b>
                <span class="av-n"><em class="ok">{{ p.creados }} creados</em> · <em>{{ p.yaEstaban }} ya estaban</em> · <em [class.mal]="p.errores">{{ p.errores }} con error</em></span>
              </div>
              <div class="av-bar"><i [style.width.%]="p.total ? (p.hechas / p.total) * 100 : 0"></i></div>
            </div>
          }

          @if (filas().length) {
            <div class="olts">
              @for (o of filas(); track o.id) {
                <div class="olt" [title]="o.error || ''">
                  <span class="onom">{{ o.nombre }}</span>
                  <em [class]="'ost ' + o.cls">@if (o.gira) { <i class="pi pi-spin pi-spinner"></i> }{{ o.txt }}</em>
                </div>
              }
            </div>
            @if (conError().length) {
              <div class="errs">
                @for (o of conError(); track o.id) { <div><b>{{ o.nombre }}:</b> {{ o.error }}</div> }
              </div>
            }
          } @else {
            <div class="pb ayuda">{{ revisando() ? 'Revisando las OLT (show username)…' : 'Presione Revisar.' }}</div>
          }

          @if (!corriendo() && faltan() > 0) {
            @if (!confirmar()) {
              <div class="pie">
                <button class="btn" (click)="confirmar.set(true)"><i class="pi pi-users"></i> Crear en las {{ faltan() }} que faltan</button>
                <span class="mut">Las que ya lo tienen no se tocan.</span>
              </div>
            } @else {
              <div class="conf">
                <b>Se enviará a {{ faltan() }} OLT:</b>
                <pre>configure terminal
username {{ usuario.trim() }} password ******** privilege 15
end{{ '\n' }}write</pre>
                <small>Necesita el <b>Envío a la OLT</b> encendido (en Configurar OLT). Queda en el historial de cada OLT, sin la clave.</small>
                <div class="acc">
                  <button class="btn ghost" (click)="confirmar.set(false)">Cancelar</button>
                  <button class="btn" (click)="crearTodas()"><i class="pi pi-send"></i> Enviar a las OLT</button>
                </div>
              </div>
            }
          } @else if (!corriendo() && filas().length && !revisando() && !conError().length) {
            <div class="pie"><span class="ok"><i class="pi pi-check-circle"></i> Todas las OLT tienen el usuario.</span></div>
          }
          @if (msgTodas()) { <div class="pie"><span [class]="msgTodasMal() ? 'mal' : 'ok'">{{ msgTodas() }}</span></div> }
        }
      </div>
    </div>
  `,
})
export class OltTerminalConfig implements OnDestroy {
  private api = inject(NocApi);
  private registro = inject(FeedbackRegistro);
  encendida = true;
  usuario = '';
  clave = '';
  claveGuardada = false;
  maximo = 2;
  inactividad = 15;
  guardando = signal(false);
  msg = signal('');
  msgMal = signal(false);
  private existe = new Set<string>();

  // ---- usuario en todas las OLT ----
  todas = signal<any>(null);      // lo que dijo "Revisar" (show username en cada OLT)
  prog = signal<any>(null);       // avance del "crear en todas"
  revisando = signal(false);
  confirmar = signal(false);
  msgTodas = signal('');
  msgTodasMal = signal(false);
  private guardadoOk = signal(false);
  private sondeo: any;
  listo = () => this.guardadoOk();
  corriendo = computed(() => !!this.prog() && !this.prog().terminado);

  /** Una fila por OLT con su estado ya traducido (sale del avance si hay uno, si no de Revisar). */
  filas = computed<any[]>(() => {
    const p = this.prog();
    if (p?.olts?.length) {
      const t: Record<string, [string, string, boolean]> = {
        en_cola: ['cola', 'En cola', false], revisando: ['va', 'Revisando', true], creando: ['va', 'Creando', true],
        creado: ['ok', 'Creado', false], sin_verificar: ['falta', 'Creado, sin verificar', false],
        ya_estaba: ['ok', 'Ya está', false], error: ['mal', 'Error', false],
      };
      return p.olts.map((o: any) => {
        const [cls, txt, gira] = t[o.estado] || ['cola', o.estado, false];
        return { ...o, cls, txt, gira, tiene: ['creado', 'sin_verificar', 'ya_estaba'].includes(o.estado), falta: o.estado === 'error' };
      });
    }
    return (this.todas()?.olts || []).map((o: any) =>
      o.ok === false ? { ...o, cls: 'mal', txt: 'Sin lectura', tiene: false, falta: false }
        : o.existe ? { ...o, cls: 'ok', txt: 'Ya está', tiene: true, falta: false }
          : { ...o, cls: 'falta', txt: 'Falta', tiene: false, falta: true });
  });
  conUsuario = computed(() => this.filas().filter((o) => o.tiene).length);
  faltan = computed(() => this.filas().filter((o) => o.falta).length);
  conError = computed(() => this.filas().filter((o) => o.error));

  revisar() {
    this.revisando.set(true); this.msgTodas.set(''); this.confirmar.set(false); this.prog.set(null);
    this.api.oltcUsuarioTerminalTodas().subscribe({
      next: (r) => { this.revisando.set(false); this.todas.set(r); },
      error: (e: any) => { this.revisando.set(false); this.msgTodasMal.set(true); this.msgTodas.set(e?.error?.mensaje || e?.message || 'No se pudo revisar las OLT.'); },
    });
  }

  crearTodas() {
    this.confirmar.set(false); this.msgTodas.set('');
    this.api.oltcCrearUsuarioTerminalTodas().subscribe({
      next: (r) => { this.registro.marcar(); this.prog.set(r); this.seguir(); },
      error: (e: any) => { this.msgTodasMal.set(true); this.msgTodas.set(e?.error?.mensaje || e?.message || 'No se pudo crear.'); },
    });
  }

  /** Pregunta el avance cada 1,5 s hasta que termine. */
  private seguir() {
    clearTimeout(this.sondeo);
    if (!this.prog() || this.prog().terminado) return;
    this.sondeo = setTimeout(() => this.api.oltcUsuarioTerminalProgreso().subscribe({
      next: (r) => { if (r?.activo) this.prog.set(r); this.seguir(); },
      error: () => this.seguir(),
    }), 1500);
  }

  ngOnDestroy() { clearTimeout(this.sondeo); }

  constructor() {
    this.api.settings().subscribe({
      next: (s) => {
        const v = (k: string) => (s || []).find((x: any) => x.settingKey === k);
        for (const x of s || []) this.existe.add(x.settingKey);
        if (!this.existe.has('olt_terminal_user')) {
          this.msgMal.set(true);
          this.msg.set('El NOC todavía no tiene estos ajustes: reinícielo una vez para que los cree.');
          return;
        }
        this.encendida = String(v('olt_cli_terminal_enabled')?.settingValue ?? '1') !== '0';
        this.usuario = v('olt_terminal_user')?.settingValue || '';
        this.claveGuardada = !!v('olt_terminal_pass')?.settingValue;
        this.maximo = +(v('olt_terminal_max')?.settingValue || 2);
        this.inactividad = +(v('olt_terminal_inactividad_min')?.settingValue || 15);
        if (this.usuario.trim() && this.claveGuardada) {
          this.guardadoOk.set(true);
          this.api.oltcUsuarioTerminalProgreso().subscribe({
            next: (r) => { if (r?.activo && !r.terminado) { this.prog.set(r); this.seguir(); } else this.revisar(); },
            error: () => this.revisar(),
          });
        }
      },
      error: () => { this.msgMal.set(true); this.msg.set('No se pudo leer la configuración del NOC.'); },
    });
  }

  /** El ZTE solo acepta letras y números en el nombre de usuario. */
  usuarioValido() { return /^[A-Za-z][A-Za-z0-9]{2,31}$/.test(this.usuario.trim()); }

  guardar() {
    if (!this.existe.has('olt_terminal_user')) return;
    if (this.usuario.trim() && !this.usuarioValido()) {
      this.msgMal.set(true); this.msg.set('El usuario solo puede tener letras y números (sin guion ni punto).'); return;
    }
    if (this.usuario.trim() && !this.claveGuardada && !this.clave.trim()) {
      this.msgMal.set(true); this.msg.set('Falta la clave de ese usuario.'); return;
    }
    const cambios: [string, string][] = [
      ['olt_cli_terminal_enabled', this.encendida ? '1' : '0'],
      ['olt_terminal_user', this.usuario.trim()],
      ['olt_terminal_max', String(Math.max(1, Math.min(4, +this.maximo || 2)))],
      ['olt_terminal_inactividad_min', String(Math.max(1, +this.inactividad || 15))],
    ];
    if (this.clave.trim()) cambios.push(['olt_terminal_pass', this.clave.trim()]);
    if (!this.usuario.trim()) cambios.push(['olt_terminal_pass', '']);
    this.guardando.set(true); this.msg.set('');
    let faltan = cambios.length, fallo = '';
    const fin = () => {
      if (--faltan > 0) return;
      this.guardando.set(false);
      this.msgMal.set(!!fallo);
      this.msg.set(fallo ? 'No se guardó todo: ' + fallo : 'Guardado. Las terminales nuevas ya entran con este usuario.');
      if (!fallo) {
        this.claveGuardada = !!this.usuario.trim() && (this.claveGuardada || !!this.clave.trim()); this.clave = '';
        this.guardadoOk.set(!!this.usuario.trim() && this.claveGuardada);
        if (this.guardadoOk()) this.revisar();
      }
    };
    for (const [k, val] of cambios) {
      this.api.updateSetting(k, val).subscribe({ next: () => fin(), error: (e: any) => { fallo = e?.error?.mensaje || e?.message || 'error'; fin(); } });
    }
  }
}
