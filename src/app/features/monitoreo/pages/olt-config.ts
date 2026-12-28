import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NocApi, OnuRow, ZteOltRow } from '../services/noc-api';
import { NocNotify } from '../services/noc-notify';
import { ConfirmarService } from '../../../core/feedback/confirmar.service';
import { FeedbackRegistro } from '../../../core/feedback/feedback-registro';

/**
 * Configurar OLT = módulo de la OLT en general (2026-11-16).
 *
 * Todo lo que se LEE sale por SNMP (barrido del NOC + lecturas en vivo); todo lo que se
 * ESCRIBE es un botón con plantilla del NOC (vista previa, confirmación, permiso, registro).
 * Nada de consola.
 *
 *   Resumen · Puertos PON · Tarjetas · VLAN y perfiles · Sistema · Historial
 *
 * Los botones de CLIENTE (reiniciar ONU, cortar, desenganchar, activar...) NO van aquí: se
 * usan desde Omni y el legacy con GET /api/olt-config/botonera/{onuId}. La versión de esta
 * pantalla con la botonera del cliente quedó en olt-config.ts.bak_cliente como referencia.
 */
type Tab = 'puertos' | 'planes' | 'tarjetas' | 'red' | 'sistema' | 'singuardar' | 'usuarios' | 'sesiones' | 'historial';

interface PuertoFila {
  nombre: string; shelf: number; slot: number; port: number;
  total: number; enLinea: number; caidas: number; los: number; libres: number;
  laser: number | null; bajada: number | null; subida: number | null;
}

@Component({
  selector: 'app-olt-config',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
  <div class="oc">

    @if (estado() && estado().puedeOperar === false) {
      <div class="oc-alert"><i class="pi pi-lock"></i>
        <span><b>Tu usuario no puede operar la OLT.</b> Puedes ver el estado, pero no ejecutar acciones. El permiso se asigna en el ERP.</span>
      </div>
    }

    <!-- OLT -->
    <div class="oc-bar">
      <h1 class="oc-tit"><i class="pi pi-server"></i> Configurar OLT</h1>
      <div class="oc-field oc-olt">
        <i class="pi pi-server"></i>
        <select [ngModel]="oltId()" (ngModelChange)="elegirOlt($event)">
          <option [ngValue]="null">Selecciona la OLT</option>
          @for (o of olts(); track o.id) { <option [ngValue]="o.id">{{ o.name }}</option> }
        </select>
      </div>
      @if (olt(); as o) {
        <div class="oc-olt-meta">
          <span><i class="pi pi-globe"></i> <span class="mono">{{ o.host }}</span></span>
          <span><i class="pi pi-microchip"></i> {{ o.model || 'C300' }} · {{ familia() || '—' }}</span>
          <span [class.warn]="viejo(ultimaLectura())" [title]="'Última lectura SNMP de sus ONU. Último barrido completo: ' + hace(o.lastSnmpAt) + '.'">
            <i class="pi pi-clock"></i> Leída {{ hace(ultimaLectura()) }}</span>
          @if (!viejo(ultimaLectura()) && viejo(o.lastSnmpAt)) {
            <span class="oc-parcial" title="La OLT es grande y su barrido se corta por tiempo: las ONU se leen por partes en cada vuelta. Los datos están al día; solo el barrido COMPLETO de una sola vez no termina.">
              <i class="pi pi-info-circle"></i> por partes</span>
          }
        </div>
        <label class="oc-liv" [class.on]="o.snmpLiviano"
               title="Para OLT que se saturan y pierden la gestión: estado y potencia cada 15 min, sin tráfico, consumo ni identidad, y si la OLT no contesta el NOC no la sigue consultando.">
          <input type="checkbox" [checked]="!!o.snmpLiviano" [disabled]="livianoEnviando()" (change)="cambiarLiviano(o, $any($event.target).checked)">
          <i></i> Modo liviano
        </label>
        <button type="button" class="oc-btn ghost" (click)="recargar(true)" [disabled]="cargando()">
          <i class="pi pi-refresh" [class.oc-spin]="cargando()"></i> Leer ahora
        </button>
      }
      <button type="button" class="oc-switch" [class.on]="writeEnabled()" (click)="toggleWrite()"
              title="Habilita las acciones que cambian algo en la OLT. Se apaga solo tras unos minutos sin uso.">
        <span class="knob"></span>
        <span class="lbl">
          <b>Envío a la OLT</b>
          <small>{{ writeEnabled() ? 'Encendido · las acciones se pueden enviar' : 'Apagado · solo consulta' }}</small>
        </span>
      </button>
    </div>

    @if (!olt()) {
      <section class="oc-card oc-empty">
        <div class="em-ic"><i class="pi pi-server"></i></div>
        <b>Selecciona una OLT</b>
        <span>Verás su estado por SNMP (puertos, tarjetas, clientes) y las acciones de configuración.</span>
      </section>
    } @else {
      <!-- Solo se alarma si de verdad no llegan lecturas. Una OLT grande cuyo barrido completo se
           corta por tiempo igual se lee por partes: eso no es "sin SNMP". -->
      @if (viejo(ultimaLectura())) {
        <div class="oc-stale"><i class="pi pi-exclamation-circle"></i>
          <span><b>Sin lectura SNMP desde {{ hace(ultimaLectura()) }}.</b> Los números son de la última lectura buena.</span>
        </div>
      }

      <!-- PESTAÑAS -->
      <nav class="oc-tabs">
        @for (t of tabs; track t.id) {
          <button type="button" [class.on]="tab()===t.id" (click)="irTab(t.id)">
            <i [class]="'pi ' + t.icono"></i> {{ t.label }}
            @if (t.id === 'puertos') { <em>{{ puertos().length }}</em> }
            @if (t.id === 'tarjetas' && tarjetasLista().length) { <em>{{ tarjetasLista().length }}</em> }
            @if (t.id === 'singuardar' && sg()?.cambios) { <em class="warn">{{ sg()!.cambios }}</em> }
          </button>
        }
      </nav>

      <!-- ===================== PUERTOS PON ===================== -->
      @if (tab() === 'puertos') {
        <section class="oc-card">
          <header class="oc-ch">
            <h2>Puertos PON</h2>
            <div class="oc-slots">
              <button type="button" [class.on]="slotFiltro() === null" (click)="slotFiltro.set(null)">Todos</button>
              @for (sl of slots(); track sl) {
                <button type="button" [class.on]="slotFiltro() === sl" (click)="slotFiltro.set(sl)">Slot {{ sl }}</button>
              }
            </div>
          </header>
          <div class="pp-cuerpo">
            @for (g of gruposPuertos(); track g.slot) {
              <div class="pp-slot">
                <div class="pp-sh">
                  <b>Slot {{ g.slot }}</b>
                  <span>{{ g.puertos.length }} puertos</span><i>·</i>
                  <span>{{ g.total }} clientes</span><i>·</i>
                  <span class="on">{{ g.enLinea }} en línea</span>
                  @if (g.total - g.enLinea > 0) { <i>·</i><span class="off">{{ g.total - g.enLinea }} fuera</span> }
                </div>
                <div class="pp-grid">
                  @for (p of g.puertos; track p.nombre) {
                    <div class="pp" [class.vacio]="!p.total" [class.alerta]="p.total && (p.total - p.enLinea) / p.total >= 0.3">
                      <div class="pp-l1">
                        <b class="mono">{{ p.nombre }}</b>
                        <span class="pp-acc">
                          @for (b of botonesPuerto(); track b.accion) {
                            <button type="button" [class]="'pp-ib ' + b.danger" (click)="abrir(b, p)" [title]="corto(b.accion) + ' el puerto ' + p.nombre">
                              <i [class]="'pi ' + icono(b.accion)"></i></button>
                          }
                        </span>
                      </div>
                      @if (p.total) {
                        <div class="pp-l2"><b>{{ p.enLinea }}</b><small>/ {{ p.total }} en línea</small>
                          @if (p.los) { <em class="pp-los" title="Sin señal (LOS)">{{ p.los }} LOS</em> }</div>
                        <div class="pp-bar"><i [style.width.%]="(p.enLinea / p.total) * 100"></i></div>
                      } @else {
                        <div class="pp-l2"><small>Sin clientes</small></div>
                        <div class="pp-bar"></div>
                      }
                    </div>
                  }
                </div>
              </div>
            } @empty {
              <div class="oc-none">Sin puertos.</div>
            }
          </div>
        </section>
      }

      <!-- ===================== TARJETAS ===================== -->
      @if (tab() === 'tarjetas') {
        <section class="oc-card">
          <header class="oc-ch">
            <h2>Tarjetas</h2>
            <span class="mut">Temperatura leída en vivo por SNMP {{ tarjetasEn() ? '· ' + hace(tarjetasEn()) : '' }}</span>
            <button type="button" class="oc-btn ghost sm" style="margin-left:auto" (click)="leerTarjetas()" [disabled]="leyendoTarjetas()">
              <i class="pi pi-refresh" [class.oc-spin]="leyendoTarjetas()"></i> Leer
            </button>
          </header>
          @if (tarjetasMsg()) { <div class="oc-stale inner"><i class="pi pi-info-circle"></i><span>{{ tarjetasMsg() }}</span></div> }
          <div class="tj">
            <div class="tj-f tj-th"><span>Slot</span><span>Tipo</span><span>Temperatura</span><span>Clientes</span><span></span></div>
            @for (t of tarjetasLista(); track t.slot) {
              <div class="tj-f">
                <b>Slot {{ t.slot }}</b>
                <span class="mut">{{ t.pon ? 'GPON · ' + t.pon + ' puertos' : 'Control / uplink' }}</span>
                <span><em [class]="'tj-temp ' + claseTemp(t.temp)">{{ t.temp ?? '—' }}<small>°C</small></em></span>
                <span class="tj-cli">
                  @if (t.clientes) {
                    <b>{{ t.enLinea }}</b><small>/ {{ t.clientes }} en línea</small>
                    <span class="pp-bar" style="width:110px"><i [style.width.%]="(t.enLinea / t.clientes) * 100"></i></span>
                  } @else { <small class="mut">Sin clientes</small> }
                </span>
                <span style="text-align:right">
                  @if (botonTarjeta(); as b) {
                    <button type="button" class="oc-btn ghost sm" (click)="abrir(b, null, t.slot)"><i [class]="'pi ' + icono(b.accion)"></i> Reiniciar</button>
                  }
                </span>
              </div>
            } @empty {
              <div class="oc-none">{{ leyendoTarjetas() ? 'Leyendo tarjetas…' : 'Sin datos de tarjetas.' }}</div>
            }
          </div>
        </section>
      }

      <!-- ===================== VLAN Y PERFILES ===================== -->
      @if (tab() === 'red') {
        <section class="oc-card">
          <header class="oc-ch"><h2>VLAN y perfiles de tráfico</h2>
            <span class="mut">Se crean en la OLT; no cambian a ningún cliente.</span></header>
          <div class="oc-acts">
            @for (b of botonesDe(['crear_vlan','vlan_uplink','perfil_subida','perfil_bajada']); track b.accion) {
              <button type="button" [class]="'oc-act ' + b.danger" (click)="abrir(b)">
                <span class="ic"><i [class]="'pi ' + icono(b.accion)"></i></span>
                <span class="tx"><b>{{ b.name }}</b><small>{{ descripcion(b.accion) }}</small></span>
                @if (!b.validado) { <span class="tag">Sin probar</span> }
              </button>
            }
          </div>
          <div class="oc-note-foot"><i class="pi pi-info-circle"></i>
            La lista de VLAN y perfiles que ya existen en la OLT todavía no se puede leer por SNMP (no hay OID validado).</div>
        </section>
      }

      <!-- ===================== SISTEMA ===================== -->
      @if (tab() === 'sistema') {
        <section class="oc-card">
          <header class="oc-ch"><h2>Sistema</h2><span class="mut">{{ olt()!.name }}</span></header>
          <div class="oc-acts">
            @for (b of botonesDe(['guardar','rogue_detect','reboot_olt']); track b.accion) {
              <button type="button" [class]="'oc-act ' + b.danger" (click)="abrir(b)">
                <span class="ic"><i [class]="'pi ' + icono(b.accion)"></i></span>
                <span class="tx"><b>{{ b.name }}</b><small>{{ descripcion(b.accion) }}</small></span>
                @if (!b.validado) { <span class="tag">Sin probar</span> }
              </button>
            }
            <a class="oc-act baja" routerLink="/app/monitoreo/backup">
              <span class="ic"><i class="pi pi-save"></i></span>
              <span class="tx"><b>Respaldos de configuración</b><small>Copias de la configuración de la OLT</small></span>
            </a>
          </div>
        </section>
      }

      <!-- ===================== SIN GUARDAR ===================== -->
      @if (tab() === 'singuardar') {
        <section class="oc-card">
          <header class="oc-ch">
            <h2>Cambios sin guardar</h2>
            <span class="mut">Último guardado: {{ sg()?.ultimoGuardado ? fmt(sg()!.ultimoGuardado!) + ' · ' + hace(sg()!.ultimoGuardado) : 'sin registro' }}</span>
            <span class="sg-sp"></span>
            <button type="button" class="oc-btn ghost sm" (click)="cargarSinGuardar()"><i class="pi pi-refresh"></i> Actualizar</button>
          </header>
          @if (!sg()?.filas?.length) {
            <div class="oc-none">Todo lo que se configuró en esta OLT ya está guardado.</div>
          } @else {
            @if (hayPerdidos()) {
              <div class="sg-alert"><i class="pi pi-exclamation-triangle"></i>
                <span>La OLT se reinició y estos cambios <b>no estaban guardados</b>: ya no están en la OLT. Revísalos y reaplícalos.</span></div>
            }
            <div class="oc-table tall">
              <table>
                <thead><tr>
                  <th style="width:36px"><input type="checkbox" [checked]="todosSel()" (change)="selTodos($any($event.target).checked)"></th>
                  <th style="width:110px">Hora</th><th style="width:210px">Quién</th><th>Comando</th>
                </tr></thead>
                <tbody>
                  @for (f of sg()!.filas; track f.id) {
                    <tr class="nohover" [class.sg-nav]="!f.es_cambio">
                      <td><input type="checkbox" [checked]="sel().has(f.id)" (change)="toggleSel(f.id)"></td>
                      <td class="mono">{{ fmt(f.ejecutado_en) }}</td>
                      <td>
                        @if (f.quien) {
                          <b>{{ f.quien }}</b>@if (f.accion) { <span class="mut" style="font-size:11px"> · {{ f.accion }}</span> }
                        } @else {
                          <span class="mut" title="No aparece en el historial de nuestros sistemas: se hizo con esta cuenta de la OLT por fuera (CLI directo u otro sistema).">{{ f.usuario || '—' }} <span style="font-size:11px">(cuenta OLT)</span></span>
                        }
                      </td>
                      <td class="mono sg-cmd">{{ f.comando }} @if (f.perdido) { <span class="badge">Perdido</span> }</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            @if (sgPrevia(); as pv) {
              <div class="sg-prev">
                <b>Se mandará a la OLT, en este orden:</b>
                <pre>{{ pv.join('\n') }}</pre>
              </div>
            }
            @if (sgResultado(); as r) {
              <div class="oc-result" [class.ok]="r.ok"><i [class]="'pi ' + (r.ok ? 'pi-check-circle' : 'pi-times-circle')"></i>
                <div><b>{{ r.ok ? 'Cambios reaplicados' : 'No se pudo reaplicar' }}</b><small>{{ r.error || '' }}</small></div></div>
            }
            <div class="sg-foot">
              <span class="mut">{{ sel().size }} de {{ sg()!.filas.length }} líneas · {{ sg()!.cambios }} cambios</span>
              @if (!writeEnabled()) { <span class="blk">Para reaplicar, activa el envío de comandos a la OLT.</span> }
              <span class="sg-sp"></span>
              <button type="button" class="oc-btn ghost sm" [disabled]="!sel().size || sgCorriendo()" (click)="descartarSel()">Marcar como resuelto</button>
              @if (!sgPrevia()) {
                <button type="button" class="oc-btn ghost sm" [disabled]="!sel().size || sgCorriendo()" (click)="verPreviaSg()"><i class="pi pi-eye"></i> Ver lo que se mandará</button>
              } @else {
                <button type="button" class="oc-btn solid media sm" [disabled]="!sel().size || sgCorriendo() || !writeEnabled()" (click)="reaplicar()">
                  <i class="pi" [class.pi-replay]="!sgCorriendo()" [class.pi-spinner]="sgCorriendo()" [class.oc-spin]="sgCorriendo()"></i> Confirmar y reaplicar</button>
              }
            </div>
          }
        </section>
      }

      <!-- ===================== PLANES (profile traffic NNN-MBPS) ===================== -->
      @if (tab() === 'planes') {
        <section class="oc-card">
          <header class="oc-ch"><h2>Planes de esta OLT</h2>
            @if (pl(); as p) { <span class="mut">{{ p.planes.length }} planes · {{ totalClientesPlanes() }} clientes</span> }
            <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="oc-btn ghost" (click)="cargarPlanes(true)" [disabled]="plCargando()" [title]="pl()?.leidoHaceS ? 'Leído hace ' + minTxt(pl()!.leidoHaceS) + '. Vuelve a preguntar a la OLT.' : 'Vuelve a preguntar a la OLT.'"><i class="pi pi-refresh" [class.pi-spin]="plCargando()"></i> {{ plCargando() ? 'Leyendo… ' + plSeg() + ' s' : 'Leer de nuevo' }}</button>
              <button type="button" class="oc-btn ghost" (click)="compararPlanes()" [disabled]="cmpCargando()"><i class="pi pi-table" [class.pi-spin]="cmpCargando()"></i> {{ cmpCargando() ? 'Leyendo todas…' : 'Comparar todas las OLT' }}</button>
              <button type="button" class="oc-btn solid" (click)="nuevoPlan()"><i class="pi pi-plus"></i> Nuevo plan</button>
            </div>
          </header>
          <div class="note" style="margin:12px 18px 0"><i class="pi pi-info-circle"></i>
            <span>Un plan es la velocidad de <b>bajada</b> (<span class="mono">profile traffic NNN-MBPS</span>). La ONU lo usa en <span class="mono">gemport 1 traffic-limit downstream</span>; la subida es la del perfil general <span class="mono">GENERICO-001</span>.</span></div>

          @if (plError()) { <div class="note err" style="margin:12px 18px"><i class="pi pi-exclamation-circle"></i><span>{{ plError() }}</span></div> }
          @if (pl(); as p) {
            @if (p.sinPerfil?.length) {
              <div class="note warn" style="margin:12px 18px 0"><i class="pi pi-exclamation-triangle"></i>
                <span>Hay clientes con un plan que <b>no existe</b> en la OLT:
                  @for (x of p.sinPerfil; track x.nombre) { <b class="mono">{{ x.nombre }}</b> ({{ x.clientes }}) }</span></div>
            }
            <div class="oc-table tall" style="margin-top:12px">
              <table>
                <thead><tr><th>Plan</th><th>Perfil en la OLT</th><th>Garantizado</th><th>Máximo</th><th>Clientes</th><th style="width:220px"></th></tr></thead>
                <tbody>
                  @for (x of p.planes; track x.nombre) {
                    <tr class="nohover">
                      <td><b style="font-size:14px">{{ x.mbps }} Mbps</b></td>
                      <td class="mono">{{ x.nombre }}</td>
                      <td class="mono">{{ mbpsTxt(x.sir) }}</td>
                      <td class="mono">{{ mbpsTxt(x.pir) }}</td>
                      <td>@if (x.clientes) { <b>{{ x.clientes }}</b> } @else { <span class="mut">ninguno</span> }</td>
                      <td style="text-align:right;white-space:nowrap">
                        <button type="button" class="oc-btn sm ghost" (click)="editarPlan(x)"><i class="pi pi-pencil"></i> Cambiar velocidad</button>
                        @if (!x.clientes) { <button type="button" class="oc-btn sm ghost" style="margin-left:6px" (click)="plBorrar.set(x)" title="Borrar este plan (nadie lo usa)"><i class="pi pi-trash"></i></button> }
                      </td>
                    </tr>
                  } @empty { <tr class="nohover"><td colspan="6" class="mut">La OLT no tiene planes NNN-MBPS.</td></tr> }
                </tbody>
              </table>
            </div>
            @if (p.otros?.length) {
              <details class="pl-otros"><summary>Otros perfiles ({{ p.otros.length }}): nombres que no son del estilo NNN-MBPS. Solo se muestran.</summary>
                <div class="oc-table"><table>
                  <thead><tr><th>Perfil</th><th>Garantizado</th><th>Máximo</th><th>Clientes</th></tr></thead>
                  <tbody>@for (x of p.otros; track x.nombre) {
                    <tr class="nohover"><td class="mono">{{ x.nombre }}</td><td class="mono">{{ mbpsTxt(x.sir) }}</td><td class="mono">{{ mbpsTxt(x.pir) }}</td><td>{{ x.clientes || '—' }}</td></tr>
                  }</tbody></table></div>
              </details>
            }
          } @else if (!plError()) {
            @if (plCargando()) {
              <div class="pl-espera">
                <i class="pi pi-spin pi-spinner"></i>
                <div>
                  <b>Leyendo los planes de la OLT… {{ plSeg() }} s</b>
                  <span>La OLT arma su configuración completa para buscar los planes y los clientes que los usan.
                    En una OLT grande tarda 1 a 3 minutos. Después queda guardado 10 min y abre al instante.</span>
                  <div class="pl-bar"><i [style.width.%]="plSeg() >= 180 ? 100 : (plSeg() / 180) * 100"></i></div>
                </div>
              </div>
            } @else {
              <div class="mut" style="padding:20px 18px">Elija la OLT arriba.</div>
            }
          }

          <!-- Comparacion entre OLT -->
          @if (cmp(); as c) {
            <div class="pl-cmp">
              <header class="oc-ch"><h2>Planes en todas las OLT</h2><span class="mut">✓ = lo tiene (clientes que lo usan) · — = falta</span>
                <button type="button" class="oc-x" style="margin-left:auto" (click)="cmp.set(null)"><i class="pi pi-times"></i></button></header>
              <div class="oc-table tall"><table>
                <thead><tr><th>Plan</th>@for (o of c.olts; track o.id) { <th class="pl-col" [title]="o.nombre">{{ oltCorta(o.nombre) }}</th> }<th></th></tr></thead>
                <tbody>
                  @for (f of c.filas; track f.nombre) {
                    <tr class="nohover">
                      <td><b>{{ f.mbps }} Mbps</b> <span class="mono mut">{{ f.nombre }}</span></td>
                      @for (o of c.olts; track o.id) {
                        <td class="pl-col">
                          @if (!o.ok) { <span class="mut" [title]="o.error">?</span> }
                          @else if (f.en[o.id]) { <span class="pl-si" [title]="'sir ' + f.en[o.id].sir + ' · pir ' + f.en[o.id].pir">✓ <small>{{ f.en[o.id].clientes || '' }}</small></span> }
                          @else { <span class="pl-no">—</span> }
                        </td>
                      }
                      <td style="text-align:right">@if (f.faltan.length) { <button type="button" class="oc-btn sm ghost" (click)="crearEnFaltantes(f)"><i class="pi pi-plus"></i> Crear en {{ f.faltan.length }}</button> }</td>
                    </tr>
                  }
                </tbody></table></div>
            </div>
          }
        </section>
      }

      <!-- ===================== SESIONES (show users) ===================== -->
      @if (tab() === 'sesiones') {
        <section class="oc-card">
          <header class="us-head">
            <div class="us-tit"><h2>Conectados a la OLT ahora</h2>
              @if (ses(); as x) { <span class="us-cnt">{{ x.sesiones.length }}</span> }</div>
            <button type="button" class="oc-btn" style="margin-left:auto" (click)="cargarSesiones()" [disabled]="sesCargando()">
              <i class="pi pi-refresh" [class.pi-spin]="sesCargando()"></i> {{ sesCargando() ? 'Leyendo…' : 'Leer de nuevo' }}</button>
          </header>
          @if (sesError()) {
            <div class="oc-alert" style="margin:14px 18px"><i class="pi pi-exclamation-circle"></i><span>{{ sesError() }}</span></div>
          } @else if (ses(); as x) {
            @if (colgadas() > 0) {
              <div class="us-strip warn"><i class="pi pi-exclamation-triangle"></i>
                <span><b>{{ colgadas() }} sesión(es) llevan más de 15 min sin uso</b> y ocupan una línea de la OLT. Se cierran solas cuando la OLT tenga su tiempo de cierre por inactividad.</span></div>
            }
            <div class="us-tabla">
              <div class="ss-fila us-th"><span>Línea</span><span>Usuario</span><span>Sin teclear</span><span>Desde</span><span>Qué es</span></div>
              @for (r of x.sesiones; track r.linea) {
                <div class="ss-fila" [class.vieja]="r.idleSeg > 900 && !r.yo && !r.consola">
                  <span class="mono">{{ r.linea }}</span>
                  <span>@if (r.usuario) { <b class="mono">{{ r.usuario }}</b> } @else if (r.consola) { <span class="mut">—</span> } @else { <em class="us-tag mal">sin usuario</em> }</span>
                  <span class="mono" [class.rojo]="r.idleSeg > 900 && !r.yo && !r.consola">{{ r.consola && !r.usuario ? '—' : r.idle }}</span>
                  <span class="mono mut">{{ r.cliente || '—' }}</span>
                  <span>
                    @if (r.consola) { <span class="mut" title="El puerto de consola de la OLT (cable serial). Siempre aparece en la lista aunque nadie esté conectado ahí; no es una sesión por la red.">Puerto de consola (cable) · {{ r.usuario ? 'en uso' : 'libre' }}</span> }
                    @else if (r.yo) { <em class="us-tag mon"><i class="pi pi-eye"></i> Esta lectura del NOC</em> }
                    @else if (!r.usuario) { <span class="mut">Conexión que no terminó de entrar</span> }
                    @else if (r.terminal) { <em class="us-tag ter"><i class="pi pi-desktop"></i> Terminal del NOC</em> }
                    @else if (r.monitoreo) { <em class="us-tag mon"><i class="pi pi-chart-line"></i> Monitoreo del NOC</em> }
                    @else { <span class="mut">Persona por CLI</span> }
                  </span>
                </div>
              } @empty {
                <div class="us-vacio">No se reconocieron sesiones en lo que contestó la OLT.
                  @if (x.crudo) { <pre class="us-crudo">{{ x.crudo }}</pre> }</div>
              }
            </div>
          } @else {
            <div class="mut" style="padding:20px 18px">{{ sesCargando() ? 'Leyendo quién está conectado (show users)…' : 'Elija la OLT arriba.' }}</div>
          }
        </section>
      }

      <!-- ===================== USUARIOS DE LA OLT ===================== -->
      @if (tab() === 'usuarios') {
        <section class="oc-card">
          <header class="us-head">
            <div class="us-tit">
              <h2>Usuarios de esta OLT</h2>
              @if (usu(); as u) { <span class="us-cnt">{{ u.usuarios?.length || 0 }}</span> }
            </div>
            @if (usu()?.usuarios?.length) {
              <div class="us-chips">
                <button type="button" [class.on]="usuNivel() === null" (click)="usuNivel.set(null)">Todos</button>
                @for (n of usuNiveles(); track n.nivel) {
                  <button type="button" [class.on]="usuNivel() === n.nivel" (click)="usuNivel.set(usuNivel() === n.nivel ? null : n.nivel)">{{ rolTxt(n.nivel) }} <em>{{ n.cant }}</em></button>
                }
              </div>
              <label class="us-buscar"><i class="pi pi-search"></i><input [ngModel]="usuQ()" (ngModelChange)="usuQ.set($event)" placeholder="Buscar usuario" /></label>
            }
            <button type="button" class="oc-btn" (click)="cargarUsuarios()" [disabled]="usuCargando()">
              <i class="pi pi-refresh" [class.pi-spin]="usuCargando()"></i> {{ usuCargando() ? 'Leyendo…' : 'Leer de nuevo' }}</button>
          </header>
          @if (usu(); as u) {
            <div class="us-strip" [class.ok]="u.terminalExiste" [class.warn]="!u.terminalExiste">
              <i class="pi" [class.pi-check-circle]="u.terminalExiste" [class.pi-info-circle]="!u.terminalExiste"></i>
              @if (!u.usuarioTerminal) {
                <span><b>Terminal sin usuario propio.</b> Mientras tanto entra con <code>{{ u.usuarioMonitoreo }}</code> (el del monitoreo).</span>
                <a class="us-link" routerLink="/app/monitoreo/configuracion" [queryParams]="{ tab: 'oltterm' }">Ponerlo en Configuración <i class="pi pi-arrow-right"></i></a>
              } @else if (u.terminalExiste) {
                <span><b>Terminal lista:</b> las personas entran con <code>{{ u.usuarioTerminal }}</code>; el monitoreo sigue con <code>{{ u.usuarioMonitoreo }}</code>.</span>
              } @else {
                <span><b>Falta crear <code>{{ u.usuarioTerminal }}</code> en esta OLT.</b> Se crea con la clave de Configuración, nivel 15.</span>
              }
              @if (u.usuarioTerminal && u.claveTerminalGuardada) {
                <button type="button" class="oc-btn solid sm us-acc" (click)="usuConfirmar.set(true)" [disabled]="usuEnviando()">
                  <i class="pi" [class.pi-user-plus]="!u.terminalExiste" [class.pi-key]="u.terminalExiste"></i> {{ u.terminalExiste ? 'Actualizar clave' : 'Crear usuario' }}</button>
              }
            </div>
            @if (usuConfirmar()) {
              <div class="us-conf">
                <p>Se va a enviar a <b>{{ olt()?.name }}</b>:</p>
                <pre>configure terminal
username {{ u.usuarioTerminal }} password ******** privilege 15
end{{ '\n' }}write</pre>
                @if (!u.escrituraAbierta || !writeEnabled()) { <p class="warn"><i class="pi pi-exclamation-triangle"></i> Encienda primero el <b>Envío a la OLT</b> (arriba a la derecha).</p> }
                <div style="display:flex;gap:8px;justify-content:flex-end">
                  <button type="button" class="oc-btn" (click)="usuConfirmar.set(false)">Cancelar</button>
                  <button type="button" class="oc-btn solid" (click)="crearUsuarioTerminal()" [disabled]="usuEnviando() || !writeEnabled()">
                    <i class="pi" [class.pi-send]="!usuEnviando()" [class.pi-spinner]="usuEnviando()" [class.pi-spin]="usuEnviando()"></i> Enviar a la OLT</button>
                </div>
              </div>
            }
            @if (usuBorrando() || usuEnviando()) {
              <div class="ur va">
                <div class="ur-h">
                  <i class="pi pi-spin pi-spinner"></i>
                  <b>{{ usuBorrando() ? 'Borrando ' + usuBorrando() + ' de la OLT…' : 'Creando ' + u.usuarioTerminal + ' en la OLT…' }}</b>
                </div>
                <p class="ur-txt">Enviando los comandos y comprobando con <code>show username</code>. Tarda unos segundos; no cierre la pantalla.</p>
              </div>
            }
            @if (usuRes(); as r) {
              <div class="ur" [class.ok]="r.ok && r.verificado !== false" [class.mal]="!r.ok || r.verificado === false">
                <div class="ur-h">
                  <i class="pi" [class.pi-check-circle]="r.ok && r.verificado !== false" [class.pi-times-circle]="!r.ok || r.verificado === false"></i>
                  <b>@if (r.accion === 'borrar') { {{ !r.ok ? 'No se pudo borrar ' + r.usuario : r.verificado === false ? 'Se envió, pero ' + r.usuario + ' sigue en la OLT' : 'Usuario ' + r.usuario + ' borrado de la OLT' }} }
                     @else { {{ !r.ok ? 'La OLT no lo aceptó' : r.verificado === false ? 'Se envió, pero el usuario no aparece en la OLT' : 'Usuario creado en la OLT' }} }</b>
                  <button type="button" class="ur-x" (click)="usuRes.set(null)" title="Cerrar"><i class="pi pi-times"></i></button>
                </div>
                @if (r.error) { <p class="ur-err">{{ r.error }}</p> }
                @if (r.pasos?.length) {
                  <ol class="ur-pasos">
                    @for (p of r.pasos; track $index) {
                      <li [class.no]="!p.ok">
                        <i class="pi" [class.pi-check]="p.ok" [class.pi-times]="!p.ok"></i>
                        <code>{{ p.cmd }}</code>
                        @if (p.msg) { <span>{{ p.msg }}</span> }
                      </li>
                    }
                  </ol>
                }
                @if (r.ok && r.guardado) { <small class="ur-pie">Guardado: {{ r.guardado }}.</small> }
              </div>
            }
            @if (u.usuarios?.length) {
              <div class="us-tabla">
                <div class="us-fila us-th"><span>Usuario</span><span>Permiso en la OLT</span><span>Uso</span><span></span></div>
                @for (x of usuLista(); track x.usuario) {
                  <div class="us-fila" [title]="x.linea">
                    <span class="us-nom">
                      <i class="us-av" [attr.data-n]="nivelClase(x)">{{ (x.usuario || '?').charAt(0).toUpperCase() }}</i>
                      <b>{{ x.usuario }}</b>
                    </span>
                    <span class="us-niv">
                      @if (x.rol) {
                        <em class="us-rol" [attr.data-n]="nivelClase(x)" [title]="rolAyuda(x.rol)">{{ rolTxt(x.rol) }}</em>
                      } @else if (x.privilegio != null) {
                        <span class="us-bar"><i [style.width.%]="((+x.privilegio || 0) / 15) * 100" [attr.data-n]="nivelClase(x)"></i></span>
                        <b>{{ x.privilegio }}</b><small>/ 15</small>
                      } @else { <span class="mut">—</span> }
                      @if (x.sesiones) { <small class="us-ses" title="Cuántas sesiones a la vez puede abrir este usuario">{{ x.sesiones }} sesiones</small> }
                      @if (x.estado && x.estado.toLowerCase() !== 'enable') { <em class="us-tag mal" title="La OLT tiene este usuario deshabilitado">{{ x.estado }}</em> }
                    </span>
                    <span>
                      @if (x.usuario === u.usuarioMonitoreo) { <em class="us-tag mon"><i class="pi pi-chart-line"></i> Monitoreo del NOC</em> }
                      @else if (x.usuario === u.usuarioTerminal) { <em class="us-tag ter"><i class="pi pi-desktop"></i> Terminal (Equipos y Omni)</em> }
                      @else { <span class="mut">—</span> }
                    </span>
                    <span class="us-acc">
                      @if (x.usuario === u.usuarioMonitoreo) {
                        <i class="pi pi-lock us-lock" title="Es el usuario del monitoreo: no se puede borrar desde aquí."></i>
                      } @else {
                        <button type="button" class="us-del" (click)="borrarUsuario(x)" [disabled]="usuBorrando() === x.usuario"
                                [title]="'Borrar ' + x.usuario + ' de esta OLT'">
                          <i class="pi" [class.pi-trash]="usuBorrando() !== x.usuario" [class.pi-spinner]="usuBorrando() === x.usuario" [class.pi-spin]="usuBorrando() === x.usuario"></i></button>
                      }
                    </span>
                  </div>
                } @empty {
                  <div class="us-vacio">Ningún usuario coincide con el filtro.</div>
                }
              </div>
            } @else {
              <div class="us-vacio">
                No se reconoció ningún usuario en lo que contestó la OLT.
                @if (u.crudo !== undefined) {
                  <div style="margin-top:8px">Comando: <code>{{ u.comando }}</code> · respuesta (claves tapadas):</div>
                  <pre class="us-crudo">{{ u.crudo || '(la OLT no devolvió nada)' }}</pre>
                }
              </div>
            }
          } @else if (usuError()) {
            <div class="oc-alert" style="margin:14px 18px"><i class="pi pi-exclamation-circle"></i><span>{{ usuError() }}</span></div>
          } @else {
            <div class="mut" style="padding:20px 18px">{{ usuCargando() ? 'Leyendo los usuarios de la OLT…' : 'Elija la OLT arriba.' }}</div>
          }
        </section>
      }

      <!-- ===================== HISTORIAL ===================== -->
      @if (tab() === 'historial') {
        <section class="oc-card">
          <header class="us-head">
            <div class="us-tit"><h2>Historial de esta OLT</h2><span class="us-cnt">{{ logs().length }}</span></div>
            <div class="us-chips">
              @for (c of filtrosHist; track c.id) {
                <button type="button" [class.on]="histFiltro() === c.id" (click)="histFiltro.set(c.id)">{{ c.t }} <em>{{ cuentaHist(c.id) }}</em></button>
              }
            </div>
            <label class="us-buscar"><i class="pi pi-search"></i><input [ngModel]="histQ()" (ngModelChange)="histQ.set($event)" placeholder="Usuario o comando" /></label>
          </header>
          @if (logsVista().length) {
            <div class="hs">
              @for (g of logsVista(); track g.id) {
                <div class="hs-f" [class.abierta]="logAbierto() === g.id" (click)="logAbierto.set(logAbierto() === g.id ? null : g.id)">
                  <span class="mono hs-t">{{ fmt(g.hora) }}</span>
                  <span class="hs-a">
                    <span class="orig" [class]="'orig o-' + g.origen.k">{{ g.origen.t }}</span>
                    <b>{{ g.titulo }}</b>
                    @if (g.detalle) { <code class="hs-c">{{ g.detalle }}</code> }
                  </span>
                  <span><span class="badge" [class.ok]="g.ok">{{ g.ok ? 'OK' : 'Error' }}</span></span>
                  <span class="hs-u" [title]="g.usuario">
                    @if (persona(g.usuario); as p) {
                      <b>{{ p.quien }}</b>@if (p.via) { <small class="hs-via" [title]="'Lo hizo ' + p.quien + ' desde otro sistema (Omni, app o ERP). ' + p.via + ' es la cuenta con la que ese sistema se conecta al NOC, no la persona que lo hizo.'">vía {{ p.via }}</small> }
                    } @else { <span class="mut">—</span> }
                  </span>
                  <i class="pi hs-ch" [class.pi-angle-down]="logAbierto() !== g.id" [class.pi-angle-up]="logAbierto() === g.id"></i>
                </div>
                @if (logAbierto() === g.id) {
                  <div class="hs-det">
                    @if (g.cmds) {
                      <ol class="hs-cmds">
                        @for (c of g.cmds; track $index) { <li><span class="mono mut">{{ horaCorta(c.t) }}</span><code>{{ c.c }}</code></li> }
                      </ol>
                    } @else { <pre>{{ g.l.output || g.l.commands_sent }}</pre> }
                  </div>
                }
              }
            </div>
            <div class="hs-pie">
              <span class="mut">{{ logsVista().length }} filas · {{ logs().length }} registros</span>
              @if (logs().length >= histLimite()) {
                <button type="button" class="oc-btn ghost sm" (click)="verMasHist()" [disabled]="histCargando()">
                  <i class="pi" [class.pi-angle-double-down]="!histCargando()" [class.pi-spinner]="histCargando()" [class.pi-spin]="histCargando()"></i> Ver más antiguos</button>
              }
            </div>
          } @else { <div class="oc-none">{{ logs().length ? 'Nada con ese filtro.' : 'Aún no hay acciones registradas en esta OLT.' }}</div> }
        </section>
      }
    }

    <!-- ===================== DIÁLOGO: CREAR / CAMBIAR PLAN ===================== -->
    @if (plForm(); as f) {
      <div class="oc-overlay" (click)="plForm.set(null)">
        <div class="pd" (click)="$event.stopPropagation()">
          <header class="pd-h">
            <span class="pd-ic"><i class="pi pi-gauge"></i></span>
            <div class="pd-t"><b>{{ f.editar ? 'Cambiar velocidad del plan' : 'Nuevo plan' }}</b>
              <small>Se crea el perfil <code>{{ plNombre(f.mbps) }}</code> de bajada</small></div>
            <button type="button" class="pd-x" (click)="plForm.set(null)" aria-label="Cerrar"><i class="pi pi-times"></i></button>
          </header>

          @if (!plRes()) {
            <div class="pd-b">
              <div class="pd-campos">
                <div class="pd-c">
                  <span>Velocidad del plan
                    <i class="pd-q" tabindex="0" [attr.data-tip]="'La velocidad de bajada del cliente. El perfil se llama ' + plNombre(f.mbps) + '.'">?</i></span>
                  <div class="pd-in"><input type="number" min="1" max="10000" [(ngModel)]="f.mbps" (ngModelChange)="sugerir(f)" [readonly]="f.editar"><em>Mbps</em></div>
                </div>
                <div class="pd-c">
                  <span>Garantizado (sir)
                    <i class="pd-q" tabindex="0" [attr.data-tip]="'Lo mínimo que la OLT le asegura: ' + mbpsTxt(f.sir) + '. Se sugiere Mbps × 1024. Puede cambiarlo.'">?</i></span>
                  <div class="pd-in"><input type="number" [(ngModel)]="f.sir"><em>kbps</em></div>
                </div>
                <div class="pd-c">
                  <span>Máximo (pir)
                    <i class="pd-q" tabindex="0" [attr.data-tip]="'Lo más que puede llegar: ' + mbpsTxt(f.pir) + '. Se sugiere (Mbps + 10) × 1024. Puede cambiarlo.'">?</i></span>
                  <div class="pd-in"><input type="number" [(ngModel)]="f.pir"><em>kbps</em></div>
                </div>
              </div>
              @if (!f.editar && planExiste(f.mbps); as ya) {
                <p class="pd-aviso"><i class="pi pi-exclamation-triangle"></i> <b>{{ ya }}</b> ya existe en esta OLT: si la marca, se le cambia la velocidad.</p>
              }

              <div class="pd-olts">
                <div class="pd-olts-h">
                  <b>¿En qué OLT?</b><span>{{ f.olts.size }} de {{ olts().length }}</span>
                  <button type="button" class="pd-link" (click)="marcarTodas(f, true)">Todas</button>
                  <button type="button" class="pd-link" (click)="marcarTodas(f, false)">Ninguna</button>
                </div>
                <div class="pd-olts-l">
                  @for (o of olts(); track o.id) {
                    <button type="button" class="pd-olt" [class.on]="f.olts.has(o.id)" (click)="alternar(f, o.id)">
                      <i class="pi" [class.pi-check-square]="f.olts.has(o.id)" [class.pi-stop]="!f.olts.has(o.id)"></i>{{ oltCorta(o.name) }}
                    </button>
                  }
                </div>
              </div>

              <details class="pd-cmds"><summary>Ver los comandos que se envían</summary>
                <pre>configure terminal
gpon
profile traffic {{ plNombre(f.mbps) }} sir {{ f.sir }} pir {{ f.pir }}
end</pre></details>

              @if (plFormError()) { <p class="pd-err"><i class="pi pi-exclamation-circle"></i> {{ plFormError() }}</p> }
              @if (!writeEnabled()) { <p class="pd-aviso"><i class="pi pi-lock"></i> Encienda primero el <b>Envío a la OLT</b> (arriba a la derecha).</p> }
            </div>
            <footer class="pd-f">
              <button type="button" class="oc-btn ghost" (click)="plForm.set(null)">Cancelar</button>
              <button type="button" class="oc-btn solid" (click)="guardarPlan(f)" [disabled]="plEnviando() || !writeEnabled() || !f.olts.size">
                <i class="pi" [class.pi-send]="!plEnviando()" [class.pi-spinner]="plEnviando()" [class.pi-spin]="plEnviando()"></i>
                {{ plEnviando() ? 'Enviando… ' + envSeg() + ' s' : (f.olts.size === 1 ? 'Enviar a 1 OLT' : 'Enviar a ' + f.olts.size + ' OLT') }}</button>
            </footer>
          } @else {
            <div class="pd-b">
              <div class="pd-res">
                @for (r of plRes().olts; track r.id) {
                  <div class="pd-r" [class.no]="!r.ok">
                    <i class="pi" [class.pi-check-circle]="r.ok" [class.pi-times-circle]="!r.ok"></i>
                    <b>{{ oltCorta(r.nombre) }}</b>
                    <span>{{ r.ok ? 'Plan listo' : (r.error || 'La OLT no lo aceptó') }}</span>
                  </div>
                }
              </div>
              <p class="pd-ayuda">Guardado: {{ plRes().guardado }}.</p>
            </div>
            <footer class="pd-f">
              <button type="button" class="oc-btn solid" (click)="plForm.set(null)">Listo</button></footer>
          }
        </div>
      </div>
    }

    <!-- ===================== DIÁLOGO: BORRAR PLAN ===================== -->
    @if (plBorrar(); as b) {
      <div class="oc-overlay" (click)="plBorrar.set(null)">
        <div class="oc-dialog alta" (click)="$event.stopPropagation()">
          <div class="cf-head"><span class="ic"><i class="pi pi-trash"></i></span>
            <div><b>Borrar el plan {{ b.nombre }}</b><small>{{ olt()?.name }}</small></div>
            <button type="button" class="oc-x" (click)="plBorrar.set(null)"><i class="pi pi-times"></i></button></div>
          <div class="note"><i class="pi pi-info-circle"></i><span>Ningún cliente lo usa. Antes de enviar, el NOC lo vuelve a comprobar en la OLT.</span></div>
          <pre class="mono" style="margin:0">configure terminal
gpon
no profile traffic {{ b.nombre }}
end</pre>
          @if (plFormError()) { <div class="note err"><i class="pi pi-exclamation-circle"></i><span>{{ plFormError() }}</span></div> }
          @if (plEnviando()) {
            <div class="pl-espera" style="margin:0">
              <i class="pi pi-spin pi-spinner"></i>
              <div><b>{{ envSeg() < 25 ? 'Comprobando que nadie lo use…' : 'Borrando y guardando en la OLT (write)…' }} {{ envSeg() }} s</b>
                <span>En una OLT grande puede tardar cerca de un minuto. No cierre la ventana.</span></div>
            </div>
          }
          <div style="display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="oc-btn ghost" (click)="plBorrar.set(null)" [disabled]="plEnviando()">Cancelar</button>
            <button type="button" class="oc-btn solid" (click)="borrarPlan(b)" [disabled]="plEnviando() || !writeEnabled()">{{ plEnviando() ? 'Borrando… ' + envSeg() + ' s' : 'Borrar' }}</button>
          </div>
        </div>
      </div>
    }

    <!-- ===================== DIÁLOGO DE LA ACCIÓN ===================== -->
    @if (boton(); as b) {
      <div class="oc-overlay" (click)="cerrarAccion()">
        <div [class]="'oc-dialog ' + b.danger" (click)="$event.stopPropagation()">
          <div class="cf-head">
            <span class="ic"><i [class]="'pi ' + icono(b.accion)"></i></span>
            <div>
              <b>{{ b.name }}</b>
              <small>{{ sujeto() }}</small>
            </div>
            <button type="button" class="oc-x" (click)="cerrarAccion()"><i class="pi pi-times"></i></button>
          </div>

          @if (afectados(); as a) {
            <div class="note warn"><i class="pi pi-users"></i>
              <span>Afecta a <b>{{ a.total }}</b> clientes ({{ a.enLinea }} en línea ahora).</span></div>
          }
          @if (b.aviso) { <div class="note"><i class="pi pi-info-circle"></i><span>{{ b.aviso }}</span></div> }
          @if (!b.validado) {
            <div class="note warn"><i class="pi pi-exclamation-triangle"></i>
              <span>Esta acción aún no se ha probado en producción. Úsala primero en un momento sin clientes.</span></div>
          }

          @if (campos().length) {
            <div class="cf-fields">
              @for (p of campos(); track p.key) {
                <label [class.full]="p.type === 'confirm'">
                  <span>{{ p.label }}</span>
                  <input class="mono" [type]="p.type==='number' ? 'number' : 'text'"
                         [placeholder]="p.type === 'confirm' ? esperado(p.expect) : (p.placeholder || '')"
                         [readonly]="p.key === 'slot' && slotFijo() != null"
                         [(ngModel)]="valores[p.key]" (ngModelChange)="previa.set(null)">
                </label>
              }
            </div>
          }

          @if (previa(); as pv) {
            @if (pv.ok === false && pv.error) {
              <div class="note err"><i class="pi pi-times-circle"></i><span>{{ pv.error }}</span></div>
            } @else if (pv.missing?.length) {
              <div class="note err"><i class="pi pi-times-circle"></i><span>Faltan datos: {{ pv.missing.join(', ') }}</span></div>
            } @else if (pv.commands?.length) {
              <details class="cmds"><summary>Ver comandos ({{ pv.commands.length }})</summary>
                <pre>{{ pv.commands.join('\\n') }}</pre></details>
            }
          }

          @if (resultado(); as r) {
            <div class="oc-result" [class.ok]="r.status==='ok'">
              <i class="pi" [class.pi-check-circle]="r.status==='ok'" [class.pi-times-circle]="r.status!=='ok'"></i>
              <div>
                <b>{{ r.status==='ok' ? 'Acción completada' : (r.ok===false && !r.status ? 'No se envió' : 'La OLT respondió con error') }}</b>
                @if (r.error && !r.output) { <small>{{ r.error }}</small> }
                @if (r.output) { <details><summary>Respuesta de la OLT</summary><pre>{{ r.output }}</pre></details> }
              </div>
            </div>
          }

          <footer class="cf-foot">
            @if (motivoBloqueo(); as m) { <span class="blk"><i class="pi pi-lock"></i> {{ m }}</span> } @else { <span></span> }
            <div class="cf-btns">
              <button type="button" class="oc-btn ghost" (click)="cerrarAccion()">{{ resultado()?.status === 'ok' ? 'Cerrar' : 'Cancelar' }}</button>
              @if (resultado()?.status !== 'ok') {
                <button type="button" [class]="'oc-btn solid ' + b.danger" (click)="ejecutar()"
                        [disabled]="corriendo() || !puedeEnviar() || !listoParaEnviar()">
                  <i class="pi" [class.pi-spinner]="corriendo()" [class.oc-spin]="corriendo()" [class.pi-check]="!corriendo()"></i>
                  {{ corriendo() ? 'Enviando…' : 'Confirmar' }}
                </button>
              }
            </div>
          </footer>
        </div>
      </div>
    }
  </div>
  `,
  styles: [`
    .oc-liv { display:inline-flex; align-items:center; gap:7px; height:34px; padding:0 12px; border:1px solid #ece8f1; border-radius:10px; font-size:12.5px; font-weight:600; color:#4b4458; cursor:pointer; background:#fff; }
    .oc-liv.on { border-color:#f59e0b; background:#fffbeb; color:#92400e; }
    .oc-liv input { display:none; }
    .oc-liv i { position:relative; width:30px; height:17px; border-radius:999px; background:#d9d3e1; transition:background .15s; }
    .oc-liv i::after { content:''; position:absolute; top:2px; left:2px; width:13px; height:13px; border-radius:50%; background:#fff; transition:transform .15s; }
    .oc-liv input:checked + i { background:#f59e0b; }
    .oc-liv input:checked + i::after { transform:translateX(13px); }
    .orig { display:inline-block; font-size:10.5px; font-weight:700; border-radius:999px; padding:1px 8px; margin-right:6px; vertical-align:1px; background:#f3f1f6; color:#6b6577; }
    .orig.o-app { background:#eaf1ff; color:#1d4ed8; }
    .orig.o-leg { background:#fff7ed; color:#c2410c; }
    .orig.o-noc { background:#f6e9f3; color:#7c0061; }
    :host { display:block; }
    .oc { --ok:#16a34a; --warn:#d97706; --bad:#dc2626; --soft:#f6f7fb;
          display:flex; flex-direction:column; gap:14px; color:var(--text,#0f172a); }
    .mono { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-variant-numeric:tabular-nums; }
    .mut { color:var(--muted,#6b7280); font-size:12px; }
    .b { font-weight:700; }
    .rx-ok { color:var(--ok); } .rx-warn { color:var(--warn); } .rx-bad { color:var(--bad); }
    .oc-spin { animation:ocspin 1s linear infinite; }
    @keyframes ocspin { to { transform:rotate(360deg); } }

    .oc-head { display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; }
    .oc-head h1 { margin:0; font-size:18px; font-weight:700; display:flex; align-items:center; gap:8px; }
    .oc-head h1 i { color:var(--primary); font-size:16px; }
    .oc-head p { margin:3px 0 0; font-size:12.5px; color:var(--muted); }
    .oc-switch { display:flex; align-items:center; gap:10px; padding:8px 14px 8px 10px; border-radius:12px; cursor:pointer;
                 border:1px solid var(--border,#e3e6ee); background:var(--panel,#fff); text-align:left; color:inherit; }
    .oc-switch .knob { width:36px; height:20px; border-radius:20px; background:#cbd5e1; position:relative; flex-shrink:0; transition:.15s; }
    .oc-switch .knob::after { content:''; position:absolute; top:3px; left:3px; width:14px; height:14px; border-radius:50%; background:#fff; box-shadow:0 1px 2px rgba(0,0,0,.2); transition:.15s; }
    .oc-switch.on { border-color:rgba(22,163,74,.35); background:rgba(22,163,74,.06); }
    .oc-switch.on .knob { background:var(--ok); }
    .oc-switch.on .knob::after { left:19px; }
    .oc-switch .lbl { display:flex; flex-direction:column; line-height:1.25; }
    .oc-switch b { font-size:12.5px; } .oc-switch small { font-size:11px; color:var(--muted); }
    .oc-alert, .oc-stale { display:flex; gap:10px; align-items:flex-start; padding:10px 14px; border-radius:12px; font-size:12.5px; line-height:1.5; }
    .oc-alert { background:#fffbeb; border:1px solid #fde68a; color:#78350f; }
    .oc-stale { background:#fef2f2; border:1px solid #fecaca; color:#991b1b; }
    .oc-stale i, .oc-alert i { margin-top:3px; }
    .oc-stale.inner { margin:14px 18px 0; background:#fffbeb; border-color:#fde68a; color:#92400e; }

    .oc-bar { display:flex; gap:12px; flex-wrap:wrap; align-items:center; }
    .oc-field { position:relative; display:flex; align-items:center; background:var(--panel,#fff); border:1px solid var(--border,#e3e6ee);
                border-radius:12px; height:42px; transition:border-color .12s, box-shadow .12s; }
    .oc-field:focus-within { border-color:var(--primary); box-shadow:0 0 0 3px var(--primary-soft,#f8e9f3); }
    .oc-field > i.pi { position:absolute; left:13px; color:var(--muted); font-size:13px; pointer-events:none; }
    .oc-field select, .oc-field input { border:none; outline:none; background:transparent; height:100%; width:100%;
                padding:0 14px 0 36px; font-size:13.5px; color:inherit; border-radius:12px; }
    .oc-field.sm { height:34px; width:200px; border-radius:10px; }
    .oc-field.sm input { font-size:12.5px; }
    .oc-olt { width:280px; }
    .oc-olt-meta { display:flex; gap:16px; flex-wrap:wrap; font-size:12.5px; color:var(--muted); flex:1; }
    .oc-olt-meta i { font-size:11px; margin-right:3px; }
    .oc-olt-meta .warn { color:var(--bad); font-weight:600; }
    .oc-parcial { color:#6f6879; font-size:11.5px; cursor:help; }
    .oc-parcial i { font-size:10px; }

    .oc-tabs { display:flex; gap:4px; border-bottom:1px solid var(--border,#e3e6ee); overflow-x:auto; }
    .oc-tabs button { display:inline-flex; align-items:center; gap:7px; padding:10px 14px; border:none; background:transparent;
                      font-size:13px; font-weight:600; color:var(--muted); cursor:pointer; border-bottom:2px solid transparent;
                      margin-bottom:-1px; white-space:nowrap; }
    .oc-tabs button i { font-size:12px; }
    .oc-tabs button:hover { color:var(--text); }
    .oc-tabs button.on { color:var(--primary); border-bottom-color:var(--primary); }
    .oc-tabs button:focus { outline:none; }
    .oc-tabs button:focus-visible { outline:none; box-shadow:inset 0 -2px 0 var(--primary); }
    .oc-tabs em { font-style:normal; font-size:10.5px; font-weight:700; background:var(--soft); color:var(--muted);
                  border-radius:8px; padding:1px 7px; }
    .oc-tabs button.on em { background:var(--primary-soft,#f8e9f3); color:var(--primary); }

    .oc-card { position:relative; background:var(--panel,#fff); border:1px solid var(--border,#e3e6ee); border-radius:14px;
               box-shadow:var(--shadow, 0 1px 2px rgba(15,23,42,.04)); }
    .oc-ch { display:flex; align-items:center; gap:12px; padding:14px 18px; border-bottom:1px solid var(--border,#e3e6ee); flex-wrap:wrap; }
    .oc-ch h2 { margin:0; font-size:14px; font-weight:700; }
    .oc-link { margin-left:auto; border:none; background:transparent; color:var(--primary); font-size:12.5px; font-weight:600; cursor:pointer; }
    .oc-link i { font-size:10px; margin-left:4px; }
    .oc-none { padding:20px; text-align:center; font-size:12.5px; color:var(--muted); }
    .oc-x { margin-left:auto; width:30px; height:30px; border-radius:8px; border:none; background:transparent; color:var(--muted); cursor:pointer; }
    .oc-x:hover { background:var(--soft); }

    .bar { height:5px; border-radius:4px; background:#eef0f4; overflow:hidden; }
    .bar > span { display:block; height:100%; border-radius:4px; background:#94a3b8; }
    .bar > span.rx-ok { background:var(--ok); }

    .oc-table { overflow-x:clip; }
    .oc-table table { width:100%; border-collapse:collapse; font-size:12.5px; }
    .oc-table th { position:sticky; top:0; z-index:1; text-align:left; font-size:11px; text-transform:uppercase; letter-spacing:.04em;
                   color:var(--muted); font-weight:600; padding:9px 14px; background:#fafbfc; border-bottom:1px solid var(--border,#e3e6ee); white-space:nowrap; }
    .oc-table td { padding:8px 14px; border-bottom:1px solid #f1f3f7; white-space:nowrap; }
    .oc-table tbody tr { cursor:pointer; transition:background .1s; }
    .oc-table tbody tr:hover { background:var(--soft); }
    .oc-table tbody tr.nohover { cursor:default; }
    .oc-table tr.det td { white-space:normal; }
    .sig { display:flex; align-items:center; gap:10px; }
    .sig .bar { width:60px; }
    td.acts { text-align:right; }
    .ic-btn { --c:var(--primary); width:30px; height:30px; border-radius:8px; border:1px solid var(--border,#e3e6ee); background:var(--panel,#fff);
              color:var(--c); cursor:pointer; margin-left:4px; transition:.12s; }
    .ic-btn.media { --c:var(--warn); } .ic-btn.alta { --c:var(--bad); } .ic-btn.baja { --c:var(--ok); }
    .ic-btn:hover { border-color:var(--c); background:color-mix(in srgb, var(--c) 10%, transparent); }
    .ic-btn i { font-size:12px; }
    .oc-legend { display:flex; gap:18px; flex-wrap:wrap; padding:10px 18px; border-top:1px solid var(--border,#e3e6ee); font-size:12px; color:var(--muted); }
    .oc-legend i { font-size:11px; margin-right:4px; }
    .oc-legend i.media { color:var(--warn); } .oc-legend i.alta { color:var(--bad); } .oc-legend i.baja { color:var(--ok); }
    .badge { font-size:11px; font-weight:700; border-radius:8px; padding:3px 8px; background:#fee2e2; color:#b91c1c; }
    .badge.ok { background:#dcfce7; color:#15803d; }
    .pl-otros { margin:12px 18px 16px; font-size:12.5px; }
    .pl-otros summary { cursor:pointer; color:var(--muted); }
    .pl-cmp { border-top:1px solid var(--border,#e3e6ee); margin-top:8px; }
    .pl-col { text-align:center; white-space:nowrap; font-size:11.5px; }
    .pl-si { color:#15803d; font-weight:700; } .pl-si small { color:var(--muted); font-weight:500; }
    .pl-no { color:#d97706; font-weight:700; }
    .pd { width:min(720px,100%); max-height:calc(100vh - 32px); display:flex; flex-direction:column; background:#fff; border-radius:16px; box-shadow:0 24px 60px rgba(23,10,30,.3); overflow:hidden; }
    .pd-h { display:flex; align-items:center; gap:12px; padding:16px 18px; border-bottom:1px solid #f1edf4; }
    .pd-ic { width:38px; height:38px; border-radius:11px; display:grid; place-items:center; background:#f3e3ee; color:#7b0061; font-size:16px; flex:none; }
    .pd-t { display:flex; flex-direction:column; gap:2px; min-width:0; }
    .pd-t b { font-size:15px; color:#1f1a26; }
    .pd-t small { font-size:12px; color:#6f6879; }
    .pd-t code, .pd-cmds pre { font-family:'JetBrains Mono',Consolas,monospace; }
    .pd-t code { font-size:11.5px; background:#f6f3f8; border-radius:5px; padding:0 5px; color:#7b0061; }
    .pd-x { margin-left:auto; width:32px; height:32px; border:0; background:transparent; border-radius:9px; color:#8a8296; cursor:pointer; }
    .pd-x:hover { background:#f4f1f6; }
    .pd-b { padding:16px 18px; overflow:auto; scrollbar-width:none; display:flex; flex-direction:column; gap:12px; }
    .pd-b::-webkit-scrollbar { display:none; }
    .pd-campos { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; }
    .pd-c { display:flex; flex-direction:column; gap:5px; font-size:12px; color:#4a4453; font-weight:600; }
    .pd-c > span { display:flex; align-items:center; gap:6px; }
    .pd-q { position:relative; width:16px; height:16px; border-radius:50%; display:inline-grid; place-items:center; font-style:normal; font-size:10.5px; font-weight:700; color:#8a8296; background:#f1eef4; cursor:help; outline:none; }
    .pd-q:hover, .pd-q:focus { background:#f3e3ee; color:#7b0061; }
    .pd-q::after { content:attr(data-tip); position:absolute; left:50%; top:22px; transform:translateX(-50%); width:230px; padding:8px 10px; border-radius:9px; background:#1f1a26; color:#f1edf4; font-size:11.5px; font-weight:500; line-height:1.45; white-space:normal; box-shadow:0 10px 24px rgba(0,0,0,.2); z-index:5; opacity:0; pointer-events:none; transition:opacity .12s; }
    .pd-q:hover::after, .pd-q:focus::after { opacity:1; }
    .pd-in { display:flex; align-items:center; height:38px; border:1px solid #e3dfe8; border-radius:10px; background:#fff; padding:0 10px; transition:border-color .12s, box-shadow .12s; }
    .pd-in:focus-within { border-color:#7b0061; box-shadow:0 0 0 3px #f3e3ee; }
    .pd-in input { flex:1; min-width:0; border:0; outline:0; font:600 14px inherit; font-family:inherit; color:#1f1a26; background:transparent; }
    .pd-in input[readonly] { color:#8a8296; }
    .pd-in em { font-style:normal; font-size:11.5px; color:#9a93a3; font-weight:600; }
    .pd-ayuda { margin:0; font-size:12px; color:#6f6879; line-height:1.45; display:flex; gap:6px; }
    .pd-ayuda i { color:#9a93a3; margin-top:2px; font-size:11px; }
    .pd-aviso, .pd-err { margin:0; font-size:12.5px; line-height:1.45; padding:8px 11px; border-radius:9px; display:flex; gap:7px; align-items:flex-start; }
    .pd-aviso { background:#fff8ea; color:#5c4100; border:1px solid #f4dfae; }
    .pd-err { background:#fdecef; color:#9f1239; border:1px solid #f5c2cd; }
    .pd-aviso i, .pd-err i { margin-top:2px; }
    .pd-olts { border:1px solid #ece8f1; border-radius:12px; padding:10px 12px 12px; }
    .pd-olts-h { display:flex; align-items:center; gap:10px; margin-bottom:9px; font-size:13px; }
    .pd-olts-h span { color:#8a8296; font-size:12px; margin-right:auto; }
    .pd-link { border:0; background:transparent; color:#7b0061; font:600 12px inherit; font-family:inherit; cursor:pointer; padding:2px 4px; }
    .pd-link:hover { text-decoration:underline; }
    .pd-olts-l { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:6px; }
    .pd-olt { display:flex; align-items:center; gap:7px; height:32px; padding:0 9px; border:1px solid #ece8f1; border-radius:8px; background:#fff; font:600 12px inherit; font-family:'JetBrains Mono',Consolas,monospace; color:#4a4453; cursor:pointer; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
    .pd-olt i { font-size:12px; color:#b9b1c2; flex:none; }
    .pd-olt:hover { border-color:#d9c4d3; }
    .pd-olt.on { border-color:#7b0061; background:#fbf3f8; color:#7b0061; }
    .pd-olt.on i { color:#7b0061; }
    .pd-cmds summary { cursor:pointer; font-size:12px; color:#6f6879; font-weight:600; }
    .pd-cmds pre { margin:8px 0 0; padding:10px 12px; border-radius:9px; background:#1f1a26; color:#f1edf4; font-size:12px; white-space:pre-wrap; }
    .pd-f { display:flex; justify-content:flex-end; gap:8px; padding:12px 18px; border-top:1px solid #f1edf4; background:#fbfafc; }
    .pd-act { margin-right:auto; display:inline-flex; align-items:center; gap:7px; font-size:12px; color:#7b0061; font-weight:600; }
    .pd-res { display:flex; flex-direction:column; gap:6px; }
    .pd-r { display:flex; align-items:center; gap:9px; padding:8px 11px; border-radius:9px; background:#f3fbf6; font-size:12.5px; }
    .pd-r.no { background:#fdf2f4; }
    .pd-r i { color:#15803d; } .pd-r.no i { color:#c0123a; }
    .pd-r b { font-family:'JetBrains Mono',Consolas,monospace; font-size:12px; min-width:110px; }
    .pd-r span { color:#4a4453; } .pd-r.no span { color:#9f1239; }
    @media (max-width:640px) { .pd-campos { grid-template-columns:1fr; } .pd-olts-l { grid-template-columns:repeat(2,minmax(0,1fr)); } }
    .pl-olts { border:1px solid var(--border,#e3e6ee); border-radius:12px; padding:10px 12px; }
    .pl-olts-h { display:flex; align-items:center; gap:8px; margin-bottom:8px; font-size:13px; }
    .pl-olts-h b { margin-right:auto; }
    .pl-olts-l { display:grid; grid-template-columns:repeat(auto-fill,minmax(210px,1fr)); gap:6px 12px; font-size:12.5px; }
    .pl-olts-l label { display:flex; align-items:center; gap:7px; cursor:pointer; }
    .us-head { display:flex; align-items:center; gap:12px; flex-wrap:wrap; padding:12px 18px; border-bottom:1px solid var(--border,#e3e6ee); }
    .us-tit { display:flex; align-items:center; gap:8px; }
    .us-tit h2 { margin:0; font-size:15px; font-weight:700; }
    .us-cnt { font-size:11.5px; font-weight:700; background:#f3e3ee; color:#7b0061; border-radius:999px; padding:1px 8px; }
    .us-chips { display:flex; gap:6px; flex-wrap:wrap; }
    .us-chips button { border:1px solid var(--border,#e3e6ee); background:#fff; border-radius:999px; padding:3px 10px; font:600 11.5px inherit; font-family:inherit; color:#4a4453; cursor:pointer; }
    .us-chips button em { font-style:normal; color:#8a8296; margin-left:3px; }
    .us-chips button.on { background:#7b0061; border-color:#7b0061; color:#fff; } .us-chips button.on em { color:#f3d9ea; }
    .us-buscar { margin-left:auto; display:flex; align-items:center; gap:6px; border:1px solid var(--border,#e3e6ee); border-radius:8px; padding:4px 10px; background:#fff; }
    .us-buscar i { color:#9a93a3; font-size:12px; }
    .us-buscar input { border:0; outline:0; font:12.5px inherit; font-family:inherit; width:160px; background:transparent; }
    .us-head > .oc-btn:last-child { margin-left:0; }
    .us-head .us-tit + .oc-btn { margin-left:auto; }
    .pl-espera { display:flex; gap:12px; align-items:flex-start; margin:14px 18px 16px; padding:12px 14px; border:1px solid #e6dcef; background:#fbf8fd; border-radius:12px; }
    .pl-espera > i { color:#7b0061; font-size:18px; margin-top:1px; }
    .pl-espera > div { flex:1; display:flex; flex-direction:column; gap:4px; }
    .pl-espera b { font-size:13px; color:#1f1a26; }
    .pl-espera span { font-size:12px; color:#6f6879; line-height:1.45; }
    .pl-bar { height:5px; border-radius:999px; background:#ece6f1; overflow:hidden; margin-top:6px; }
    .pl-bar i { display:block; height:100%; background:#7b0061; border-radius:999px; transition:width 1s linear; }
    .ur { margin:10px 18px 6px; border-radius:12px; border:1px solid #cdeedb; background:#f5fcf8; padding:10px 14px 12px; font-size:12.5px; }
    .ur.mal { border-color:#f5c2cd; background:#fff7f9; }
    .ur.va { border-color:#e6dcef; background:#fbf8fd; }
    .ur.va .ur-h > i { color:#7b0061; font-size:16px; }
    .ur-txt { margin:6px 0 0 23px; color:#6f6879; }
    .ur-txt code { font-family:'JetBrains Mono',Consolas,monospace; font-size:11.5px; background:#fff; border:1px solid #ece6f1; border-radius:5px; padding:0 5px; }
    .ur-h { display:flex; align-items:center; gap:8px; }
    .ur-h > i { font-size:15px; color:#15803d; } .ur.mal .ur-h > i { color:#c0123a; }
    .ur-h b { font-size:13px; color:#1f1a26; }
    .ur-x { margin-left:auto; width:26px; height:26px; border:0; background:transparent; border-radius:7px; color:#8a8296; cursor:pointer; display:grid; place-items:center; }
    .ur-x:hover { background:#0000000d; }
    .ur-err { margin:6px 0 0 23px; color:#9f1239; line-height:1.45; }
    .ur-pasos { list-style:none; margin:8px 0 0 23px; padding:0; display:flex; flex-direction:column; gap:4px; }
    .ur-pasos li { display:flex; align-items:baseline; gap:8px; flex-wrap:wrap; }
    .ur-pasos li > i { font-size:10px; color:#15803d; width:12px; }
    .ur-pasos li.no > i { color:#c0123a; }
    .ur-pasos code { font-family:'JetBrains Mono',Consolas,monospace; font-size:11.5px; background:#ffffffc0; border:1px solid #ece6f1; border-radius:6px; padding:1px 7px; color:#2a2430; }
    .ur-pasos li span { color:#6f6879; font-size:11.5px; }
    .ur-pasos li.no span { color:#9f1239; }
    .ur-pie { display:block; margin:8px 0 0 23px; color:#6f6879; }
    .us-strip { display:flex; align-items:center; gap:10px; margin:12px 18px 4px; padding:8px 12px; border-radius:10px; font-size:12.5px; }
    .us-strip.warn { background:#fff8ea; border:1px solid #f4dfae; color:#5c4100; }
    .us-strip.ok { background:#ecfdf3; border:1px solid #b7ebc9; color:#14532d; }
    .us-strip > i { font-size:15px; flex:none; }
    .us-strip > span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .us-strip code, .us-vacio code { font-family:'JetBrains Mono',Consolas,monospace; font-size:11.5px; background:#ffffffa0; border-radius:4px; padding:0 4px; }
    .us-link { margin-left:auto; flex:none; color:#7b0061; font-weight:600; text-decoration:none; display:inline-flex; align-items:center; gap:5px; white-space:nowrap; }
    .us-link:hover { text-decoration:underline; }
    .us-acc { margin-left:auto; flex:none; }
    .us-link + .us-acc { margin-left:8px; }
    .us-tabla { padding:6px 0 4px; }
    .ss-fila { display:grid; grid-template-columns:110px minmax(140px,1fr) 110px minmax(130px,1fr) minmax(200px,1.3fr); align-items:center; gap:14px; padding:9px 18px; border-bottom:1px solid #f1f3f7; font-size:12.5px; }
    .ss-fila:last-child { border-bottom:0; }
    .ss-fila.vieja { background:#fffaf0; }
    .ss-fila .rojo { color:#c0123a; font-weight:700; }
    .us-tag.mal { background:#fdecef; color:#c0123a; }
    .hs { padding:2px 0; }
    .hs-f { display:grid; grid-template-columns:130px minmax(0,1fr) 70px 200px 20px; align-items:center; gap:14px; padding:9px 18px; border-bottom:1px solid #f1f3f7; font-size:12.5px; cursor:pointer; }
    .hs-f:hover, .hs-f.abierta { background:#fbf8fb; }
    .hs-t { color:#6f6879; font-size:12px; }
    .hs-a { display:flex; align-items:center; gap:8px; min-width:0; }
    .hs-a b { font-weight:600; color:#1f1a26; white-space:nowrap; }
    .hs-c { font-family:'JetBrains Mono',Consolas,monospace; font-size:11.5px; color:#6f6879; background:#f6f3f8; border-radius:5px; padding:1px 7px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; }
    .hs-u { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .hs-ch { color:#b0a8b8; font-size:12px; }
    .hs-u b { font-weight:600; color:#3d3747; }
    .hs-via { margin-left:6px; font-size:11px; color:#9a93a3; cursor:help; }
    .hs-det { padding:8px 18px 12px 162px; background:#fbf8fb; border-bottom:1px solid #f1f3f7; }
    .hs-det pre { margin:0; font-family:'JetBrains Mono',Consolas,monospace; font-size:11.5px; white-space:pre-wrap; color:#2a2430; }
    .hs-cmds { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:4px; }
    .hs-cmds li { display:flex; gap:10px; align-items:baseline; font-size:12px; }
    .hs-cmds code { font-family:'JetBrains Mono',Consolas,monospace; font-size:11.5px; color:#2a2430; }
    .hs-pie { display:flex; align-items:center; justify-content:space-between; padding:10px 18px; border-top:1px solid var(--border,#e3e6ee); }
    .us-acc { text-align:right; }
    .us-del { width:30px; height:30px; border:0; border-radius:8px; background:transparent; color:#a39aab; cursor:pointer; display:inline-grid; place-items:center; }
    .us-del:hover:not(:disabled) { background:#fdecef; color:#c0123a; }
    .us-del:disabled { cursor:default; }
    .us-lock { color:#c9c3cf; font-size:12px; margin-right:9px; }
    .us-fila { display:grid; grid-template-columns:minmax(220px,1.1fr) minmax(220px,1fr) minmax(200px,1fr) 44px; align-items:center; gap:16px; padding:9px 18px; border-bottom:1px solid #f1f3f7; font-size:13px; }
    .us-fila:last-child { border-bottom:0; }
    .us-fila:not(.us-th):hover { background:#fbf8fb; }
    .us-th { font-size:11px; text-transform:uppercase; letter-spacing:.05em; color:#8a8296; font-weight:600; padding-top:6px; padding-bottom:6px; border-bottom:1px solid var(--border,#e3e6ee); }
    .us-nom { display:flex; align-items:center; gap:10px; min-width:0; }
    .us-nom b { font-family:'JetBrains Mono',Consolas,monospace; font-size:12.5px; color:#1f1a26; overflow:hidden; text-overflow:ellipsis; }
    .us-av { width:28px; height:28px; flex:none; border-radius:8px; display:grid; place-items:center; font-style:normal; font-weight:700; font-size:12px; background:#eef0f4; color:#4a5263; }
    .us-av[data-n="alto"] { background:#f3e3ee; color:#7b0061; }
    .us-av[data-n="medio"] { background:#e8f0fe; color:#1d4ed8; }
    .us-niv { display:flex; align-items:center; gap:8px; }
    .us-niv b { font-size:13px; min-width:16px; text-align:right; }
    .us-niv small { color:#9a93a3; font-size:11px; }
    .us-rol { font-style:normal; font-size:11.5px; font-weight:700; border-radius:999px; padding:3px 10px; background:#eef0f4; color:#4a5263; cursor:help; }
    .us-rol[data-n="alto"] { background:#f3e3ee; color:#7b0061; }
    .us-rol[data-n="medio"] { background:#e8f0fe; color:#1d4ed8; }
    .us-ses { margin-left:4px; }
    .us-bar { width:120px; height:6px; border-radius:999px; background:#eef0f4; overflow:hidden; flex:none; }
    .us-bar i { display:block; height:100%; border-radius:999px; background:#9aa3b2; }
    .us-bar i[data-n="alto"] { background:#7b0061; }
    .us-bar i[data-n="medio"] { background:#3b82f6; }
    .us-tag { display:inline-flex; align-items:center; gap:6px; font-style:normal; font-size:11.5px; font-weight:600; border-radius:999px; padding:3px 10px; }
    .us-tag i { font-size:11px; }
    .us-tag.mon { background:#e8f0fe; color:#1d4ed8; }
    .us-tag.ter { background:#ecfdf3; color:#15803d; }
    .us-vacio { padding:16px 18px; color:#6f6879; font-size:12.5px; }
    .us-crudo { margin:6px 0 0; padding:10px 12px; background:#faf8fc; border:1px solid var(--border,#e3e6ee); border-radius:8px; white-space:pre-wrap; font:12px 'JetBrains Mono',Consolas,monospace; color:#2a2430; }
    .us-term { display:flex; align-items:center; gap:14px; margin:14px 18px; padding:14px 16px; border-radius:12px; background:#fff8ea; border:1px solid #f4dfae; color:#5c4100; }
    .us-term.ok { background:#ecfdf3; border-color:#b7ebc9; color:#14532d; }
    .us-term > i { font-size:22px; }
    .us-term b { display:block; font-size:13.5px; margin-bottom:3px; }
    .us-term span { font-size:12.5px; line-height:1.45; }
    .us-conf { margin:0 18px 14px; padding:14px 16px; border-radius:12px; border:1px solid var(--border,#e3e6ee); background:#fbfafc; font-size:13px; }
    .us-conf p { margin:0 0 8px; } .us-conf p.warn { color:#9a3412; margin-top:8px; }
    .us-conf pre, .us-res pre { font-family:'JetBrains Mono',Consolas,monospace; font-size:12px; background:#fff; border:1px solid var(--border,#e3e6ee); border-radius:8px; padding:10px 12px; margin:0 0 10px; white-space:pre-wrap; }
    .us-res { margin:0 18px 14px; padding:12px 14px; border-radius:12px; background:#fdecef; color:#8c0f2e; font-size:12.5px; display:flex; flex-direction:column; gap:4px; }
    .us-res.ok { background:#ecfdf3; color:#14532d; }
    .us-res b { font-size:13.5px; }
    .oc-tabs em.warn { background:#fef3c7; color:#b45309; }
    .sg-sp { flex:1; }
    .sg-alert { display:flex; gap:10px; align-items:flex-start; margin:12px 18px 0; padding:10px 12px; border-radius:10px;
                background:#fff7ed; border:1px solid #fed7aa; color:#9a3412; font-size:12.5px; }
    .sg-nav td { color:var(--muted,#6b7280); }
    .sg-cmd { white-space:normal !important; word-break:break-word; }
    .sg-cmd .badge { margin-left:8px; }
    .sg-prev { margin:12px 18px 0; }
    .sg-prev b { font-size:12.5px; }
    .sg-prev pre { margin:6px 0 0; max-height:220px; overflow:auto; background:var(--soft,#f6f7f9); border:1px solid var(--border,#e3e6ee);
                   border-radius:10px; padding:10px 12px; font-size:12px; }
    .sg-foot { display:flex; align-items:center; gap:10px; flex-wrap:wrap; padding:12px 18px; border-top:1px solid var(--border,#e3e6ee); margin-top:12px; }
    pre { background:#0f172a; color:#e2e8f0; padding:12px 14px; border-radius:10px; font-size:12px; line-height:1.55; overflow:auto;
          max-height:260px; margin:8px 0 0; white-space:pre; }

    .pp-cuerpo { padding:6px 18px 16px; }
    .pp-slot + .pp-slot { margin-top:6px; }
    .pp-sh { display:flex; align-items:center; gap:7px; padding:10px 0 8px; font-size:12px; color:#6f6879; }
    .pp-sh b { color:#1f1a26; font-size:13px; margin-right:4px; }
    .pp-sh i { font-style:normal; color:#c9c3cf; }
    .pp-sh .on { color:#15803d; font-weight:600; } .pp-sh .off { color:#c0123a; font-weight:600; }
    .pp-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(168px,1fr)); gap:8px; }
    .pp { border:1px solid var(--border,#e3e6ee); border-radius:10px; padding:8px 10px 9px; background:#fff; display:flex; flex-direction:column; gap:5px; transition:border-color .12s, box-shadow .12s; }
    .pp:hover { border-color:#d9c4d3; box-shadow:0 2px 8px #7b006110; }
    .pp.vacio { background:#fbfbfc; }
    .pp.alerta { border-color:#f5c2cd; }
    .pp-l1 { display:flex; align-items:center; gap:6px; }
    .pp-l1 > b { font-size:12.5px; color:#1f1a26; }
    .pp-acc { margin-left:auto; display:flex; gap:2px; }
    .pp-ib { width:24px; height:24px; border:0; border-radius:6px; background:transparent; color:#8a8296; cursor:pointer; display:grid; place-items:center; padding:0; }
    .pp-ib i { font-size:12px; }
    .pp-ib:hover { background:#f3e3ee; color:#7b0061; }
    .pp-ib.alta:hover, .pp-ib.critica:hover { background:#fdecef; color:#c0123a; }
    .pp-l2 { display:flex; align-items:baseline; gap:4px; font-size:12px; }
    .pp-l2 b { font-size:14px; color:#1f1a26; }
    .pp-l2 small { color:#8a8296; font-size:11.5px; }
    .pp-los { margin-left:auto; font-style:normal; font-size:10.5px; font-weight:700; color:#c0123a; background:#fdecef; border-radius:999px; padding:0 7px; }
    .pp-bar { height:4px; border-radius:999px; background:#eef0f4; overflow:hidden; }
    .pp-bar i { display:block; height:100%; background:#16a34a; border-radius:999px; }
    .pp.alerta .pp-bar i { background:#f59e0b; }
    .oc-tit { margin:0 6px 0 0; font-size:17px; font-weight:700; display:flex; align-items:center; gap:8px; white-space:nowrap; }
    .oc-tit i { color:var(--primary); font-size:15px; }
    .oc-bar .oc-olt { height:36px; width:250px; border-radius:10px; }
    .oc-bar .oc-liv, .oc-bar > .oc-btn { height:36px; }
    .oc-bar .oc-switch { margin-left:4px; padding:5px 12px 5px 8px; }
    .oc-stale:not(.inner) { padding:7px 12px; align-items:center; }
    .oc-stale:not(.inner) i { margin-top:0; }
    .tj { padding:4px 0 6px; }
    .tj-f { display:grid; grid-template-columns:110px minmax(160px,1fr) 140px minmax(220px,1.2fr) 130px; align-items:center; gap:14px; padding:9px 18px; border-bottom:1px solid #f1f3f7; font-size:12.5px; }
    .tj-f:last-child { border-bottom:0; }
    .tj-f:not(.tj-th):hover { background:#fbf8fb; }
    .tj-th { font-size:11px; text-transform:uppercase; letter-spacing:.05em; color:#8a8296; font-weight:600; padding-top:7px; padding-bottom:7px; border-bottom:1px solid var(--border,#e3e6ee); }
    .tj-temp { font-style:normal; font-weight:700; font-size:13px; padding:2px 9px; border-radius:999px; background:#eef0f4; font-variant-numeric:tabular-nums; }
    .tj-temp.rx-ok { background:#ecfdf3; } .tj-temp.rx-warn { background:#fff7ed; } .tj-temp.rx-bad { background:#fdecef; }
    .tj-temp small { font-weight:500; font-size:10.5px; margin-left:2px; opacity:.75; }
    .tj-cli { display:flex; align-items:center; gap:5px; }
    .tj-cli b { font-size:13.5px; } .tj-cli small { color:#8a8296; font-size:11.5px; margin-right:6px; }
    .oc-cards { display:grid; grid-template-columns:repeat(auto-fill,minmax(200px,1fr)); gap:12px; padding:16px 18px; }
    .oc-tcard { border:1px solid var(--border,#e3e6ee); border-radius:12px; padding:14px; display:flex; flex-direction:column; gap:6px; }
    .p-btns { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; margin-top:4px; }
    .p-btns .oc-btn { padding:0 6px; }
    .oc-slots { display:flex; gap:6px; flex-wrap:wrap; margin-left:auto; }
    .oc-slots button { height:30px; padding:0 12px; border-radius:999px; border:1px solid var(--border,#e3e6ee); background:var(--panel,#fff);
                       color:var(--muted); font-size:12px; font-weight:600; cursor:pointer; }
    .oc-slots button.on { background:var(--primary); border-color:var(--primary); color:#fff; }
    .t-top { display:flex; flex-direction:column; }
    .t-slot { font-weight:700; font-size:14px; }
    .t-kind { font-size:11.5px; color:var(--muted); }
    .t-temp { font-size:26px; font-weight:700; font-variant-numeric:tabular-nums; }
    .t-temp em { font-style:normal; font-size:12px; color:var(--muted); margin-left:3px; }
    .t-cli { font-size:12px; color:var(--muted); margin-bottom:4px; }

    .oc-acts { display:grid; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); gap:10px; padding:16px 18px; }
    .oc-act { --c:var(--primary); position:relative; display:flex; align-items:center; gap:12px; padding:12px 14px; text-align:left;
              border:1px solid var(--border,#e3e6ee); background:var(--panel,#fff); border-radius:12px; cursor:pointer; color:inherit;
              text-decoration:none; transition:border-color .12s, box-shadow .12s, transform .05s; }
    .oc-act.media { --c:var(--warn); } .oc-act.alta { --c:var(--bad); } .oc-act.baja { --c:var(--ok); }
    .oc-act:hover { border-color:var(--c); box-shadow:0 2px 10px rgba(15,23,42,.06); }
    .oc-act:active { transform:translateY(1px); }
    .oc-act .ic, .cf-head .ic { width:38px; height:38px; border-radius:10px; flex-shrink:0; display:flex; align-items:center; justify-content:center;
              background:color-mix(in srgb, var(--c) 12%, transparent); color:var(--c); font-size:16px; }
    .oc-act .tx { display:flex; flex-direction:column; min-width:0; }
    .oc-act .tx b { font-size:13px; font-weight:600; }
    .oc-act .tx small { font-size:11.5px; color:var(--muted); line-height:1.35; }
    .oc-act .tag { position:absolute; top:-8px; right:10px; font-size:9.5px; font-weight:700; text-transform:uppercase; letter-spacing:.04em;
              padding:2px 7px; border-radius:6px; background:#fff7ed; color:#c2410c; border:1px solid #fed7aa; }
    .oc-note-foot { padding:0 18px 16px; font-size:12px; color:var(--muted); }
    .oc-note-foot i { font-size:11px; margin-right:4px; }

    .oc-btn { display:inline-flex; align-items:center; justify-content:center; gap:7px; height:36px; padding:0 16px; border-radius:10px;
              font-size:13px; font-weight:600; cursor:pointer; border:1px solid transparent; transition:filter .12s; white-space:nowrap; }
    .oc-btn.sm { height:30px; padding:0 12px; font-size:12px; }
    .oc-btn.full { width:100%; }
    .oc-btn i { font-size:12px; }
    .oc-btn.ghost { background:var(--panel,#fff); border-color:var(--border,#e3e6ee); color:var(--text); }
    .oc-btn.ghost:hover { background:var(--soft); }
    .oc-btn.solid { color:#fff; background:var(--primary); }
    .oc-btn.solid.media { background:var(--warn); } .oc-btn.solid.alta { background:var(--bad); } .oc-btn.solid.baja { background:var(--ok); }
    .oc-btn.solid:hover { filter:brightness(1.07); }
    .oc-btn:disabled { opacity:.5; cursor:not-allowed; filter:none; }

    .oc-empty { display:flex; flex-direction:column; align-items:center; gap:6px; padding:44px 20px; text-align:center; }
    .oc-empty .em-ic { width:54px; height:54px; border-radius:16px; display:flex; align-items:center; justify-content:center;
                       background:var(--primary-soft,#f8e9f3); color:var(--primary); font-size:20px; margin-bottom:6px; }
    .oc-empty b { font-size:15px; } .oc-empty span { font-size:12.5px; color:var(--muted); max-width:440px; }

    /* diálogo */
    .oc-overlay { position:fixed; inset:0; z-index:1000; background:rgba(15,23,42,.45); display:flex; align-items:center; justify-content:center; padding:16px; }
    .oc-dialog { --c:var(--primary); width:min(560px,100%); max-height:calc(100vh - 32px); overflow:auto; background:var(--panel,#fff);
                 border-radius:16px; padding:18px; display:flex; flex-direction:column; gap:12px; box-shadow:0 24px 60px rgba(15,23,42,.3);
                 border-top:4px solid var(--c); }
    .oc-dialog.media { --c:var(--warn); } .oc-dialog.alta { --c:var(--bad); } .oc-dialog.baja { --c:var(--ok); }
    .cf-head { display:flex; align-items:center; gap:12px; }
    .cf-head b { font-size:15px; display:block; } .cf-head small { font-size:12px; color:var(--muted); }
    .note { display:flex; gap:8px; align-items:flex-start; font-size:12.5px; line-height:1.5; padding:9px 12px; border-radius:10px;
            background:rgba(59,130,246,.07); color:#1e3a8a; }
    .note i { margin-top:3px; font-size:12px; }
    .note.warn { background:#fff7ed; color:#9a3412; } .note.err { background:#fef2f2; color:#b91c1c; }
    .cf-fields { display:grid; grid-template-columns:repeat(auto-fill,minmax(200px,1fr)); gap:12px; }
    .cf-fields label { display:flex; flex-direction:column; gap:5px; font-size:12px; color:var(--muted); }
    .cf-fields label.full { grid-column:1/-1; }
    .cf-fields input { height:38px; padding:0 12px; border:1px solid var(--border,#e3e6ee); border-radius:10px; font-size:13.5px;
            background:var(--panel,#fff); color:var(--text); outline:none; }
    .cf-fields input[readonly] { background:var(--soft); }
    .cf-fields input:focus { border-color:var(--c); box-shadow:0 0 0 3px color-mix(in srgb, var(--c) 15%, transparent); }
    .cmds summary, .oc-result summary { cursor:pointer; font-size:12px; color:var(--muted); }
    .oc-result { display:flex; gap:12px; align-items:flex-start; padding:12px 14px; border-radius:12px; background:#fef2f2; border:1px solid #fecaca; }
    .oc-result.ok { background:#f0fdf4; border-color:#bbf7d0; }
    .oc-result > i { font-size:18px; color:var(--bad); margin-top:1px; }
    .oc-result.ok > i { color:var(--ok); }
    .oc-result div { display:flex; flex-direction:column; gap:4px; font-size:13px; min-width:0; flex:1; }
    .oc-result small { color:var(--muted); font-size:12px; }
    .cf-foot { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; padding-top:12px;
               border-top:1px solid var(--border,#e3e6ee); }
    .cf-btns { display:flex; gap:8px; margin-left:auto; }
    .blk { font-size:12px; color:#b45309; max-width:300px; }
  `],
})
export class OltConfig {
  private api = inject(NocApi);
  private notify = inject(NocNotify);

  readonly tabs: { id: Tab; label: string; icono: string }[] = [
    { id: 'puertos', label: 'Puertos PON', icono: 'pi-sitemap' },
    { id: 'planes', label: 'Planes', icono: 'pi-gauge' },
    { id: 'tarjetas', label: 'Tarjetas', icono: 'pi-th-large' },
    { id: 'red', label: 'VLAN y perfiles', icono: 'pi-tags' },
    { id: 'sistema', label: 'Sistema', icono: 'pi-cog' },
    { id: 'singuardar', label: 'Sin guardar', icono: 'pi-save' },
    { id: 'usuarios', label: 'Usuarios', icono: 'pi-users' },
    { id: 'sesiones', label: 'Sesiones', icono: 'pi-sign-in' },
    { id: 'historial', label: 'Historial', icono: 'pi-history' },
  ];
  tab = signal<Tab>('puertos');

  estado = signal<any>(null);
  writeEnabled = signal(false);

  // ---- Planes (profile traffic NNN-MBPS) ----
  pl = signal<any>(null);
  plError = signal('');
  plCargando = signal(false);
  plForm = signal<any>(null);
  plFormError = signal('');
  plEnviando = signal(false);
  plRes = signal<any>(null);
  plBorrar = signal<any>(null);
  cmp = signal<any>(null);
  cmpCargando = signal(false);
  totalClientesPlanes = computed(() => (this.pl()?.planes || []).reduce((a: number, x: any) => a + (x.clientes || 0), 0));

  plNombre(mbps: number) { const n = Math.max(0, Math.round(+mbps || 0)); return String(n).padStart(3, '0') + '-MBPS'; }
  mbpsTxt(kbps: number) { const v = (+kbps || 0) / 1000; return (v >= 100 ? v.toFixed(0) : v.toFixed(1)).replace('.', ',') + ' Mbps'; }
  /** INNO-CAYA-OLT-ZTE-01 -> CAYA-01 (se deja el número: CAYA tiene 01 y 02). */
  oltCorta(n: string) { return String(n || '').replace(/^INNO-/, '').replace(/-OLT-ZTE-(\d+)$/, '-$1').replace(/-ACC\d+$/, ''); }

  /** Segundos que lleva leyendo los planes (para que se vea que trabaja). */
  plSeg = signal(0);
  /** Segundos que lleva enviando un plan (crear / borrar). */
  envSeg = signal(0);
  private envReloj: any;
  private relojEnvio(on: boolean) {
    clearInterval(this.envReloj);
    if (on) { this.envSeg.set(0); this.envReloj = setInterval(() => this.envSeg.update((v) => v + 1), 1000); }
  }
  private plReloj: any;
  minTxt(s: number) { return s < 60 ? s + ' s' : Math.round(s / 60) + ' min'; }

  cargarPlanes(forzar = false) {
    const id = this.oltId();
    if (!id) return;
    this.plCargando.set(true); this.plError.set('');
    this.plSeg.set(0);
    clearInterval(this.plReloj);
    this.plReloj = setInterval(() => this.plSeg.update((v) => v + 1), 1000);
    const fin = () => { this.plCargando.set(false); clearInterval(this.plReloj); };
    this.api.oltcPlanes(id, forzar).subscribe({
      next: (r) => { fin(); if (this.oltId() === id) this.pl.set(r); },
      error: (e: any) => { fin(); this.pl.set(null); this.plError.set(e?.message || 'No se pudo leer la OLT.'); },
    });
  }
  sugerir(f: any) {
    if (f.editar) return;
    const n = Math.max(0, Math.round(+f.mbps || 0));
    f.sir = n * 1024; f.pir = (n + 10) * 1024;
  }
  nuevoPlan() {
    const f = { editar: false, mbps: 100, sir: 0, pir: 0, olts: new Set<number>(this.oltId() ? [this.oltId()!] : []) };
    this.sugerir(f);
    this.plFormError.set(''); this.plRes.set(null); this.plForm.set(f);
  }
  editarPlan(x: any) {
    this.plFormError.set(''); this.plRes.set(null);
    this.plForm.set({ editar: true, mbps: x.mbps, sir: x.sir, pir: x.pir, olts: new Set<number>(this.oltId() ? [this.oltId()!] : []) });
  }
  /** Si el plan (o uno con la misma velocidad y otro largo de nombre: 100 / 0100) ya está en esta OLT. */
  planExiste(mbps: any): string {
    const n = Math.round(+mbps || 0);
    if (!n) return '';
    const x = (this.pl()?.planes || []).find((p: any) => +p.mbps === n);
    return x ? x.nombre : '';
  }
  alternar(f: any, id: number) { f.olts.has(id) ? f.olts.delete(id) : f.olts.add(id); this.plForm.set({ ...f }); }
  marcarTodas(f: any, si: boolean) { f.olts = new Set<number>(si ? this.olts().map((o) => o.id) : []); this.plForm.set({ ...f }); }
  guardarPlan(f: any) {
    const mbps = Math.round(+f.mbps || 0), sir = Math.round(+f.sir || 0), pir = Math.round(+f.pir || 0);
    if (mbps < 1) { this.plFormError.set('Ponga la velocidad del plan.'); return; }
    if (sir > pir) { this.plFormError.set('El garantizado no puede ser mayor que el máximo.'); return; }
    this.plFormError.set(''); this.plEnviando.set(true); this.relojEnvio(true);
    this.api.oltcPlanGuardar({ olts: [...f.olts], mbps, sir, pir }).subscribe({
      next: (r) => {
        this.plEnviando.set(false); this.relojEnvio(false); this.plRes.set(r);
        // La lista se actualiza sola apenas se envía: el NOC ya la corrigió, no vuelve a leer la OLT.
        if (this.oltId() && f.olts.has(this.oltId())) this.cargarPlanes();
        if (this.cmp()) this.compararPlanes();
      },
      error: (e: any) => { this.plEnviando.set(false); this.relojEnvio(false); this.plFormError.set(e?.message || 'No se pudo enviar.'); },
    });
  }
  borrarPlan(b: any) {
    const id = this.oltId();
    if (!id) return;
    this.plFormError.set(''); this.plEnviando.set(true); this.relojEnvio(true);
    this.api.oltcPlanBorrar(id, b.nombre).subscribe({
      next: (r) => {
        this.plEnviando.set(false); this.relojEnvio(false);
        const o = r?.olts?.[0];
        if (r?.ok) { this.plBorrar.set(null); this.notify.ok('Plan ' + b.nombre + ' borrado.'); this.cargarPlanes(); }
        else this.plFormError.set(o?.error || (o?.output ? 'La OLT no lo aceptó: ' + o.output.slice(-300) : (r?.error || 'No se pudo borrar.')));
      },
      error: (e: any) => { this.plEnviando.set(false); this.relojEnvio(false); this.plFormError.set(e?.message || 'No se pudo borrar.'); },
    });
  }
  compararPlanes() {
    this.cmpCargando.set(true);
    this.api.oltcPlanesTodas().subscribe({
      next: (r) => {
        this.cmpCargando.set(false);
        const olts: any[] = r?.olts || [];
        const filas = new Map<string, any>();
        for (const o of olts) for (const p of (o.planes || [])) {
          if (!filas.has(p.nombre)) filas.set(p.nombre, { nombre: p.nombre, mbps: p.mbps, en: {}, faltan: [] });
          filas.get(p.nombre).en[o.id] = p;
        }
        for (const f of filas.values()) f.faltan = olts.filter((o) => o.ok && !f.en[o.id]).map((o) => o.id);
        this.cmp.set({ olts, filas: [...filas.values()].sort((a, b) => a.mbps - b.mbps) });
      },
      error: (e: any) => { this.cmpCargando.set(false); this.notify.error(e?.message || 'No se pudieron leer las OLT.'); },
    });
  }
  crearEnFaltantes(f: any) {
    const ref: any = Object.values(f.en)[0] || {};
    this.plFormError.set(''); this.plRes.set(null);
    this.plForm.set({ editar: false, mbps: f.mbps, sir: ref.sir, pir: ref.pir, olts: new Set<number>(f.faltan) });
  }

  // ---- Usuarios de la OLT ----
  usu = signal<any>(null);
  usuError = signal('');
  usuCargando = signal(false);
  usuConfirmar = signal(false);
  usuEnviando = signal(false);
  usuRes = signal<any>(null);
  usuQ = signal('');
  usuNivel = signal<string | null>(null);
  /** Niveles presentes en la OLT, de mayor a menor, con cuantos usuarios tiene cada uno. */
  /** Clave de agrupación: el rol (supervisor, administrator…) o el nivel numérico en las OLT que lo usan. */
  private clavePermiso(x: any): string { return x?.rol || (x?.privilegio != null ? 'nivel ' + x.privilegio : '—'); }
  private pesoPermiso(k: string): number {
    const orden: Record<string, number> = { supervisor: 40, administrator: 30, admin: 30, operator: 20, user: 10, guest: 5, viewer: 5 };
    if (orden[k] != null) return orden[k];
    const n = parseInt(String(k).replace('nivel ', ''), 10);
    return isNaN(n) ? 0 : n;
  }
  usuNiveles = computed(() => {
    const m = new Map<string, number>();
    for (const x of this.usu()?.usuarios || []) { const n = this.clavePermiso(x); m.set(n, (m.get(n) || 0) + 1); }
    return [...m.entries()].map(([nivel, cant]) => ({ nivel, cant })).sort((a, b) => this.pesoPermiso(b.nivel) - this.pesoPermiso(a.nivel));
  });
  rolTxt(k: string): string {
    const t: Record<string, string> = { supervisor: 'Supervisor', administrator: 'Administrador', admin: 'Administrador', operator: 'Operador', guest: 'Invitado', user: 'Usuario', viewer: 'Solo ver', '—': 'Sin dato' };
    return t[k] || (String(k).startsWith('nivel ') ? 'Nivel ' + String(k).slice(6) : k);
  }
  rolAyuda(r: string): string {
    return r === 'supervisor' ? 'Supervisor: es el permiso que tiene vsistemas, con el que el NOC configura la OLT (enganchar, planes, guardar).'
      : r === 'administrator' ? 'Administrador. Lo que permite exactamente lo dice la OLT con «username … privilege ?».'
      : 'Permiso de la OLT: ' + r;
  }
  /** Usuarios filtrados, de mayor a menor nivel y luego por nombre. */
  usuLista = computed(() => {
    const q = this.usuQ().trim().toLowerCase(), n = this.usuNivel();
    return [...(this.usu()?.usuarios || [])]
      .filter((x: any) => (!q || String(x.usuario).toLowerCase().includes(q)) && (n === null || this.clavePermiso(x) === n))
      .sort((a: any, b: any) => this.pesoPermiso(this.clavePermiso(b)) - this.pesoPermiso(this.clavePermiso(a)) || String(a.usuario).localeCompare(String(b.usuario)));
  });
  nivelClase(x: any) { const n = this.pesoPermiso(this.clavePermiso(x)); return n >= 15 ? 'alto' : n >= 5 ? 'medio' : 'bajo'; }
  irTab(t: Tab) { this.tab.set(t); if (t === 'usuarios') this.cargarUsuarios(); if (t === 'sesiones') this.cargarSesiones(); if (t === 'planes' && !this.pl()) this.cargarPlanes(); }
  cargarUsuarios() {
    const id = this.oltId();
    if (!id) return;
    this.usuCargando.set(true); this.usuError.set('');
    this.api.oltcUsuarios(id).subscribe({
      next: (r) => { this.usuCargando.set(false); if (this.oltId() === id) this.usu.set(r); },   // si ya cambió de OLT, se descarta
      error: (e: any) => { this.usuCargando.set(false); this.usu.set(null); this.usuError.set(e?.message || 'No se pudo leer la OLT.'); },
    });
  }
  // ---- Sesiones (show users) ----
  ses = signal<any>(null);
  sesCargando = signal(false);
  sesError = signal('');
  colgadas = computed(() => (this.ses()?.sesiones || []).filter((r: any) => r.idleSeg > 900 && !r.yo && !r.consola).length);
  cargarSesiones() {
    const id = this.oltId();
    if (!id) return;
    this.sesCargando.set(true); this.sesError.set('');
    this.api.oltcSesiones(id).subscribe({
      next: (r) => { this.sesCargando.set(false); if (this.oltId() === id) this.ses.set(r); },
      error: (e: any) => { this.sesCargando.set(false); this.ses.set(null); this.sesError.set(e?.message || 'No se pudo leer la OLT.'); },
    });
  }

  usuBorrando = signal('');
  private confirmar = inject(ConfirmarService);
  private registro = inject(FeedbackRegistro);

  /** Borra un usuario de la OLT, preguntando antes (el del monitoreo no se ofrece). */
  async borrarUsuario(x: any) {
    const id = this.oltId();
    if (!id || this.usuBorrando()) return;
    if (!this.writeEnabled()) {
      this.usuRes.set({ accion: 'borrar', usuario: x.usuario, ok: false, error: 'Encienda primero el «Envío a la OLT» (arriba a la derecha).' });
      return;
    }
    const si = await this.confirmar.preguntar({
      titulo: `¿Borrar ${x.usuario} de ${this.olt()?.name}?`,
      texto: `Se envía «no username ${x.usuario}» y se guarda. Esa persona ya no podrá entrar a esta OLT. Queda en el historial.`,
      boton: 'Sí, borrar usuario',
      peligro: true,
    });
    if (!si) return;
    this.usuBorrando.set(x.usuario); this.usuRes.set(null);
    this.api.oltcBorrarUsuario(id, x.usuario).subscribe({
      next: (r) => { this.registro.marcar(); this.usuBorrando.set(''); this.usuRes.set({ ...r, accion: 'borrar', usuario: x.usuario }); if (r?.ok) this.cargarUsuarios(); },
      error: (e: any) => { this.usuBorrando.set(''); this.usuRes.set({ accion: 'borrar', usuario: x.usuario, ok: false, error: e?.message || 'No se pudo borrar.' }); },
    });
  }

  crearUsuarioTerminal() {
    const id = this.oltId();
    if (!id) return;
    this.usuEnviando.set(true); this.usuRes.set(null);
    this.api.oltcCrearUsuarioTerminal(id).subscribe({
      next: (r) => { this.registro.marcar(); this.usuEnviando.set(false); this.usuConfirmar.set(false); this.usuRes.set(r); if (r?.ok) this.cargarUsuarios(); },
      error: (e: any) => { this.usuEnviando.set(false); this.usuRes.set({ ok: false, error: e?.message || 'No se pudo enviar.' }); },
    });
  }
  olts = signal<ZteOltRow[]>([]);
  livianoEnviando = signal(false);

  cambiarLiviano(o: ZteOltRow, activo: boolean) {
    this.livianoEnviando.set(true);
    this.api.oltcLiviano(o.id, activo).subscribe({
      next: (r: any) => {
        this.livianoEnviando.set(false);
        if (r?.ok === false) { this.notify.error(r?.error || 'No se pudo cambiar el modo liviano.'); return; }
        this.olts.set(this.olts().map((x) => x.id === o.id ? { ...x, snmpLiviano: activo } : x));
        this.notify.ok(activo ? 'Modo liviano encendido: el NOC consulta menos esta OLT.' : 'Modo liviano apagado: monitoreo completo.');
      },
      error: (e: any) => { this.livianoEnviando.set(false); this.notify.error(e?.message || 'No se pudo cambiar el modo liviano.'); },
    });
  }
  oltId = signal<number | null>(null);
  olt = computed(() => this.olts().find((x) => x.id === this.oltId()) || null);
  familia = signal<string | null>(null);
  cargando = signal(false);

  onus = signal<OnuRow[]>([]);
  /** La lectura SNMP más reciente de alguna ONU de esta OLT (la de verdad), o el barrido completo si es más nuevo. */
  ultimaLectura = computed<string | null>(() => {
    let m = this.olt()?.lastSnmpAt ? new Date(this.olt()!.lastSnmpAt as any).getTime() : 0;
    for (const o of this.onus()) {
      for (const t of [o.updatedAt, o.rxReadAt]) { const v = t ? new Date(t).getTime() : 0; if (v > m) m = v; }
    }
    return m ? new Date(m).toISOString() : null;
  });
  puertosSnmp = signal<any[]>([]);
  /** Slot elegido en Puertos PON (null = todos). */
  slotFiltro = signal<number | null>(null);

  tarjetasRaw = signal<{ slot: number; tempC: number }[]>([]);
  tarjetasEn = signal<string | null>(null);
  tarjetasMsg = signal<string | null>(null);
  leyendoTarjetas = signal(false);

  botones = signal<any[]>([]);
  logs = signal<any[]>([]);

  /** Nombre que entiende cualquiera para cada script del ERP / legacy (kxt_adm_script) o acción del NOC. */
  private static readonly ACCIONES: Record<string, string> = {
    olt_equipo_nuevo: 'Buscar ONU nueva',
    olt_equipo_nuevo_onu: 'Enganche · registrar ONU',
    olt_equipo_nuevo_set: 'Enganche · configurar servicio',
    olt_equipo_desengarchar: 'Desenganchar ONU',
    olt_equipo_desenganchar: 'Desenganchar ONU',
    estado_cliente_sucursal: 'Ver estado de la ONU',
    potencia_cliente_sucursal: 'Ver potencia de la ONU',
    olt_corte: 'Cortar servicio',
    olt_reconexion: 'Reconectar servicio',
    GUARDADO: 'Guardado programado',
    REAPLICAR: 'Reaplicar cambios sin guardar',
  };

  accionTxt(l: any): string {
    const crudo = String(l?.template_name || l?.template_code || '').trim();
    if (!crudo) return '—';
    const directo = OltConfig.ACCIONES[l?.template_code] && l?.template_code !== 'ERP' && l?.template_code !== 'LEGACY'
      ? OltConfig.ACCIONES[l.template_code] : null;
    if (directo) return directo;
    const limpio = crudo.replace(/^legacy:\s*/i, '').replace(/\s*\(legacy\)\s*$/i, '');
    return limpio.split(/\s*\+\s*/).map((x) => {
      const k = x.trim();
      if (OltConfig.ACCIONES[k]) return OltConfig.ACCIONES[k];
      if (/^[a-z0-9_]+$/.test(k)) { const t = k.replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); }
      return k;
    }).join(' + ');
  }

  origen(l: any): { k: string; t: string } {
    const c = String(l?.template_code || '');
    if (c === 'LEGACY') return { k: 'leg', t: 'Legacy' };
    if (c === 'ERP') return { k: 'app', t: 'App/ERP' };
    if (c === 'GUARDADO' || c === 'REAPLICAR') return { k: 'auto', t: 'NOC' };
    return { k: 'noc', t: 'NOC' };
  }
  logAbierto = signal<any>(null);

  // ---- historial: filtros, agrupar la terminal y ver más ----
  readonly filtrosHist = [
    { id: 'todos', t: 'Todos' }, { id: 'app', t: 'App/ERP' }, { id: 'noc', t: 'NOC' }, { id: 'term', t: 'Terminal' },
  ];
  histFiltro = signal('todos');
  histQ = signal('');
  histLimite = signal(100);
  histCargando = signal(false);
  private esTerminal(l: any) { return String(l?.template_code || '') === 'TERMINAL'; }
  private tipoHist(l: any): string { return this.esTerminal(l) ? 'term' : this.origen(l).k === 'app' ? 'app' : 'noc'; }
  cuentaHist(id: string): number { return id === 'todos' ? this.logs().length : this.logs().filter((l) => this.tipoHist(l) === id).length; }
  /**
   * Filas a mostrar. Lo que una persona teclea en la terminal se guarda línea por línea: seguidas
   * del mismo usuario (sin pausas de más de 15 min) se juntan en UNA fila "Terminal · N comandos".
   */
  logsVista = computed<any[]>(() => {
    const f = this.histFiltro(), q = this.histQ().trim().toLowerCase();
    const lista = this.logs().filter((l) => (f === 'todos' || this.tipoHist(l) === f)
      && (!q || String(l.executed_by || '').toLowerCase().includes(q) || String(l.commands_sent || '').toLowerCase().includes(q)
          || this.accionTxt(l).toLowerCase().includes(q)));
    const out: any[] = [];
    for (const l of lista) {
      const ult = out[out.length - 1];
      const t = new Date(l.created_at).getTime();
      if (this.esTerminal(l) && ult?.cmds && ult.usuario === (l.executed_by || '') && ult.tMin - t < 15 * 60000) {
        ult.cmds.unshift({ t: l.created_at, c: String(l.commands_sent || '').trim() });
        ult.tMin = t; ult.ok = ult.ok && l.status === 'ok';
        ult.titulo = 'Terminal · ' + ult.cmds.length + ' comandos';
        continue;
      }
      if (this.esTerminal(l)) {
        out.push({ id: 't' + l.id, hora: l.created_at, tMin: t, usuario: l.executed_by || '', origen: { k: 'noc', t: 'NOC' },
          titulo: 'Terminal · 1 comando', detalle: String(l.commands_sent || '').trim(), ok: l.status === 'ok',
          cmds: [{ t: l.created_at, c: String(l.commands_sent || '').trim() }] });
      } else {
        out.push({ id: l.id, hora: l.created_at, usuario: l.executed_by || '', origen: this.origen(l), titulo: this.accionTxt(l),
          detalle: '', ok: l.status === 'ok', l });
      }
    }
    // En la fila de la terminal se ve el último comando tecleado.
    for (const g of out) if (g.cmds) g.detalle = g.cmds[g.cmds.length - 1].c;
    return out;
  });
  /** "alexander_cholango (bryan_herrera)" = la persona y, entre paréntesis, la cuenta del sistema que la trajo. */
  persona(u: string): { quien: string; via: string } | null {
    const t = String(u || '').trim();
    if (!t) return null;
    const m = t.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    return m ? { quien: m[1], via: m[2] } : { quien: t, via: '' };
  }
  horaCorta(t: string) { const d = new Date(t); return isNaN(+d) ? '' : d.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
  verMasHist() {
    const id = this.oltId();
    this.histLimite.update((v) => v + 200);
    this.histCargando.set(true);
    this.api.oltcLogs(id || undefined, this.histLimite()).subscribe({
      next: (l) => { this.histCargando.set(false); this.logs.set(l || []); },
      error: () => this.histCargando.set(false),
    });
  }

  // cambios sin guardar (bitácora de la OLT)
  sg = signal<{ ultimoGuardado: string | null; cambios: number; filas: any[] } | null>(null);
  sel = signal<Set<number>>(new Set());
  sgPrevia = signal<string[] | null>(null);
  sgCorriendo = signal(false);
  sgResultado = signal<any>(null);
  hayPerdidos = computed(() => (this.sg()?.filas || []).some((f) => f.perdido));
  todosSel = computed(() => { const n = this.sg()?.filas?.length || 0; return n > 0 && this.sel().size === n; });

  // acción abierta
  boton = signal<any>(null);
  puertoAccion = signal<PuertoFila | null>(null);
  slotFijo = signal<number | null>(null);
  valores: Record<string, any> = {};
  previa = signal<any>(null);
  corriendo = signal(false);
  resultado = signal<any>(null);
  campos = computed(() => {
    const b = this.boton();
    if (!b?.params) return [];
    try { return JSON.parse(b.params); } catch { return []; }
  });

  constructor() {
    this.api.zteOlts().subscribe({ next: (o) => this.olts.set(o || []), error: () => {} });
    this.api.oltcEstado().subscribe({ next: (e) => this.estado.set(e), error: () => {} });
    this.loadWriteEnabled();
  }

  // ---------------- carga ----------------
  elegirOlt(id: number | null) {
    this.oltId.set(id);
    this.onus.set([]); this.puertosSnmp.set([]); this.tarjetasRaw.set([]); this.tarjetasEn.set(null);
    this.tarjetasMsg.set(null); this.botones.set([]); this.logs.set([]); this.familia.set(null);
    this.sg.set(null); this.sel.set(new Set()); this.sgPrevia.set(null); this.sgResultado.set(null);
    this.slotFiltro.set(null);
    // Lo de la OLT anterior no se puede quedar en pantalla (usuarios, sesiones, planes, resultados).
    this.usu.set(null); this.usuRes.set(null); this.usuError.set(''); this.usuConfirmar.set(false); this.usuBorrando.set('');
    this.ses.set(null); this.sesError.set('');
    this.pl.set(null); this.plError.set(''); this.plRes.set(null); this.plForm.set(null); this.plBorrar.set(null);
    this.logAbierto.set(null); this.histLimite.set(100);
    if (!id) return;
    this.recargar(false);
    // La pestaña abierta se vuelve a leer para la OLT nueva.
    const t = this.tab();
    if (t === 'usuarios') this.cargarUsuarios();
    else if (t === 'sesiones') this.cargarSesiones();
    else if (t === 'planes') this.cargarPlanes();
    this.api.oltcBotoneraOlt(id, 'olt').subscribe({
      next: (r) => { this.botones.set(r?.botones || []); this.familia.set(r?.olt?.familia || null); },
      error: () => {},
    });
  }

  /** Relee lo que el NOC tiene de la OLT; con 'vivo' además pide lecturas SNMP nuevas. */
  recargar(vivo: boolean) {
    const id = this.oltId();
    if (!id) return;
    this.cargando.set(true);
    let pend = 2;
    const fin = () => { if (--pend <= 0) this.cargando.set(false); };
    this.api.zteOnusOfOlt(id).subscribe({ next: (o) => { this.onus.set(o || []); fin(); }, error: fin });
    const puertos = () => this.api.zteOltPorts(id).subscribe({ next: (p) => { this.puertosSnmp.set(p || []); fin(); }, error: fin });
    if (vivo) this.api.ztePortsCollect(id).subscribe({ next: puertos, error: puertos });
    else puertos();
    this.leerTarjetas();
    this.loadLogs();
    this.cargarSinGuardar();
    this.api.zteOlts().subscribe({ next: (o) => this.olts.set(o || []), error: () => {} });
  }

  leerTarjetas() {
    const id = this.oltId();
    if (!id) return;
    this.leyendoTarjetas.set(true);
    this.tarjetasMsg.set(null);
    this.api.oltcTarjetas(id).subscribe({
      next: (r) => {
        this.leyendoTarjetas.set(false);
        if (r?.ocupada) { this.tarjetasMsg.set('La OLT está ocupada con otra lectura SNMP. Intenta en unos segundos.'); return; }
        this.tarjetasRaw.set(r?.tarjetas || []);
        this.tarjetasEn.set(r?.leidoEn || null);
        if (!(r?.tarjetas || []).length) this.tarjetasMsg.set('La OLT no respondió la temperatura por SNMP. Se muestran las tarjetas que tienen clientes.');
      },
      error: () => { this.leyendoTarjetas.set(false); this.tarjetasMsg.set('No se pudieron leer las tarjetas.'); },
    });
  }

  cargarSinGuardar() {
    const id = this.oltId();
    if (!id) return;
    this.sgPrevia.set(null);
    this.api.oltcSinGuardar(id).subscribe({
      next: (r) => {
        this.sg.set(r || null);
        this.sel.set(new Set((r?.filas || []).map((f: any) => f.id)));
      },
      error: () => this.sg.set(null),
    });
  }
  toggleSel(id: number) {
    const s = new Set(this.sel());
    s.has(id) ? s.delete(id) : s.add(id);
    this.sel.set(s);
    this.sgPrevia.set(null);
  }
  selTodos(on: boolean) {
    this.sel.set(on ? new Set((this.sg()?.filas || []).map((f) => f.id)) : new Set());
    this.sgPrevia.set(null);
  }
  verPreviaSg() {
    const id = this.oltId();
    if (!id) return;
    this.api.oltcReaplicarPreview(id, [...this.sel()]).subscribe({
      next: (r) => this.sgPrevia.set(r?.commands || []),
      error: () => this.notify.error('No se pudo preparar la vista previa.'),
    });
  }
  reaplicar() {
    const id = this.oltId();
    if (!id || !this.sel().size) return;
    this.sgCorriendo.set(true);
    this.sgResultado.set(null);
    this.api.oltcReaplicar(id, [...this.sel()]).subscribe({
      next: (r) => { this.sgCorriendo.set(false); this.sgResultado.set(r); if (r?.ok) { this.cargarSinGuardar(); this.loadLogs(); } },
      error: (e) => { this.sgCorriendo.set(false); this.sgResultado.set({ ok: false, error: e?.error?.mensaje || e?.message || 'Error' }); },
    });
  }
  descartarSel() {
    const id = this.oltId();
    if (!id || !this.sel().size) return;
    this.api.oltcDescartar(id, [...this.sel()]).subscribe({
      next: () => { this.notify.ok('Marcados como resueltos.'); this.cargarSinGuardar(); },
      error: () => this.notify.error('No se pudo marcar como resuelto.'),
    });
  }

  loadLogs() {
    const id = this.oltId();
    this.api.oltcLogs(id || undefined, this.histLimite()).subscribe({ next: (l) => this.logs.set(l || []), error: () => {} });
  }

  // ---------------- datos derivados ----------------
  private esOn(o: OnuRow) { return (o.phaseState || '').toLowerCase() === 'working'; }
  private esLos(o: OnuRow) { return (o.phaseState || '').toLowerCase().includes('los'); }

  puertos = computed<PuertoFila[]>(() => {
    const m = new Map<string, PuertoFila>();
    const fila = (s: number, sl: number, p: number): PuertoFila => {
      const k = `${s}/${sl}/${p}`;
      let f = m.get(k);
      if (!f) { f = { nombre: k, shelf: s, slot: sl, port: p, total: 0, enLinea: 0, caidas: 0, los: 0, libres: 128, laser: null, bajada: null, subida: null }; m.set(k, f); }
      return f;
    };
    for (const o of this.onus()) {
      const f = fila(o.shelf, o.slot, o.port);
      f.total++; f.libres--;
      if (this.esOn(o)) f.enLinea++; else { f.caidas++; if (this.esLos(o)) f.los++; }
    }
    for (const p of this.puertosSnmp()) {
      if (p.shelf == null || p.slot == null || p.port == null) continue;
      const f = fila(Number(p.shelf), Number(p.slot), Number(p.port));
      f.laser = p.tx_dbm != null ? Number(p.tx_dbm) : null;
      f.bajada = p.tx_bps != null ? Number(p.tx_bps) : null;
      f.subida = p.rx_bps != null ? Number(p.rx_bps) : null;
    }
    return [...m.values()].sort((a, b) => a.shelf - b.shelf || a.slot - b.slot || a.port - b.port);
  });
  slots = computed(() => [...new Set(this.puertos().map((p) => p.slot))].sort((a, b) => a - b));
  /** Puertos agrupados por slot, con sus totales (para la vista por tarjeta). */
  gruposPuertos = computed(() => {
    const m = new Map<number, { slot: number; puertos: PuertoFila[]; total: number; enLinea: number }>();
    for (const p of this.puertosVisibles()) {
      let g = m.get(p.slot);
      if (!g) { g = { slot: p.slot, puertos: [], total: 0, enLinea: 0 }; m.set(p.slot, g); }
      g.puertos.push(p); g.total += p.total; g.enLinea += p.enLinea;
    }
    return [...m.values()].sort((a, b) => a.slot - b.slot);
  });
  puertosVisibles = computed(() => {
    const sl = this.slotFiltro();
    return sl == null ? this.puertos() : this.puertos().filter((p) => p.slot === sl);
  });

  totales = computed(() => {
    let total = 0, enLinea = 0, los = 0;
    for (const o of this.onus()) { total++; if (this.esOn(o)) enLinea++; else if (this.esLos(o)) los++; }
    let bajada = 0, subida = 0;
    for (const p of this.puertosSnmp()) { bajada += Number(p.tx_bps) || 0; subida += Number(p.rx_bps) || 0; }
    return { total, enLinea, caidas: total - enLinea, los, bajada, subida };
  });

  tarjetasLista = computed(() => {
    const m = new Map<number, { slot: number; temp: number | null; pon: number; clientes: number; enLinea: number }>();
    const t = (s: number) => { let x = m.get(s); if (!x) { x = { slot: s, temp: null, pon: 0, clientes: 0, enLinea: 0 }; m.set(s, x); } return x; };
    for (const r of this.tarjetasRaw()) t(r.slot).temp = r.tempC;
    for (const p of this.puertos()) { const x = t(p.slot); x.pon++; x.clientes += p.total; x.enLinea += p.enLinea; }
    return [...m.values()].sort((a, b) => a.slot - b.slot);
  });

  botonesDe(acciones: string[]): any[] {
    return acciones.map((a) => this.botones().find((b) => b.accion === a)).filter((b) => !!b);
  }
  botonesPuerto = computed(() => this.botonesDe(['subir_puerto', 'reset_puerto', 'bajar_puerto']));
  botonTarjeta = computed(() => this.botones().find((b) => b.accion === 'reset_tarjeta') || null);

  // ---------------- acciones ----------------
  abrir(b: any, puerto: PuertoFila | null = null, slot: number | null = null) {
    this.boton.set(b);
    this.puertoAccion.set(puerto);
    this.slotFijo.set(slot);
    this.previa.set(null);
    this.resultado.set(null);
    const v: Record<string, any> = {};
    for (const p of this.campos()) if (p.default != null) v[p.key] = p.default;
    if (slot != null) v['slot'] = slot;
    this.valores = v;
    if (!this.campos().length) this.verPrevia();
  }

  cerrarAccion() { this.boton.set(null); this.puertoAccion.set(null); this.slotFijo.set(null); this.valores = {}; this.previa.set(null); this.resultado.set(null); }

  sujeto(): string {
    const b = this.boton(); const o = this.olt();
    if (!b || !o) return '';
    if (b.scope === 'puerto' && this.puertoAccion()) return 'Puerto ' + this.puertoAccion()!.nombre + ' · ' + o.name;
    if (b.accion === 'reset_tarjeta' && this.valores['slot']) return 'Slot ' + this.valores['slot'] + ' · ' + o.name;
    return o.name;
  }

  /** Cuántos clientes tumba la acción (para avisar antes de confirmar). */
  afectados = computed(() => {
    const b = this.boton();
    if (!b) return null;
    if (['bajar_puerto', 'reset_puerto'].includes(b.accion) && this.puertoAccion()) {
      const p = this.puertoAccion()!; return { total: p.total, enLinea: p.enLinea };
    }
    if (b.accion === 'reset_tarjeta' && this.slotFijo() != null) {
      const t = this.tarjetasLista().find((x) => x.slot === this.slotFijo());
      return t ? { total: t.clientes, enLinea: t.enLinea } : null;
    }
    if (b.accion === 'reboot_olt') return { total: this.totales().total, enLinea: this.totales().enLinea };
    return null;
  });

  esperado(e: string): string {
    if (e === 'puerto') return this.puertoAccion()?.nombre || '';
    if (e === 'slot') return String(this.valores['slot'] ?? '');
    if (e === 'olt') return this.olt()?.name || '';
    return '';
  }

  listoParaEnviar(): boolean {
    return this.campos().every((p: any) => {
      const v = String(this.valores[p.key] ?? '').trim();
      if (p.type === 'confirm') return v !== '' && v === this.esperado(p.expect);
      return !p.required || v !== '';
    });
  }

  private cuerpo(): any { return { ...this.valores, puerto: this.puertoAccion()?.nombre || '' }; }

  private verPrevia(cb?: (pv: any) => void) {
    const b = this.boton(); const id = this.oltId();
    if (!b || !id) return;
    this.api.oltcBotonPreview(b.accion, null, id, this.cuerpo()).subscribe({
      next: (pv) => { this.previa.set(pv); cb?.(pv); },
      error: (e) => this.previa.set({ ok: false, error: e?.message || 'No se pudo armar la vista previa.' }),
    });
  }

  ejecutar() {
    const b = this.boton(); const id = this.oltId();
    if (!b || !id) return;
    this.corriendo.set(true);
    this.verPrevia((pv) => {
      if (pv?.ok === false || pv?.missing?.length) { this.corriendo.set(false); return; }
      this.api.oltcBotonEjecutar(b.accion, null, id, this.cuerpo()).subscribe({
        next: (r) => {
          this.corriendo.set(false);
          this.resultado.set(r);
          this.loadLogs();
          if (r?.status === 'ok') {
            this.notify.ok(`${b.name}: listo.`);
            if (b.scope === 'puerto') setTimeout(() => this.recargar(true), 60000);
          }
        },
        error: (e) => { this.corriendo.set(false); this.resultado.set({ ok: false, error: e?.message || 'No se pudo enviar.' }); },
      });
    });
  }

  puedeEnviar(): boolean {
    const st = this.estado();
    if (st && st.puedeOperar === false) return false;
    if (st && st.cliEnabled === false) return false;
    return this.writeEnabled();
  }

  motivoBloqueo(): string | null {
    const st = this.estado();
    if (st && st.puedeOperar === false) return 'Tu usuario no tiene permiso para operar la OLT.';
    if (st && st.cliEnabled === false) return st.motivo || 'El envío a la OLT está cerrado en el NOC.';
    if (!this.writeEnabled()) return 'Enciende "Envío a la OLT" (arriba a la derecha) para poder confirmar.';
    return null;
  }

  // ---------------- interruptor ----------------
  loadWriteEnabled() {
    const k = (x: any) => x.settingKey ?? x.setting_key ?? x.key;
    const v = (x: any) => x.settingValue ?? x.setting_value ?? x.value;
    this.api.settings().subscribe({
      next: (list: any[]) => {
        const r = (list || []).find((x: any) => k(x) === 'olt_write_enabled');
        const t = String(r != null ? v(r) : '').trim().toLowerCase();
        this.writeEnabled.set(['1', 'true', 'on', 'si', 'sí'].includes(t));
      },
      error: () => {},
    });
  }

  toggleWrite() {
    const on = !this.writeEnabled();
    this.writeEnabled.set(on);
    this.api.updateSetting('olt_write_enabled', on ? '1' : '0').subscribe({
      error: () => { this.writeEnabled.set(!on); this.notify.error('No se pudo cambiar el envío a la OLT.'); },
    });
  }

  // ---------------- formato ----------------
  icono(a: string): string {
    return ({ bajar_puerto: 'pi-arrow-circle-down', subir_puerto: 'pi-arrow-circle-up', reset_puerto: 'pi-replay',
              reset_tarjeta: 'pi-refresh', perfil_subida: 'pi-arrow-up', perfil_bajada: 'pi-arrow-down',
              crear_vlan: 'pi-tag', vlan_uplink: 'pi-link', rogue_detect: 'pi-eye', guardar: 'pi-save',
              reboot_olt: 'pi-power-off' } as any)[a] || 'pi-bolt';
  }
  /** Texto corto del botón en la tarjeta del puerto. */
  corto(a: string): string {
    return ({ subir_puerto: 'Subir', reset_puerto: 'Reiniciar', bajar_puerto: 'Bajar' } as any)[a] || a;
  }
  descripcion(a: string): string {
    return ({ perfil_subida: 'Nuevo perfil tcont para planes', perfil_bajada: 'Nuevo perfil de tráfico (bajada)',
              crear_vlan: 'Crea una VLAN en la OLT', vlan_uplink: 'Deja pasar una VLAN por el uplink',
              rogue_detect: 'La OLT vigila ONU que emiten fuera de turno', guardar: 'Guarda la configuración actual (write)',
              reboot_olt: 'Reinicia la OLT completa' } as any)[a] || '';
  }
  claseTemp(t: number | null | undefined): string {
    if (t == null) return '';
    return t >= 70 ? 'rx-bad' : t >= 55 ? 'rx-warn' : 'rx-ok';
  }
  pct(a: number, b: number): number { return b ? Math.round((a / b) * 100) : 0; }
  bps(v: number | null): string {
    if (v == null) return '—';
    if (v >= 1e9) return (v / 1e9).toFixed(2) + ' Gbps';
    if (v >= 1e6) return (v / 1e6).toFixed(1) + ' Mbps';
    if (v >= 1e3) return (v / 1e3).toFixed(0) + ' kbps';
    return v + ' bps';
  }
  viejo(t: string | null | undefined): boolean {
    if (!t) return true;
    // 30 min mínimo: el NOC turna las OLT y una vuelta normal puede pasar de 15 min sin ser una falla.
    const lim = Math.max(1800, 3 * (Number(this.olt()?.snmpPollSeconds) || 300)) * 1000;
    return Date.now() - new Date(t).getTime() > lim;
  }
  hace(t: string | null | undefined): string {
    if (!t) return 'sin dato';
    const s = Math.round((Date.now() - new Date(t).getTime()) / 1000);
    if (isNaN(s)) return 'sin dato';
    if (s < 60) return 'hace ' + Math.max(s, 0) + ' s';
    if (s < 3600) return 'hace ' + Math.round(s / 60) + ' min';
    if (s < 86400) return 'hace ' + Math.round(s / 3600) + ' h';
    return 'hace ' + Math.round(s / 86400) + ' d';
  }
  fmt(t: string): string {
    const d = new Date(t);
    return isNaN(d.getTime()) ? '' : d.toLocaleString('es-EC', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
}
