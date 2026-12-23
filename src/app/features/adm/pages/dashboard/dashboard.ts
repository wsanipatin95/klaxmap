import { CommonModule } from '@angular/common';
import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ENVIRONMENT } from 'src/app/core/config/environment.token';
import { SessionStore } from '../../../seg/store/session.store';
import { NocApi } from '../../../monitoreo/services/noc-api';

interface Acceso {
  titulo: string;
  texto: string;
  icono: string;
  ruta: string;
  queryParams?: Record<string, string>;
}

interface Grupo {
  titulo: string;
  accesos: Acceso[];
}

/**
 * Inicio de KLAX: saludo, estado de la red en vivo (si la empresa usa el NOC) y accesos
 * directos a lo que de verdad se usa. Nada de textos de propaganda: lo que se ve aca
 * sirve para trabajar.
 */
@Component({
  selector: 'app-dashboard',
  imports: [CommonModule, RouterModule],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard implements OnDestroy {
  private readonly env = inject(ENVIRONMENT);
  private readonly session = inject(SessionStore);
  private readonly noc = inject(NocApi);

  readonly usaNoc = this.env.company === 'inno';
  readonly usuario = computed(() => this.session.user()?.username ?? '');
  readonly ahora = signal(new Date());

  readonly saludo = computed(() => {
    const h = this.ahora().getHours();
    return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  });
  readonly fecha = computed(() => {
    const t = this.ahora().toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  });
  readonly hora = computed(() => this.ahora().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }));

  // ---------------- estado de la red (NOC) ----------------
  readonly equipos = signal<any[] | null>(null);
  readonly errorRed = signal(false);
  readonly actualizado = signal<Date | null>(null);

  private readonly red = computed(() => (this.equipos() || []).filter((d) => d.device_type !== 'energia'));
  private readonly energia = computed(() => (this.equipos() || []).filter((d) => d.device_type === 'energia'));

  readonly enLinea = computed(() => this.red().filter((d) => d.status === 'up').length);
  readonly totalRed = computed(() => this.red().length);
  readonly caidos = computed(() => this.red().filter((d) => d.status === 'down'));
  readonly olts = computed(() => this.red().filter((d) => d.device_type === 'olt'));
  readonly oltsArriba = computed(() => this.olts().filter((d) => d.status === 'up').length);
  readonly sinLuz = computed(() => this.energia().filter((d) => d.status === 'down' && d.energia_rol !== 'generador'));
  readonly generadores = computed(() => this.energia().filter((d) => d.status === 'encendido'));
  readonly pctRed = computed(() => (this.totalRed() ? Math.round((this.enLinea() / this.totalRed()) * 100) : 0));
  readonly atencion = computed(() => [
    ...this.caidos().map((d) => ({ d, tipo: 'caido', txt: 'Sin respuesta' })),
    ...this.sinLuz().map((d) => ({ d, tipo: 'luz', txt: 'Sin luz' })),
    ...this.generadores().map((d) => ({ d, tipo: 'gen', txt: 'Generador encendido' })),
  ]);

  private timer: any;
  private reloj = setInterval(() => this.ahora.set(new Date()), 30_000);

  // ---------------- accesos por empresa ----------------
  readonly grupos: Grupo[] = this.armarGrupos();

  constructor() {
    if (this.usaNoc) {
      this.cargarRed();
      this.timer = setInterval(() => this.cargarRed(), 60_000);
    }
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
    clearInterval(this.reloj);
  }

  cargarRed() {
    this.noc.devices().subscribe({
      next: (d) => { this.equipos.set(d || []); this.errorRed.set(false); this.actualizado.set(new Date()); },
      error: () => this.errorRed.set(true),
    });
  }

  haceTxt(): string {
    const a = this.actualizado();
    if (!a) return '';
    const s = Math.round((this.ahora().getTime() - a.getTime()) / 1000);
    return s < 60 ? 'recién' : `hace ${Math.round(s / 60)} min`;
  }

  private armarGrupos(): Grupo[] {
    const c = this.env.company;
    if (c === 'inno') {
      const g: Grupo[] = [
        {
          titulo: 'Red y clientes',
          accesos: [
            { titulo: 'Equipos', texto: 'Bordes, cores, OLT y energía en vivo', icono: 'pi pi-server', ruta: '/app/monitoreo/equipos' },
            { titulo: 'Clientes ONU', texto: 'Potencia y estado de cada cliente', icono: 'pi pi-users', ruta: '/app/monitoreo/clientes' },
            { titulo: 'Alertas', texto: 'Lo que se cayó y lo que se recuperó', icono: 'pi pi-exclamation-triangle', ruta: '/app/monitoreo/alertas' },
            { titulo: 'Salud GPON', texto: 'Clientes OK, en riesgo y sin servicio por OLT', icono: 'pi pi-chart-bar', ruta: '/app/monitoreo/salud-gpon' },
          ],
        },
        {
          titulo: 'Mapas',
          accesos: [
            { titulo: 'Mapa de red', texto: 'Fibra, cajas NAP y elementos', icono: 'pi pi-map', ruta: '/app/mapa/home' },
            { titulo: 'Red operativa', texto: 'Recorrido de la red (beta)', icono: 'pi pi-sitemap', ruta: '/app/mapa-red-beta' },
            { titulo: 'Cobertura', texto: 'Cajas NAP y clientes por zona', icono: 'pi pi-map-marker', ruta: '/app/cobertura/home' },
            { titulo: 'Topología', texto: 'Cómo se conectan los equipos', icono: 'pi pi-share-alt', ruta: '/app/monitoreo/topologia' },
          ],
        },
      ];
      if (this.session.hasCompanyPrivilege('ram_red_red'))
        g[1].accesos.push({ titulo: 'Historial', texto: 'Quién cambió qué y cuándo', icono: 'pi pi-history', ruta: '/app/adm/auditoria' });
      return g;
    }
    if (c === 'dumax') {
      return [{
        titulo: 'Operación',
        accesos: [
          { titulo: 'Importación', texto: 'Cargar y ordenar información', icono: 'pi pi-upload', ruta: '/app/importacion/' },
          { titulo: 'Vehículos', texto: 'Flota, seguimiento y control', icono: 'pi pi-car', ruta: '/app/vehiculos/' },
        ],
      }];
    }
    if (c === 'klax') {
      return [{
        titulo: 'Operación',
        accesos: [{ titulo: 'Backups', texto: 'Respaldos y su estado', icono: 'pi pi-database', ruta: '/app/backups/' }],
      }];
    }
    return [];
  }
}
