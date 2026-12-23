import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AccesoService } from '../../../core/services/acceso.service';
import { TiemposConfig } from './tiempos';
import { Notificaciones } from './notificaciones';
import { SaludGponConfig } from './salud-gpon-config';
import { OltConfig } from './olt-config';
import { CatalogoComandos } from './catalogo-comandos';
import { LabSnmp } from './lab-snmp';
import { MikrotikApiConfig } from './mikrotik-api-config';
import { OltTerminalConfig } from './olt-terminal-config';

/**
 * Página única de Configuración con pestañas. Agrupa los módulos configurables
 * (Tiempos, Notificaciones y a futuro Umbrales/Seguridad) en un solo lugar.
 */
@Component({
  selector: 'app-configuracion',
  standalone: true,
  imports: [TiemposConfig, Notificaciones, SaludGponConfig, OltConfig, CatalogoComandos, LabSnmp, MikrotikApiConfig, OltTerminalConfig],
  template: `
    <div class="tools">
      <span class="pg-title" style="font-size:16px"><i class="pi pi-cog"></i> Configuración</span>
    </div>

    <div class="ctabs">
      <button [class.on]="tab()==='tiempos'" (click)="tab.set('tiempos')"><i class="pi pi-clock"></i> Tiempos</button>
      <button [class.on]="tab()==='gpon'" (click)="tab.set('gpon')"><i class="pi pi-heart"></i> Monitoreo y alertas</button>
      <button [class.on]="tab()==='notif'" (click)="tab.set('notif')"><i class="pi pi-bell"></i> Notificaciones</button>
      @if (puedeOperarOlt()) {
        <button [class.on]="tab()==='olt'" (click)="tab.set('olt')"><i class="pi pi-wrench"></i> Configurar OLT</button>
      }
      <button [class.on]="tab()==='catalogo'" (click)="tab.set('catalogo')"><i class="pi pi-file"></i> Catálogo de comandos</button>
      <button [class.on]="tab()==='mk'" (click)="tab.set('mk')"><i class="pi pi-server"></i> MikroTik</button>
      <button [class.on]="tab()==='oltterm'" (click)="tab.set('oltterm')"><i class="pi pi-desktop"></i> Terminal OLT</button>
      <button [class.on]="tab()==='lab'" (click)="tab.set('lab')"><i class="pi pi-search"></i> Lab SNMP</button>
    </div>

    @if (tab() === 'tiempos') { <app-tiempos /> }
    @else if (tab() === 'gpon') { <app-salud-gpon-config /> }
    @else if (tab() === 'olt' && puedeOperarOlt()) { <app-olt-config /> }
    @else if (tab() === 'catalogo') { <app-catalogo-comandos /> }
    @else if (tab() === 'lab') { <app-lab-snmp /> }
    @else if (tab() === 'mk') { <app-mikrotik-api-config /> }
    @else if (tab() === 'oltterm') { <app-olt-terminal-config /> }
    @else { <app-notificaciones /> }
  `,
  styles: [`
    .ctabs { display:flex; gap:6px; margin-bottom:14px; border-bottom:1px solid var(--border); }
    .ctabs button { border:none; background:none; padding:9px 16px; font-size:13.5px; font-weight:600;
                    color:var(--muted); cursor:pointer; border-bottom:2px solid transparent; margin-bottom:-1px; }
    .ctabs button.on { color:#7b0061; border-bottom-color:#7b0061; }
  `],
})
export class Configuracion {
  private acceso = inject(AccesoService);

  tab = signal<'tiempos' | 'gpon' | 'notif' | 'olt' | 'catalogo' | 'lab' | 'mk' | 'oltterm'>('tiempos');

  /** Se puede llegar directo a una pestaña: /configuracion?tab=oltterm */
  constructor() {
    const t = inject(ActivatedRoute).snapshot.queryParamMap.get('tab');
    if (t && ['tiempos', 'gpon', 'notif', 'olt', 'catalogo', 'lab', 'mk', 'oltterm'].includes(t)) this.tab.set(t as any);
  }

  /**
   * Configurar OLT es la unica pestaña que ESCRIBE en produccion, asi que no se le
   * muestra a cualquiera: se pide el mismo privilegio que el NOC exige en el servidor
   * (olt_privilegio, por defecto NOC_OLT_CONFIG).
   *
   * Esto solo OCULTA: el candado de verdad esta en el NOC, que le pregunta al ERP los
   * privilegios del usuario del token. Si alguien llama la API a mano, igual se come un
   * 403; esconder el boton es para no ofrecer lo que no va a funcionar.
   */
  readonly puedeOperarOlt = computed(() => this.acceso.tienePrivilegio('NOC_OLT_CONFIG'));
}
