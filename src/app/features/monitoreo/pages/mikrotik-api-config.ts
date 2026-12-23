import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NocApi } from '../services/noc-api';

/**
 * Configuracion > MikroTik: como lee el NOC las pestanas MikroTik de Equipos.
 * Los respaldos (/export) siguen por SSH; esto es solo la lectura en pantalla.
 */
@Component({
  selector: 'app-mikrotik-api-config',
  standalone: true,
  imports: [FormsModule],
  styles: [`
    .mk{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:14px;align-items:start}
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
    .ok{color:#0b7a3b;font-weight:600;font-size:12.5px} .mal{color:#c0123a;font-weight:600;font-size:12.5px}
    .estado{display:inline-flex;align-items:center;gap:7px;font-weight:700;font-size:12.5px;padding:4px 10px;border-radius:20px}
    .estado.on{background:#f8e9f3;color:#7b0061} .estado.off{background:#f1eef4;color:#6b6577}
    .ayuda{font-size:12.5px;line-height:1.55;color:#3d3747}
    .ayuda ol{margin:6px 0 0;padding-left:18px} .ayuda li{margin-bottom:6px}
    .ayuda code{font-family:'JetBrains Mono',Consolas,monospace;font-size:11.5px;background:#f6f3f8;padding:1px 5px;border-radius:4px}
    @media(max-width:1000px){.mk{grid-template-columns:1fr}.fila .inp{width:160px}}
  `],
  template: `
    <div class="mk">
      <div class="panel">
        <div class="ph"><span class="t"><i class="pi pi-server"></i> MikroTik · lectura por API</span>
          <span class="estado" [class.on]="activo" [class.off]="!activo">{{ activo ? 'Usando API' : 'Usando SSH' }}</span></div>

        <div class="fila">
          <div class="t"><b>Leer los MikroTik por API</b>
            <small>Prendido: las pestañas de Equipos (Interfaces, ARP, Rutas…) leen por la API. Si un router no la tiene, lee por SSH solo y lo avisa.</small></div>
          <button type="button" class="sw" [class.on]="activo" (click)="activo = !activo" [attr.aria-pressed]="activo"><i></i></button>
        </div>
        <div class="fila">
          <div class="t"><b>Usuario</b><small>El usuario de solo lectura creado en los routers (grupo read, api, test).</small></div>
          <input class="inp" [(ngModel)]="usuario" autocomplete="off">
        </div>
        <div class="fila">
          <div class="t"><b>Clave</b>
            <small>{{ claveGuardada ? 'Hay una clave guardada (no se muestra). Escriba otra solo si la quiere cambiar.' : 'Todavía no hay clave guardada.' }}</small></div>
          <input class="inp" type="password" [(ngModel)]="clave" [placeholder]="claveGuardada ? '••••••••' : 'Clave del usuario'" autocomplete="new-password">
        </div>
        <div class="fila">
          <div class="t"><b>Puerto</b><small>8729 es la API cifrada (api-ssl).</small></div>
          <input class="inp" type="number" [(ngModel)]="puerto" style="width:110px">
        </div>
        <div class="fila">
          <div class="t"><b>Conexión cifrada</b><small>Déjelo prendido: sin cifrado la clave viaja a la vista (api normal, puerto 8728).</small></div>
          <button type="button" class="sw" [class.on]="tls" (click)="tls = !tls" [attr.aria-pressed]="tls"><i></i></button>
        </div>

        <div class="pie">
          <button class="btn" (click)="guardar()" [disabled]="guardando()"><i class="pi pi-save"></i> {{ guardando() ? 'Guardando…' : 'Guardar' }}</button>
          @if (msg()) { <span [class]="msgMal() ? 'mal' : 'ok'">{{ msg() }}</span> }
        </div>
      </div>

      <div class="panel">
        <div class="ph"><span class="t"><i class="pi pi-question-circle"></i> ¿Cómo sé si funciona?</span></div>
        <div class="pb ayuda">
          <ol>
            <li>Prenda el interruptor, ponga la clave y presione <b>Guardar</b>.</li>
            <li>Abra un MikroTik en <b>Equipos</b> y recargue (F5).</li>
            <li>En la tarjeta <b>Identidad</b> sale <code>API</code> (morado) si entró por la API, o <code>SSH</code> si no pudo. Pase el mouse encima para ver el motivo.</li>
          </ol>
          Los respaldos diarios siguen saliendo por SSH: la API no entrega el <code>/export</code> completo.
        </div>
      </div>
    </div>
  `,
})
export class MikrotikApiConfig {
  private api = inject(NocApi);
  activo = false;
  usuario = 'noc-api';
  clave = '';
  claveGuardada = false;
  puerto = 8729;
  tls = true;
  guardando = signal(false);
  msg = signal('');
  msgMal = signal(false);
  private existe = new Set<string>();

  constructor() { this.cargar(); }

  private cargar() {
    this.api.settings().subscribe({
      next: (s) => {
        const v = (k: string) => (s || []).find((x: any) => x.settingKey === k);
        for (const x of s || []) if (String(x.settingKey).startsWith('mk_api_')) this.existe.add(x.settingKey);
        if (!this.existe.size) {
          this.msgMal.set(true);
          this.msg.set('El NOC todavía no tiene estos ajustes: reinícielo una vez para que los cree.');
          return;
        }
        this.activo = ['1', 'true', 'si', 'sí', 'on'].includes(String(v('mk_api_activo')?.settingValue || '').toLowerCase());
        this.usuario = v('mk_api_user')?.settingValue || 'noc-api';
        this.claveGuardada = !!v('mk_api_pass')?.settingValue;
        this.puerto = +(v('mk_api_puerto')?.settingValue || 8729);
        this.tls = String(v('mk_api_tls')?.settingValue ?? '1') !== '0';
      },
      error: () => { this.msgMal.set(true); this.msg.set('No se pudo leer la configuración del NOC.'); },
    });
  }

  guardar() {
    if (!this.existe.size) return;
    if (this.activo && !this.claveGuardada && !this.clave.trim()) {
      this.msgMal.set(true); this.msg.set('Falta la clave del usuario.'); return;
    }
    const cambios: [string, string][] = [
      ['mk_api_activo', this.activo ? '1' : '0'],
      ['mk_api_user', (this.usuario || 'noc-api').trim()],
      ['mk_api_puerto', String(+this.puerto || 8729)],
      ['mk_api_tls', this.tls ? '1' : '0'],
    ];
    if (this.clave.trim()) cambios.push(['mk_api_pass', this.clave.trim()]);
    this.guardando.set(true); this.msg.set('');
    let faltan = cambios.length, fallo = '';
    for (const [k, val] of cambios) {
      this.api.updateSetting(k, val).subscribe({
        next: () => fin(),
        error: (e: any) => { fallo = e?.error?.mensaje || e?.message || 'error'; fin(); },
      });
    }
    const fin = () => {
      if (--faltan > 0) return;
      this.guardando.set(false);
      this.msgMal.set(!!fallo);
      this.msg.set(fallo ? 'No se guardó todo: ' + fallo : 'Guardado. Abra un MikroTik y recargue para ver si dice API.');
      if (!fallo && this.clave.trim()) { this.claveGuardada = true; this.clave = ''; }
    };
  }
}
