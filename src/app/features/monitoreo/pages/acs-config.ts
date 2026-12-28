import { Component, inject, signal, OnInit, OnDestroy, HostListener } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NocApi } from '../services/noc-api';
import { NocNotify } from '../services/noc-notify';

/** ACS (TR-069): pestañas Panel principal / Configuración. Click en un router abre modal con todo + acciones. */
@Component({
  selector: 'app-acs-config',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="acs">
      <div class="hd">
        <div class="ttl"><i class="pi pi-wifi"></i> ACS <span class="tr">TR-069</span></div>
        <div class="sub">Autoconfiguración y gestión remota de routers</div>
      </div>

      <div class="tabs">
        <button class="tab" [class.act]="tab() === 'panel'" (click)="tab.set('panel')">Panel principal</button>
        <button class="tab" [class.act]="tab() === 'config'" (click)="tab.set('config')">Configuración</button>
      </div>

      @if (tab() === 'panel') {
        <div class="kpis">
          <!-- Cada tarjeta filtra la lista; tocar la activa vuelve a "todos". -->
          <button type="button" class="kpi" [class.sel]="filtro() === 'todos'" (click)="filtro.set('todos')" title="Ver todos los routers">
            <div class="kn">{{ devices().length }}</div><div class="kl">Routers</div></button>
          <button type="button" class="kpi ok" [class.sel]="filtro() === 'online'" (click)="setFiltro('online')" title="Ver solo los que están en línea">
            <div class="kn">{{ nOnline() }}</div><div class="kl">En línea @if (nOffline()) { <span class="ksub">· {{ nOffline() }} fuera</span> }</div></button>
          <button type="button" class="kpi warn" [class.sel]="filtro() === 'sin'" (click)="setFiltro('sin')" title="Ver solo los que no están amarrados a un contrato">
            <div class="kn">{{ nSinContrato() }}</div><div class="kl">Sin contrato</div></button>
          <button type="button" class="kpi" [class.sel]="filtro() === 'llamada'" (click)="setFiltro('llamada')" title="Ver solo los que se pueden leer al instante">
            <div class="kn">{{ nConnReq() }}</div><div class="kl">Llamada al instante</div></button>
        </div>

        <div class="card">
          <div class="ch bar">
            <span>Routers registrados <span class="cnt">{{ filtered().length }}</span>
              @if (filtro() !== 'todos') {
                <button type="button" class="fchip" (click)="filtro.set('todos')" title="Quitar filtro">{{ filtroTxt() }} <i class="pi pi-times"></i></button>
              }
            </span>
            <input class="search" [ngModel]="q" (ngModelChange)="q = $event; pagina.set(0)" placeholder="Buscar cliente, centro, contrato, serie, marca, IP, MAC…">
            <span class="live" title="La lista se actualiza sola cada 30 s (con lo que el NOC ya tiene; no consulta a los routers)"><i class="pi pi-circle-fill" style="font-size:7px"></i> En vivo</span>
          </div>

          @if (filtered().length) {
            <div class="tw">
              <table class="rt">
                <thead><tr>
                  <th>Equipo</th><th>Cliente</th><th>Centro</th><th>Red WiFi</th><th>Estado</th><th>Firmware</th><th class="c">Llamada</th><th></th>
                </tr></thead>
                <tbody>
                  @for (d of enPagina(); track d.id) {
                    <tr class="drow click" (click)="openModal(d)">
                      <td>
                        <div class="eq">
                          <span class="eq-ic" [class.on]="dOnline(d)"><i class="pi pi-wifi"></i></span>
                          <span class="eq-n">{{ marca(d.manufacturer) }} <span>{{ d.modelName || d.productClass || '' }}</span></span>
                          <span class="eq-s mono">{{ d.serialNumber || '—' }}</span>
                        </div>
                      </td>
                      <td>
                        @if (d.contrato) {
                          <div class="cl1" [title]="(d.cliente || '') + ' · contrato ' + d.contrato + ((d.ipKlax || d.ipCliente) ? ' · IP ' + (d.ipKlax || d.ipCliente) : '')">
                            @if (d.cliente) { <span class="cl-nm">{{ d.cliente }}</span> }
                            <b class="mono cl-ct">{{ d.contrato }}</b>
                          </div>
                        } @else { <span class="tagw">Sin contrato</span> }
                      </td>
                      <td>@if (d.centro) { <span class="cen" [title]="d.centro">{{ d.centro }}</span> } @else { <span class="mut">—</span> }</td>
                      <td><span class="ssid" [title]="d.ssid || ''">{{ d.ssid || '—' }}</span></td>
                      <td>
                        <span class="es" [class.on]="dOnline(d)" [title]="abs(d.lastInformAt)"><i></i>{{ dOnline(d) ? 'En línea' : 'Sin conexión' }} <span class="es-s">· {{ rel(d.lastInformAt) }}</span></span>
                      </td>
                      <td>
                        <span class="fw1"><span class="fw" [title]="d.softwareVersion || ''">{{ fwCorto(d.softwareVersion) }}</span> <span class="tag">{{ d.dataModel || '—' }}</span></span>
                      </td>
                      <td class="c">
                        @if (d.hasConnReq && !d.cgnat) { <span class="cr ok" title="El NOC puede llamar al router al instante"><i class="pi pi-bolt"></i></span> }
                        @else if (d.hasConnReq) { <span class="cr" title="Detrás de CGNAT: espera el reporte del router"><i class="pi pi-clock"></i></span> }
                        @else { <span class="mut">—</span> }
                      </td>
                      <td class="go"><i class="pi pi-angle-right"></i></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <!-- Paginador: la lista trae TODOS los routers; en pantalla se ven de a N. -->
            <div class="pg">
              <span class="pg-txt">Mostrando <b>{{ desde() + 1 }}–{{ hasta() }}</b> de <b>{{ filtered().length }}</b></span>
              <label class="pg-tam">Por página
                <select [ngModel]="porPagina()" (ngModelChange)="porPagina.set(+$event); pagina.set(0)">
                  <option [ngValue]="25">25</option><option [ngValue]="50">50</option><option [ngValue]="100">100</option><option [ngValue]="200">200</option>
                </select></label>
              <div class="pg-nav">
                <button type="button" (click)="pagina.set(0)" [disabled]="paginaActual() === 0" title="Primera"><i class="pi pi-angle-double-left"></i></button>
                <button type="button" (click)="pagina.set(paginaActual() - 1)" [disabled]="paginaActual() === 0" title="Anterior"><i class="pi pi-angle-left"></i></button>
                @for (n of numerosPagina(); track $index) {
                  @if (n < 0) { <span class="pg-dots">…</span> }
                  @else { <button type="button" class="pg-n" [class.on]="n === paginaActual()" (click)="pagina.set(n)">{{ n + 1 }}</button> }
                }
                <button type="button" (click)="pagina.set(paginaActual() + 1)" [disabled]="paginaActual() >= totalPaginas() - 1" title="Siguiente"><i class="pi pi-angle-right"></i></button>
                <button type="button" (click)="pagina.set(totalPaginas() - 1)" [disabled]="paginaActual() >= totalPaginas() - 1" title="Última"><i class="pi pi-angle-double-right"></i></button>
              </div>
            </div>
          } @else {
            <div class="empty">
              @if (q) { Sin resultados para "{{ q }}". }
              @else if (filtro() !== 'todos') { No hay routers en "{{ filtroTxt() }}". }
              @else { Todavía ningún router hizo Inform. }
            </div>
          }
        </div>
      }

      @if (tab() === 'config') {
        <div class="cf">
          <nav class="cf-nav">
            @for (s of cfgSecciones; track s.id) {
              <button [class.on]="cfgSec() === s.id" (click)="cfgSec.set(s.id)">
                <i class="pi" [class]="'pi ' + s.icon"></i><span>{{ s.txt }}</span>
              </button>
            }
          </nav>

          <div class="cf-main">
            @switch (cfgSec()) {
              @case ('conexion') {
                <section class="cf-card">
                  <header><h3>Conexión</h3></header>
                  <div class="cf-row">
                    <div class="cf-l">URL del ACS <span class="hlp" tabindex="0" data-tip="Dirección por la que los routers llegan al NOC.">?</span></div>
                    <div class="cf-c"><input class="inp" [(ngModel)]="cfg.acs_public_url" placeholder="http://servidor:7547"></div>
                  </div>
                  <div class="cf-row">
                    <div class="cf-l">Para el router <span class="hlp" tabindex="0" data-tip="Copia esta dirección en el campo ACS URL del router.">?</span></div>
                    <div class="cf-c"><div class="cf-copy"><span class="mono">{{ cfg.acs_url || '—' }}</span><button class="btn ghost xs" (click)="copiar(cfg.acs_url)"><i class="pi pi-copy"></i> Copiar</button></div></div>
                  </div>
                  <div class="cf-row">
                    <div class="cf-l">Usuario <span class="hlp" tabindex="0" data-tip="Usuario ACS que va en el router. Los routers que ya reportaban sin clave siguen igual; los nuevos tienen que traerla.">?</span></div>
                    <div class="cf-c"><input class="inp" [(ngModel)]="cfg.auth_username" [placeholder]="'Todavía no hay usuario: los routers entran sin usuario'"></div>
                  </div>
                  <div class="cf-row">
                    <div class="cf-l">Clave <span class="hlp" tabindex="0" data-tip="Clave ACS que va en el router. Escribe una nueva solo si quieres cambiarla.">?</span></div>
                    <div class="cf-c cf-clave">
                      <input class="inp" [type]="verClaveAcs() ? 'text' : 'password'" autocomplete="new-password" [(ngModel)]="cfg.auth_password"
                             [placeholder]="cfg.auth_password_configurada ? '••••••••' : 'Todavía no hay clave: los routers entran sin clave'">
                      <button type="button" class="ojo" (click)="alternarClaveAcs()" [title]="verClaveAcs() ? 'Ocultar la clave' : 'Ver la clave'">
                        <i class="pi" [class.pi-eye]="!verClaveAcs()" [class.pi-eye-slash]="verClaveAcs()" [class.pi-spin]="cargandoClaveAcs()"></i></button>
                    </div>
                  </div>
                </section>
              }
              @case ('routers') {
                <section class="cf-card">
                  <header><h3>Routers</h3></header>
                  <div class="cf-row">
                    <div class="cf-l">Reporte cada <span class="hlp" tabindex="0" data-tip="Cada cuánto el router avisa que está en línea. Las órdenes le llegan en ese momento. 300 = máximo 5 min de espera.">?</span></div>
                    <div class="cf-c"><div class="cf-unit"><input class="inp" type="number" min="60" [(ngModel)]="cfg.inform_interval_seconds"><span>seg</span></div></div>
                  </div>
                  <div class="cf-tg">
                    <div class="cf-l">Ponerlo en cada router <span class="hlp" tabindex="0" data-tip="El NOC configura este tiempo en cada router, una sola vez.">?</span></div>
                    <label class="sw"><input type="checkbox" [(ngModel)]="cfg.inform_empujar"><i></i></label>
                  </div>
                  <div class="cf-tg">
                    <div class="cf-l">Permitir cambios <span class="hlp" tabindex="0" data-tip="Reiniciar y cambiar nombre, clave, canal o potencia WiFi. Apagado = solo lectura.">?</span></div>
                    <label class="sw"><input type="checkbox" [(ngModel)]="cfg.write_enabled"><i></i></label>
                  </div>
                  <div class="cf-tg">
                    <div class="cf-l">Clave de admin en cada router <span class="hlp" tabindex="0" data-tip="El NOC le pone a cada router una clave de administración propia (cifrada, se ve en la ficha) y se la vuelve a poner sola después de cada actualización de firmware.">?</span></div>
                    <label class="sw"><input type="checkbox" [(ngModel)]="cfg.admin_gestionar"><i></i></label>
                  </div>
                  <div class="cf-tg">
                    <div class="cf-l">Optimizar WiFi de noche <span class="hlp" tabindex="0" data-tip="A las 03:15 pone canal automático y potencia máxima.">?</span></div>
                    <label class="sw"><input type="checkbox" [(ngModel)]="cfg.wifi_optimize_enabled"><i></i></label>
                  </div>
                </section>
              }
              @case ('llamada') {
                <section class="cf-card">
                  <header><h3>Llamada al instante</h3></header>
                  <div class="cf-tg">
                    <div class="cf-l">Clave de llamada en cada router <span class="hlp" tabindex="0" data-tip="El NOC pone su propia clave en cada router para poder llamarlo sin esperar.">?</span></div>
                    <label class="sw"><input type="checkbox" [(ngModel)]="cfg.connreq_gestionar"><i></i></label>
                  </div>
                  <div class="cf-row">
                    <div class="cf-l">Redes alcanzables <span class="hlp" tabindex="0" data-tip="Redes de los routers a las que el servidor llega por ruta o VPN. Separadas por coma.">?</span></div>
                    <div class="cf-c"><input class="inp" [(ngModel)]="cfg.connreq_redes_vpn" placeholder="ej. 10.16.0.0/16, 100.64.0.0/10"></div>
                  </div>
                </section>
              }
              @case ('permisos') {
                <section class="cf-card">
                  <header><h3>Permisos</h3></header>
                  <div class="cf-row">
                    <div class="cf-l">Administrar <span class="hlp" tabindex="0" data-tip="Privilegio del ERP para cambiar esta configuración. Vacío = cualquiera.">?</span></div>
                    <div class="cf-c"><input class="inp" [(ngModel)]="cfg.privilegio_admin" placeholder="ej. NOC_ACS_ADMIN"></div>
                  </div>
                  <div class="cf-row">
                    <div class="cf-l">Cambiar routers <span class="hlp" tabindex="0" data-tip="Privilegio del ERP para reiniciar y cambiar el WiFi. Vacío = cualquiera.">?</span></div>
                    <div class="cf-c"><input class="inp" [(ngModel)]="cfg.privilegio_escritura" placeholder="ej. NOC_ACS_ESCRIBIR"></div>
                  </div>
                </section>
              }
              @case ('empujar') {
                <section class="cf-card">
                  <header><h3>Empujar a un router</h3></header>
                  <div class="cf-row">
                    <div class="cf-l">Contrato <span class="hlp" tabindex="0" data-tip="Manda la URL y el usuario del ACS al router de este cliente.">?</span></div>
                    <div class="cf-c">
                      <div class="inline"><input class="inp" [(ngModel)]="contrato" placeholder="Ej. 203619" (keyup.enter)="push()"><button class="btn pri" (click)="push()"><i class="pi pi-send"></i> Empujar</button></div>
                      @if (pushMsg()) { <div class="cf-note">{{ pushMsg() }}</div> }
                    </div>
                  </div>
                </section>
              }
              @case ('depurar') {
                <section class="cf-card">
                  <header><h3>Depuración</h3></header>
                  <div class="cf-row">
                    <div class="cf-l">Depurar router <span class="hlp" tabindex="0" data-tip="IP del router a revisar. Su diálogo completo sale en el log del NOC. Vacíalo al terminar.">?</span></div>
                    <div class="cf-c">
                      <input class="inp" [(ngModel)]="cfg.debug_ip" placeholder="Vacío = apagado">
                      @if (cfg.debug_ip) { <div class="cf-note warn"><i class="pi pi-circle-fill"></i> Activo</div> }
                    </div>
                  </div>
                </section>
              }
            }

            @if (cfgSec() !== 'empujar') {
              <div class="cf-save" [class.dirty]="cfgSucio()">
                <span>@if (cfgSucio()) { <i class="pi pi-circle-fill"></i> Cambios sin guardar } @else { <i class="pi pi-check-circle"></i> Guardado }</span>
                @if (cfgSucio()) { <button class="btn ghost" (click)="load()">Descartar</button> }
                <button class="btn pri" [disabled]="!cfgSucio()" (click)="save()">Guardar</button>
              </div>
            }
          </div>
        </div>
      }
    </div>

    @if (selDevice(); as d) {
      <div class="acsov" (click)="closeModal()">
        <div class="acsmd rx" (click)="$event.stopPropagation(); masOpen.set(false)">
          <header class="rx-hd">
            <div class="rx-ico" [class.on]="dOnline(d)"><i class="pi pi-wifi"></i></div>
            <div class="rx-tt">
              <div class="rx-name">{{ d.manufacturer || 'Router' }} <span>{{ d.modelName || d.productClass || '' }}</span></div>
              <div class="rx-sub">
                <span class="mono">{{ d.serialNumber || '—' }}</span>
                @if (d.cliente) { <span class="dot">·</span> <b>{{ d.cliente }}</b> }
                @if (d.contrato) { <span class="dot">·</span> Contrato <b class="mono">{{ d.contrato }}</b> }
                <span class="dot">·</span> Visto {{ rel(d.lastInformAt) }}
              </div>
                @if (d.contrato && puertos(); as pt) {
                  <div class="rx-ports">
                    @if (pt.wan; as w) {
                      <span class="pt" [class.ok]="w.conectado && (!w.mbps || w.mbps >= 1000)" [class.warn]="w.conectado && w.mbps && w.mbps < 1000" [class.bad]="w.conectado === false"
                            [title]="w.conectado === false ? 'El puerto WAN no tiene cable / enlace con la ONU' : 'Puerto WAN (cable a la ONU)' + (w.duplex ? ' · ' + w.duplex : '')">
                        <i class="pi pi-arrow-right-arrow-left"></i> WAN <b>{{ w.conectado === false ? 'sin enlace' : (velTxt(w.mbps) || 'conectado') }}</b>
                      </span>
                    }
                    @if (pt.internet; as n) {
                      <span class="pt" [class.ok]="n.ok" [class.bad]="n.ok === false" [title]="n.estado ? 'Estado de la conexión: ' + n.estado : 'IP pública/WAN del router'">
                        <i class="pi pi-globe"></i> Internet <b class="mono">{{ n.ok === false ? 'caído' : (n.ip || 'sí') }}</b>
                      </span>
                    }
                    @if (pt.lan?.length) {
                      <span class="pt pt-lan" title="Puertos LAN: en verde los que tienen un equipo conectado por cable">
                        <i class="pi pi-server"></i> LAN
                        @for (l of pt.lan; track l.n) {
                          <em [class.on]="l.conectado" [title]="'LAN ' + l.n + ': ' + (l.conectado ? (velTxt(l.mbps) || 'conectado') : 'sin cable')">{{ l.n }}</em>
                        }
                      </span>
                    }
                  </div>
                }
            </div>
            <span class="rx-st" [class.on]="dOnline(d)"><i></i>{{ dOnline(d) ? 'En línea' : 'Sin conexión' }}</span>
            <button class="x" (click)="closeModal()" title="Cerrar"><i class="pi pi-times"></i></button>
          </header>

          @if (d.contrato) {
            <div class="rx-tools">
              <button class="tb" (click)="refresh(d)" title="Volver a leer todo del router"><i class="pi pi-refresh"></i> Refrescar</button>
              @if (!radioNA(d)) { <button class="tb" (click)="optimizar(d)" title="Canal automático (menos interferencia) + potencia máxima"><i class="pi pi-bolt"></i> Optimizar WiFi</button> }
              <button class="tb warn" (click)="wifiEdit.set('reiniciar')"><i class="pi pi-power-off"></i> Reiniciar</button>
              <span class="sp"></span>
              <div class="more">
                <button class="tb" (click)="$event.stopPropagation(); masOpen.set(!masOpen())"><i class="pi pi-ellipsis-h"></i> Más</button>
                @if (masOpen()) {
                  <div class="menu" (click)="$event.stopPropagation()">
                    <button (click)="masOpen.set(false); connreq(d)"><i class="pi pi-send"></i> Llamar al router ahora</button>
                    <button (click)="masOpen.set(false); webPuerto = 80; webRes.set(null); wifiEdit.set('web')"><i class="pi pi-external-link"></i> Abrir web del router</button>
                    <button (click)="masOpen.set(false); abrirArbol(d)"><i class="pi pi-sitemap"></i> Explorar parámetros</button>
                    <button (click)="masOpen.set(false); abrirContrato(d)"><i class="pi pi-id-card"></i> Cambiar contrato</button>
                    <hr>
                    <button class="dz" (click)="masOpen.set(false); pedirEliminar(d)"><i class="pi pi-trash"></i> Eliminar del ACS</button>
                  </div>
                }
              </div>
            </div>
          }

          @if (d.contrato) {
            <nav class="rx-tabs">
              <button class="rx-tab" [class.on]="rxTab() === 'wifi'" (click)="rxTab.set('wifi')"><i class="pi pi-wifi"></i> WiFi</button>
              <button class="rx-tab" [class.on]="rxTab() === 'equipos'" (click)="rxTab.set('equipos')"><i class="pi pi-desktop"></i> Equipos <span class="n">{{ hosts().length || (d.connectedHosts ?? 0) }}</span></button>
              <button class="rx-tab" [class.on]="rxTab() === 'diag'" (click)="rxTab.set('diag')"><i class="pi pi-gauge"></i> Diagnóstico @if (diagCorriendo()) { <span class="dotp" title="Hay una prueba corriendo"></span> }</button>
              <button class="rx-tab" [class.on]="rxTab() === 'seguridad'" (click)="rxTab.set('seguridad')"><i class="pi pi-shield"></i> Seguridad</button>
              <button class="rx-tab" [class.on]="rxTab() === 'actividad'" (click)="rxTab.set('actividad')"><i class="pi pi-history"></i> Actividad @if (pendientes() > 0) { <span class="n">{{ pendientes() }}</span> }</button>
              <button class="rx-tab" [class.on]="rxTab() === 'datos'" (click)="rxTab.set('datos')"><i class="pi pi-info-circle"></i> Datos</button>
            </nav>
          }
          <div class="mb rx-mb">
            @if (d.contrato) {
              @if (reinicio(d); as r) {
                <div class="rbx" [class]="'rbx ' + r.cls">
                  <div class="rbt"><i class="pi" [class]="'pi ' + r.icon"></i> <b>{{ r.titulo }}</b> <span class="rbs">{{ r.txt }}</span></div>
                  @if (r.cls === 'run' || r.cls === 'wait') { <div class="rbar"><span></span></div> }
                </div>
              }
              @if (leyendo()) {
                @if (vivoAviso(); as av) {
                  <div class="espera"><i class="pi pi-clock"></i><div><b>Esperando al router</b><span>{{ av }}</span></div></div>
                } @else {
                  <div class="vivo"><i class="pi pi-spin pi-spinner"></i> Leyendo del router en vivo…</div>
                }
              }

              @if (rxTab() === 'wifi') {
              <section class="rx-sec">
                <div class="rx-sh"><h4>Redes WiFi</h4>
                  @if (unif()?.soportado) {
                    <label class="unif" [title]="'Una sola red para 2,4 y 5 GHz: el router elige la banda para cada equipo'">
                      <input type="checkbox" [checked]="!!unif()?.activo" [disabled]="unifEnviando()" (change)="cambiarUnificar(d, $any($event.target).checked)">
                      <i></i> Una sola red{{ unif()?.activo === null ? ' (sin leer)' : '' }}
                    </label>
                  }
                  @if (redes(d).length > 1) {
                    <span class="rx-lk">
                      <a (click)="abrirNombre(null)">Nombre en ambas</a> ·
                      <a (click)="abrirClave(null)">Clave en ambas</a>
                    </span>
                  }
                </div>
                <div class="nets">
                  @for (b of redes(d); track $index) {
                    <div class="net">
                      <div class="net-top">
                        <span class="btag" [class.b5]="b.banda === '5GHz'">{{ bandaTxt(b.banda) }}</span>
                        @if (b.radioNoAplica) {
                          <span class="net-ch net-na" title="Este modelo acepta canal, ancho y potencia por TR-069 pero no los aplica. Lo que reporta no es lo real: se cambian desde la web del router.">Canal y ancho: desde la web</span>
                        } @else {
                          <span class="net-ch">Canal <b>{{ b.canal || '—' }}</b>@if (b.autoCanal) { <em>auto</em> }</span>
                        }
                      </div>
                      <div class="net-ssid" [title]="b.ssid || ''">{{ b.ssid || '—' }}</div>
                      @if (b.ancho || b.potencia) {
                        <div class="net-meta">
                          @if (b.ancho) { <span>Ancho <b>{{ anchoTxt(b.ancho) }}</b>@if (b.anchoActual && b.anchoActual !== b.ancho) { <em>usa {{ anchoTxt(b.anchoActual) }}</em> }</span> }
                          @if (b.potencia) { <span>Potencia <b>{{ potTxt(b.potencia, b.potenciaOpciones) }}</b></span> }
                        </div>
                      }
                      <div class="net-key">
                        <span>Clave</span>
                        @if (claveVis()[b.banda]; as c) {
                          <b class="mono">{{ c }}</b>
                          <button class="kb" (click)="ocultarClave(b.banda)" title="Ocultar"><i class="pi pi-eye-slash"></i></button>
                          <button class="kb" (click)="copiar(c)" title="Copiar"><i class="pi pi-copy"></i></button>
                        } @else {
                          <b>••••••••</b>
                          <button class="kb" (click)="verClave(d, b.banda)" title="Ver clave"><i class="pi" [class.pi-eye]="!claveCargando()" [class.pi-spinner]="claveCargando()" [class.pi-spin]="claveCargando()"></i></button>
                        }
                      </div>
                      <div class="net-acts">
                        <button (click)="abrirNombre(b.banda)"><i class="pi pi-pencil"></i> Nombre</button>
                        <button (click)="abrirClave(b.banda)"><i class="pi pi-key"></i> Clave</button>
                        @if (!b.radioNoAplica) { <button (click)="abrirCanal(b.banda)"><i class="pi pi-sliders-h"></i> Canal</button> }
                        @if ((b.anchoOpciones?.length || 0) > 0 || (b.potenciaOpciones?.length || 0) > 0) {
                          <button (click)="abrirRadio(b)" title="Ancho de canal y potencia de transmisión"><i class="pi pi-chart-bar"></i> Potencia</button>
                        }
                      </div>
                    </div>
                  }
                </div>
              </section>
              }

              @if (rxTab() === 'equipos') {
              <section class="rx-sec">
                <div class="rx-sh">
                  <h4>Equipos conectados <span class="cnt">{{ hosts().length || (d.connectedHosts ?? 0) }}</span></h4>
                  <span class="live"><i></i> En vivo</span>
                  <button class="ib" (click)="leerHosts(d)" title="Leer de nuevo"><i class="pi pi-refresh"></i></button>
                </div>
                @if (hosts().length) {
                  <div class="htw"><table class="htab">
                    <thead><tr><th>Equipo</th><th>IP</th><th>Conexión</th><th>Señal</th></tr></thead>
                    <tbody>
                      @for (h of hosts(); track h.mac) {
                        <tr [class.off]="h.active === 'false' || h.active === '0'">
                          <td><div class="hn">{{ h.name || 'Sin nombre' }}</div><div class="hm mono">{{ h.mac || '—' }}</div></td>
                          <td class="mono">{{ h.ip || '—' }}</td>
                          <td>@if (h.iface) { <span class="ifc" [class.cab]="h.iface === 'Cable'"><i class="pi" [class.pi-wifi]="h.iface !== 'Cable'" [class.pi-server]="h.iface === 'Cable'"></i> {{ ifaceTxt(h.iface) }}</span> } @else { <span class="mut">—</span> }</td>
                          <td>
                            @if (senalNivel(h.iface === 'Cable' ? null : h.signal); as nv) {
                              <span class="sig" [class]="'sig n' + nv" [title]="senalTxt(h.signal)">
                                <span class="bars"><i></i><i></i><i></i><i></i></span> {{ senalTxt(h.signal) }}
                              </span>
                            } @else { <span class="mut" [title]="h.iface === 'Cable' ? 'Conectado por cable' : 'Este router no informa la señal de sus clientes'">—</span> }
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table></div>
                } @else {
                  <div class="tkempty">{{ hostsVacioTxt(d) }}</div>
                }
              </section>
              }

              @if (rxTab() === 'seguridad') {
              <p class="rx-help">La clave para entrar a la página del router. El NOC pone una distinta en cada router y la vuelve a poner si una actualización la borra.</p>
              <div class="adm">
                <span class="adm-l"><i class="pi pi-shield"></i> Clave de administración del router</span>
                @if (claveVis()['ADMIN']; as c) {
                  <b class="mono">{{ c }}</b>
                  <button class="kb" (click)="ocultarClave('ADMIN')" title="Ocultar"><i class="pi pi-eye-slash"></i></button>
                  <button class="kb" (click)="copiar(c)" title="Copiar"><i class="pi pi-copy"></i></button>
                } @else {
                  <b>••••••••</b>
                  <button class="kb" (click)="verClave(d, 'ADMIN')" title="Ver clave"><i class="pi pi-eye"></i></button>
                }
                <button class="tb sm" (click)="ponerClaveAdmin(d)" title="El NOC genera una clave distinta para este router y se la pone"><i class="pi pi-key"></i> Poner nueva</button>
              </div>
              }

              @if (rxTab() === 'diag') {
              <section class="rx-sec">
                <div class="rx-sh"><h4>Diagnóstico desde el router</h4>
                  <span class="dx-hint" title="Las pruebas las corre el propio router. Sirven para saber si el problema es del servicio o del WiFi de la casa.">
                    <i class="pi pi-question-circle"></i></span>
                  <span class="dx-dest" title="A dónde hacen ping y la ruta">Destino
                    <input class="dg-host" [(ngModel)]="diagHost" placeholder="8.8.8.8"></span>
                </div>
                @let dm = diagMap();
                <div class="dx-grid">

                  <!-- Velocidad: bajada y subida juntas -->
                  <div class="dx-card dx-wide">
                    <div class="dx-top">
                      <span class="dx-ic"><i class="pi pi-gauge"></i></span>
                      <div class="dx-tt"><b>Velocidad</b><span>Mide contra el servidor del NOC</span></div>
                    </div>
                    <div class="dx-speed">
                      @for (k of ['bajada', 'subida']; track k) {
                        @let r = dm[k];
                        <div class="dx-sp">
                          <div class="dx-sp-h">
                            <span><i class="pi" [class.pi-arrow-down]="k === 'bajada'" [class.pi-arrow-up]="k === 'subida'"></i> {{ k === 'bajada' ? 'Bajada' : 'Subida' }}</span>
                            <button class="dx-go" [disabled]="diagCorriendo()" (click)="lanzarDiag(d, k)">{{ r?.estado === 'listo' ? 'Repetir' : 'Medir' }}</button>
                          </div>
                          @if (r?.estado === 'corriendo') {
                            <div class="dx-run"><i class="pi pi-spin pi-spinner"></i> Midiendo…</div>
                          } @else if (r?.estado === 'error') {
                            <div class="dx-err" [title]="r.error || ''"><i class="pi pi-exclamation-circle"></i> {{ diagErrorTxt(r.error) }}</div>
                          } @else if (r?.estado === 'listo' && r.res) {
                            <div class="dx-num">{{ r.res.mbps ?? '—' }}<small>Mbps</small></div>
                            <div class="dx-meta">{{ r.res.mbytes }} MB en {{ r.res.segundos }} s · {{ rel(r.fecha) }}</div>
                          } @else {
                            <div class="dx-empty">Sin medir</div>
                          }
                        </div>
                      }
                    </div>
                  </div>

                  <!-- Ping -->
                  @let rp = dm['ping'];
                  <div class="dx-card">
                    <div class="dx-top">
                      <span class="dx-ic"><i class="pi pi-wave-pulse"></i></span>
                      <div class="dx-tt"><b>Latencia</b><span>10 pings a {{ diagHost || '8.8.8.8' }}</span></div>
                      <button class="dx-go" [disabled]="diagCorriendo()" (click)="lanzarDiag(d, 'ping')">{{ rp?.estado === 'listo' ? 'Repetir' : 'Probar' }}</button>
                    </div>
                    @if (rp?.estado === 'corriendo') {
                      <div class="dx-run"><i class="pi pi-spin pi-spinner"></i> Haciendo ping…</div>
                    } @else if (rp?.estado === 'error') {
                      <div class="dx-err" [title]="rp.error || ''"><i class="pi pi-exclamation-circle"></i> {{ diagErrorTxt(rp.error) }}</div>
                    } @else if (rp?.estado === 'listo' && rp.res; as x) {
                      <div class="dx-row">
                        <div class="dx-num">{{ x.promedioMs ?? '—' }}<small>ms</small></div>
                        <span class="dx-pill" [class]="'dx-pill ' + calidadPing(x.promedioMs).c">{{ calidadPing(x.promedioMs).t }}</span>
                      </div>
                      <div class="dx-kv">
                        <span>Pérdida <b [class.dx-bad]="perdida(x) > 0">{{ perdida(x) }}%</b></span>
                        <span>Mín <b>{{ x.minMs ?? '—' }} ms</b></span>
                        <span>Máx <b>{{ x.maxMs ?? '—' }} ms</b></span>
                      </div>
                      <div class="dx-meta">{{ rel(rp.fecha) }}</div>
                    } @else {
                      <div class="dx-empty">Sin probar</div>
                    }
                  </div>

                  <!-- Traceroute -->
                  @let rt = dm['traza'];
                  <div class="dx-card">
                    <div class="dx-top">
                      <span class="dx-ic"><i class="pi pi-sitemap"></i></span>
                      <div class="dx-tt"><b>Ruta</b><span>Por dónde sale hasta {{ diagHost || '8.8.8.8' }}</span></div>
                      <button class="dx-go" [disabled]="diagCorriendo()" (click)="lanzarDiag(d, 'traza')">{{ rt?.estado === 'listo' ? 'Repetir' : 'Probar' }}</button>
                    </div>
                    @if (rt?.estado === 'corriendo') {
                      <div class="dx-run"><i class="pi pi-spin pi-spinner"></i> Trazando la ruta…</div>
                    } @else if (rt?.estado === 'error') {
                      <div class="dx-err" [title]="rt.error || ''"><i class="pi pi-exclamation-circle"></i> {{ diagErrorTxt(rt.error) }}</div>
                    } @else if (rt?.estado === 'listo' && rt.res; as x) {
                      <ol class="dx-hops">
                        @for (h of (x.saltos || []); track $index) {
                          <li><span class="dx-hn">{{ $index + 1 }}</span><span class="mono">{{ h.ip || h.host || '* * *' }}</span><em>{{ h.ms ? h.ms + ' ms' : '' }}</em></li>
                        }
                      </ol>
                      <div class="dx-meta">{{ (x.saltos || []).length }} saltos · {{ rel(rt.fecha) }}</div>
                    } @else {
                      <div class="dx-empty">Sin probar</div>
                    }
                  </div>

                  <!-- Redes vecinas -->
                  @let rv = dm['vecinos'];
                  <div class="dx-card dx-wide">
                    <div class="dx-top">
                      <span class="dx-ic"><i class="pi pi-wifi"></i></span>
                      <div class="dx-tt"><b>Redes vecinas</b><span>Las WiFi que el router ve alrededor</span></div>
                      <button class="dx-go" [disabled]="diagCorriendo()" (click)="lanzarDiag(d, 'vecinos')">{{ rv?.estado === 'listo' ? 'Repetir' : 'Escanear' }}</button>
                    </div>
                    @if (rv?.estado === 'corriendo') {
                      <div class="dx-run"><i class="pi pi-spin pi-spinner"></i> Escaneando…</div>
                    } @else if (rv?.estado === 'error') {
                      <div class="dx-err" [title]="rv.error || ''"><i class="pi pi-exclamation-circle"></i> {{ diagErrorTxt(rv.error) }}</div>
                    } @else if (rv?.estado === 'listo' && rv.res; as x) {
                      <div class="dx-kv">
                        <span><b>{{ (x.redes || []).length }}</b> redes</span>
                        @for (c of canalesTop(x.redes); track c.canal) {
                          <span>Canal <b>{{ c.canal }}</b> · {{ c.n }} redes</span>
                        }
                        <span class="dx-meta">{{ rel(rv.fecha) }}</span>
                      </div>
                      <div class="dx-tbl">
                        <div class="dx-th"><span>Red</span><span>Canal</span><span>Señal</span></div>
                        @for (n of redesOrden(x.redes); track $index) {
                          <div class="dx-tr">
                            <span class="dx-ssid" [title]="n.ssid || ''">{{ n.ssid || '(oculta)' }}</span>
                            <span class="mono">{{ n.canal || '—' }}</span>
                            <span class="dx-sig"><i [style.width.%]="senalPct(n.senal)" [class]="senalCls(n.senal)"></i><em>{{ n.senal ? n.senal + ' dBm' : '—' }}</em></span>
                          </div>
                        }
                      </div>
                    } @else {
                      <div class="dx-empty">Sin escanear</div>
                    }
                  </div>
                </div>
              </section>
              }

              @if (rxTab() === 'actividad') {
              <section class="rx-sec">
                <div class="rx-sh"><h4>Actividad</h4></div>
                @if (tareas().length) {
                  <ul class="act">
                    @for (t of (verTodo() ? tareas() : tareas().slice(0, 6)); track t.id) {
                      <li [class]="'a-' + taskCls(t.status).replace('tst ', '')">
                        <span class="ad"></span>
                        <div class="ab">
                          <div class="at"><b>{{ taskName(t) }}</b> <span class="as">{{ taskLabel(t.status) }}</span></div>
                          <div class="am">{{ t.createdBy || 'sistema' }} · {{ rel(t.createdAt) }}</div>
                          @if (t.errorMessage) { <div class="ae"><i class="pi pi-exclamation-triangle"></i> {{ t.errorMessage }}</div> }
                          @if (t.taskType === 'SET_WIFI_PASSWORD' && (t.errorMessage || '').includes('9007')) {
                            <div class="ah">El router no aceptó esa clave. Usa 8 a 63 caracteres: letras sin tilde, números y símbolos comunes; sin ñ ni espacios.{{ esHuawei(d) ? ' En Huawei además: MAYÚSCULA, minúscula, número y símbolo.' : '' }}</div>
                          }
                        </div>
                      </li>
                    }
                  </ul>
                  @if (tareas().length > 6) { <a class="rx-more" (click)="verTodo.set(!verTodo())">{{ verTodo() ? 'Ver menos' : 'Ver toda la actividad (' + tareas().length + ')' }}</a> }
                } @else {
                  <div class="tkempty">Sin actividad todavía.</div>
                }
              </section>
              }
            } @else {
              <section class="rx-sec">
                <div class="rx-sh"><h4>Asignar contrato</h4></div>
                <p class="mut" style="font-size:12.5px;margin:0 0 8px">Este router no está asociado a ningún cliente. Asígnale su contrato para poder gestionarlo.</p>
                <div class="inline">
                  <input class="inp" [(ngModel)]="asignar[d.id]" placeholder="Contrato del cliente">
                  <button class="btn pri" (click)="asignarContrato(d)">Asignar</button>
                </div>
              </section>
            }

            @if (!d.contrato || rxTab() === 'datos') {
            <div class="rx-datos">
              @if (!d.contrato) { <div class="rx-sh"><h4>Datos técnicos</h4></div> }
              <div class="dgrid">
                <div><span>IP cliente</span><b class="mono">{{ d.ipCliente || '—' }}</b></div>
                <div><span>IP KLAX</span><b class="mono">{{ d.ipKlax || '—' }}</b></div>
                <div><span>IP WAN (router)</span><b class="mono">{{ d.wanIp || '—' }}</b></div>
                <div><span>IP origen</span><b class="mono">{{ d.ipOrigen || '—' }}</b></div>
                <div><span>MAC</span><b class="mono">{{ d.macAddress || '—' }}</b></div>
                <div><span>Firmware</span><b>{{ d.softwareVersion || '—' }}</b></div>
                <div><span>Hardware</span><b>{{ d.hardwareVersion || '—' }}</b></div>
                <div><span>Modelo de datos</span><b>{{ d.dataModel || '—' }}</b></div>
                <div><span>OUI · Clase</span><b class="mono">{{ d.oui || '—' }} · {{ d.productClass || '—' }}</b></div>
                <div><span>OLT</span><b>{{ d.oltName || '—' }}</b></div>
                <div><span>PON · ONU</span><b>{{ (d.pon || '—') }} · {{ (d.onuId || '—') }}</b></div>
                <div><span>Último reporte</span><b>{{ abs(d.lastInformAt) }}</b></div>
                <div><span>Último arranque</span><b>{{ abs(d.lastBootAt) }}</b></div>
                <div><span>Último evento</span><b>{{ d.lastEventCode || '—' }}</b></div>
                <div><span>Registrado</span><b>{{ abs(d.createdAt) }}</b></div>
                <div><span>Llamada directa</span><b>{{ d.hasConnReq ? (d.cgnat ? 'No (CGNAT)' : 'Disponible') : '—' }}</b></div>
              </div>
            </div>
            }
          </div>
        </div>
      </div>
        @if (arbolOpen()) {
          <div class="acsov2" (click)="arbolOpen.set(false)">
            <div class="acsmd" (click)="$event.stopPropagation()" style="max-width:760px">
              <div class="mh">
                <div class="mhx"><div class="mt"><i class="pi pi-search"></i> Explorador de parámetros</div><div class="ms">{{ arbolModeloTxt() }}</div></div>
                <button class="x" (click)="arbolOpen.set(false)" title="Cerrar"><i class="pi pi-times"></i></button>
              </div>
              <div class="mb">
                <div class="dacts" style="margin-bottom:10px">
                  <button class="btn pri" (click)="explorarActual()"><i class="pi pi-search"></i> Explorar ahora</button>
                  <button class="btn" (click)="recargarArbol()">↻ Recargar</button>
                  <input class="search" style="width:auto;flex:1;min-width:160px" [(ngModel)]="arbolQ" placeholder="Filtrar ruta…">
                </div>
                @if (arbolMapaTxt()) {
                  <div class="msec">Mapeo detectado (alias → ruta real)</div>
                  <pre class="cfgtxt2">{{ arbolMapaTxt() }}</pre>
                }
                <div class="msec">Rutas del router ({{ arbolFiltradas().length }})</div>
                @if (arbolFiltradas().length) {
                  <div class="htw" style="max-height:340px">
                    <table class="htab"><tbody>
                      @for (n of arbolFiltradas(); track n) { <tr><td class="mono">{{ n }}</td></tr> }
                    </tbody></table>
                  </div>
                } @else {
                  <div class="tkempty">Sin parámetros aún. Tocá “Explorar ahora”, esperá unos segundos y luego “Recargar”.</div>
                }
              </div>
            </div>
          </div>
        }

        @if (borrarDev()) {
          <div class="acsov2" (click)="borrarDev.set(null)">
            <div class="acsmd2" (click)="$event.stopPropagation()">
              <div class="mh">
                <div class="mhx"><div class="mt">Eliminar router del ACS</div></div>
                <button class="x" (click)="borrarDev.set(null)" title="Cerrar"><i class="pi pi-times"></i></button>
              </div>
              <div class="mb">
                <p style="font-size:13px;margin:0 0 6px">Se quitará del ACS el router <b>{{ borrarDev().manufacturer }} {{ borrarDev().modelName || '' }}</b> (serie <span class="mono">{{ borrarDev().serialNumber || '—' }}</span>@if (borrarDev().contrato) {<span>, contrato <span class="mono">{{ borrarDev().contrato }}</span></span>}).</p>
                <p style="font-size:12px;color:var(--mut);margin:0 0 12px">Se borran sus tareas y parámetros. Si el router vuelve a informar, se registra de nuevo. Usalo para limpiar equipos viejos tras un cambio de router.</p>
                <div class="mbtns" style="display:flex;gap:8px">
                  <button class="btn danger" (click)="confirmarEliminar()"><i class="pi pi-trash"></i> Eliminar</button>
                  <button class="btn" (click)="borrarDev.set(null)">Cancelar</button>
                </div>
              </div>
            </div>
          </div>
        }

      @if (wifiEdit()) {
        <div class="acsov2" (click)="wifiEdit.set(null)">
          <div class="acsmd2" (click)="$event.stopPropagation()">
            <div class="mh">
              <div class="mhx"><div class="mt">{{ wifiEdit() === 'nombre' ? 'Cambiar nombre WiFi' : (wifiEdit() === 'canal' ? 'Cambiar canal WiFi' : (wifiEdit() === 'contrato' ? 'Cambiar contrato' : (wifiEdit() === 'reiniciar' ? 'Reiniciar router' : (wifiEdit() === 'radio' ? 'Ancho de canal y potencia · ' + bandaTxt(radioB?.banda) : (wifiEdit() === 'web' ? 'Abrir web del router' : 'Cambiar clave WiFi'))))) }}</div></div>
              <button class="x" (click)="wifiEdit.set(null)" title="Cerrar"><i class="pi pi-times"></i></button>
            </div>
            <div class="mb">
              @if (wifiEdit() === 'nombre') {
                @if (redes(d).length > 1) {
                  <div class="bsel">
                    <button [class.on]="editBanda === null" (click)="editBanda = null">Ambas redes</button>
                    @for (b of redes(d); track $index) { <button [class.on]="editBanda === b.banda" (click)="editBanda = b.banda">{{ bandaTxt(b.banda) }}</button> }
                  </div>
                }
                <label class="lbl">Nuevo nombre (SSID){{ editBanda ? ' · ' + bandaTxt(editBanda) : '' }}</label>
                <input class="inp full" [(ngModel)]="wifiNombre" maxlength="32" placeholder="Ej. Bryan 007">
                <div class="mbtns"><button class="btn pri" (click)="wifiNom(d)">Guardar</button></div>
              } @else if (wifiEdit() === 'canal') {
                <label class="lbl">Banda</label>
                <select class="inp full" [(ngModel)]="wifiBanda" (ngModelChange)="wifiCanal = $event === '5GHz' ? 36 : 1">
                  @for (b of bandasDisponibles(); track b) { <option [ngValue]="b">{{ bandaTxt(b) }}</option> }
                </select>
                <label class="lbl" style="margin-top:8px">Canal</label>
                <select class="inp full" [(ngModel)]="wifiCanal" title="2.4 GHz: 1, 6 y 11 son los que no se pisan entre si. 5 GHz: mas limpio pero menos alcance.">
                  @for (c of (wifiBanda === '5GHz' ? canales5 : canales24); track c) { <option [ngValue]="c">{{ c }}</option> }
                </select>
                <div class="mbtns"><button class="btn pri" (click)="wifiCanalGuardar(d)">Guardar</button></div>
              } @else if (wifiEdit() === 'radio') {
                @if (radioB?.anchoOpciones?.length) {
                  <label class="lbl">Ancho de canal</label>
                  <div class="bsel">
                    @for (o of radioB.anchoOpciones; track o) { <button [class.on]="radioAncho === o" (click)="radioAncho = o">{{ anchoTxt(o) }}</button> }
                  </div>
                  <p class="mut" style="font-size:11.5px;margin:-4px 0 10px">Más ancho = más velocidad, pero más interferencia. En 2,4 GHz lo normal es 20 MHz.</p>
                }
                @if (radioB?.potenciaOpciones?.length) {
                  <label class="lbl">Potencia de transmisión</label>
                  <div class="bsel">
                    @for (o of radioB.potenciaOpciones; track o) { <button [class.on]="radioPot === o" (click)="radioPot = o">{{ potTxt(o, radioB.potenciaOpciones) }}</button> }
                  </div>
                }
                <div class="mbtns"><button class="btn pri" (click)="guardarRadio(d)">Guardar</button></div>
              } @else if (wifiEdit() === 'reiniciar') {
                <p style="font-size:13px;margin:0 0 8px">El router <b>{{ d.manufacturer }} {{ d.modelName || '' }}</b> se va a reiniciar.</p>
                <p class="mut" style="font-size:12.5px;margin:0">El cliente se queda <b>sin internet ni WiFi de 1 a 2 minutos</b>. Avísale antes de confirmar.</p>
                <div class="mbtns">
                  <button class="btn" (click)="wifiEdit.set(null)">Cancelar</button>
                  <button class="btn danger" (click)="reboot(d)"><i class="pi pi-replay"></i> Sí, reiniciar</button>
                </div>
              } @else if (wifiEdit() === 'web') {
                @if (webRes(); as w) {
                  <div class="webok">
                    <i class="pi pi-check-circle"></i>
                    <div>
                      <b>Abierta por {{ w.minutos }} min</b>
                      <span>{{ w.soloIp ? 'Solo desde tu IP (' + w.soloIp + ').' : 'Desde cualquier IP mientras esté abierta.' }} Router: {{ w.destino }}</span>
                      <a [href]="w.url" target="_blank" rel="noopener">{{ w.url }}</a>
                    </div>
                  </div>
                  <div class="mbtns"><a class="btn pri" [href]="w.url" target="_blank" rel="noopener"><i class="pi pi-external-link"></i> Abrir de nuevo</a></div>
                } @else {
                  <p class="mut" style="font-size:12.5px;margin:0 0 10px">Abre la página de administración del router en una pestaña nueva, por unos minutos. El router tiene que tener la administración remota prendida y el NOC tiene que llegar a su IP WAN ({{ d.wanIp || 'sin IP' }}).</p>
                  <label class="lbl">Puerto de la web del router</label>
                  <select class="inp full" [(ngModel)]="webPuerto">
                    <option [ngValue]="80">80 (http)</option>
                    <option [ngValue]="8080">8080 (http)</option>
                    <option [ngValue]="443">443 (https)</option>
                  </select>
                  <div class="mbtns"><button class="btn pri" [disabled]="webAbriendo()" (click)="abrirWeb(d)"><i class="pi" [class.pi-external-link]="!webAbriendo()" [class.pi-spinner]="webAbriendo()" [class.pi-spin]="webAbriendo()"></i> {{ webAbriendo() ? 'Abriendo…' : 'Abrir' }}</button></div>
                }
              } @else if (wifiEdit() === 'contrato') {
                <label class="lbl">Contrato del cliente</label>
                <input class="inp full" [(ngModel)]="nuevoContrato" placeholder="Ej. 203619">
                <p class="mut" style="font-size:12px;margin:6px 0 0">Si otro router tenía este contrato, queda sin contrato (un contrato, un router).</p>
                <div class="mbtns">
                  <button class="btn danger" (click)="guardarContrato(d, true)">Quitar contrato</button>
                  <button class="btn pri" (click)="guardarContrato(d, false)">Guardar</button>
                </div>
              } @else {
                @if (redes(d).length > 1) {
                  <div class="bsel">
                    <button [class.on]="editBanda === null" (click)="editBanda = null">Ambas redes</button>
                    @for (b of redes(d); track $index) { <button [class.on]="editBanda === b.banda" (click)="editBanda = b.banda">{{ bandaTxt(b.banda) }}</button> }
                  </div>
                }
                <label class="lbl">Nueva clave{{ editBanda ? ' · ' + bandaTxt(editBanda) : '' }}</label>
                <input class="inp full" [(ngModel)]="wifiClave" placeholder="Nueva clave WiFi">
                @if (esHuawei(d)) {
                  <div class="reglas">
                    <span [class.ok]="wifiClave.length >= 8"><i class="pi" [class.pi-check]="wifiClave.length >= 8" [class.pi-circle]="wifiClave.length < 8"></i> 8 o más</span>
                    <span [class.ok]="tiene(wifiClave, 'may')"><i class="pi" [class.pi-check]="tiene(wifiClave, 'may')" [class.pi-circle]="!tiene(wifiClave, 'may')"></i> MAYÚSCULA</span>
                    <span [class.ok]="tiene(wifiClave, 'min')"><i class="pi" [class.pi-check]="tiene(wifiClave, 'min')" [class.pi-circle]="!tiene(wifiClave, 'min')"></i> minúscula</span>
                    <span [class.ok]="tiene(wifiClave, 'num')"><i class="pi" [class.pi-check]="tiene(wifiClave, 'num')" [class.pi-circle]="!tiene(wifiClave, 'num')"></i> número</span>
                    <span [class.ok]="tiene(wifiClave, 'sim')"><i class="pi" [class.pi-check]="tiene(wifiClave, 'sim')" [class.pi-circle]="!tiene(wifiClave, 'sim')"></i> símbolo</span>
                  </div>
                }
                <p class="mut" style="font-size:11.5px;margin:6px 0 0" [class.errtxt]="wifiClave && claveInvalida(wifiClave, d)">
                  {{ wifiClave && claveInvalida(wifiClave, d) ? claveInvalida(wifiClave, d) : (esHuawei(d) ? 'Huawei pide clave compleja. Ejemplo: Casa2024*' : '8 a 63 caracteres: letras sin tilde, números y símbolos comunes. Sin ñ ni espacios al inicio o al final.') }}
                </p>
                <div class="mbtns"><button class="btn pri" (click)="wifiPass(d)">Guardar</button></div>
              }
            </div>
          </div>
        </div>
      }
    }
  `,
  styles: [`
    :host { display:block; --pri:#7c0061; --ink:#1a1526; --mut:#8a8296; --line:#ece8f1; }
    .acs { max-width:1240px; margin:0 auto; padding:14px 18px 60px; color:var(--ink); }
    .hd { margin-bottom:12px; }
    .ttl { font-weight:800; font-size:19px; display:flex; align-items:center; gap:8px; }
    .ttl .tr { font-size:11px; font-weight:700; color:var(--pri); background:#f3eef7; padding:2px 8px; border-radius:999px; }
    .sub { color:var(--mut); font-size:13px; margin-top:2px; }

    .tabs { display:flex; gap:4px; border-bottom:1px solid var(--line); margin-bottom:16px; }
    .tab { border:none; background:transparent; padding:10px 16px; font-size:13.5px; font-weight:700; color:var(--mut); cursor:pointer; border-bottom:2px solid transparent; margin-bottom:-1px; }
    .tab:hover { color:var(--ink); }
    .tab.act { color:var(--pri); border-bottom-color:var(--pri); }

    .kpis { display:grid; grid-template-columns:repeat(4,1fr); gap:12px; margin-bottom:14px; }
    @media(max-width:720px){ .kpis { grid-template-columns:repeat(2,1fr); } }
    .kpi { background:#fff; border:1px solid var(--line); border-radius:14px; padding:12px 16px; box-shadow:0 1px 2px rgba(26,21,38,.04); }
    .kpi .kn { font-size:22px; font-weight:800; line-height:1; }
    .kpi .kl { font-size:12px; color:var(--mut); font-weight:600; margin-top:5px; }
    .kpi.ok .kn { color:#16a34a; }
    .kpi.warn .kn { color:#d97706; }
    button.kpi { font:inherit; color:inherit; text-align:left; cursor:pointer; transition:border-color .15s, box-shadow .15s, background .15s; }
    button.kpi:hover { border-color:#d9cce6; box-shadow:0 2px 8px rgba(26,21,38,.06); }
    button.kpi.sel { border-color:var(--pri); background:#faf6fc; box-shadow:0 0 0 2px rgba(124,0,97,.12); }
    .kpi .ksub { font-weight:600; color:#b91c1c; }
    .fchip { margin-left:8px; font:inherit; font-size:11px; font-weight:700; color:var(--pri); background:#f3eef7; border:1px solid #e4d6ee; border-radius:999px; padding:2px 8px; cursor:pointer; }
    .fchip .pi { font-size:9px; margin-left:3px; }

    .row2 { display:grid; grid-template-columns:1.3fr 1fr; gap:14px; align-items:start; }
    @media(max-width:840px){ .row2 { grid-template-columns:1fr; } }

    .card { background:#fff; border:1px solid var(--line); border-radius:16px; box-shadow:0 1px 2px rgba(26,21,38,.04),0 6px 24px rgba(26,21,38,.05); overflow:hidden; margin-bottom:14px; }
    .ch { font-weight:700; font-size:13.5px; padding:13px 16px; border-bottom:1px solid var(--line); background:#faf9fc; }
    .ch.bar { display:flex; align-items:center; gap:12px; }
    .ch.bar > span:first-child { margin-right:auto; }
    .cnt { font-size:11px; font-weight:700; color:var(--pri); background:#f3eef7; padding:2px 8px; border-radius:999px; margin-left:6px; }
    .cb { padding:14px 16px; }

    .lbl { display:block; font-size:11px; font-weight:700; color:var(--mut); text-transform:uppercase; letter-spacing:.3px; margin:0 0 5px; }
    .inline { display:flex; gap:8px; align-items:center; }
    .inp { flex:1; min-width:0; height:36px; border:1px solid var(--line); border-radius:9px; padding:0 11px; font-size:13px; font-family:inherit; outline:none; }
    .inp:focus { border-color:var(--pri); }
    .grid2 { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-top:12px; }
    .url { display:flex; align-items:center; gap:8px; margin-top:8px; font-size:12px; color:var(--mut); flex-wrap:wrap; }
    .url .mono { color:var(--ink); }
    .chk { display:flex; align-items:center; gap:8px; margin:14px 0 4px; font-size:13px; cursor:pointer; }
    .actions { margin-top:12px; display:flex; align-items:center; }
    .ok-msg { margin-left:10px; color:#16a34a; font-size:12.5px; font-weight:600; }

    .btn { height:36px; border:1px solid var(--line); background:#fff; border-radius:9px; padding:0 14px; font-weight:600; font-size:13px; cursor:pointer; display:inline-flex; align-items:center; gap:6px; color:var(--ink); white-space:nowrap; }
    .btn:hover { background:#faf8fc; }
    .btn.pri { background:var(--pri); color:#fff; border-color:var(--pri); }
    .btn.pri:hover { filter:brightness(1.06); }
    .btn.ghost { background:transparent; }
    .btn.danger { background:#fdecec; color:#b42318; border-color:#f6cccc; }
    .btn.danger:hover { background:#fbdad7; }
    .btn.xs { height:27px; padding:0 9px; font-size:12px; border-radius:7px; }

    .cf-clave { display:flex; gap:6px; align-items:center; }
    .cf-clave .inp { flex:1; }
    .ojo { width:36px; height:36px; flex:none; border:1px solid var(--line); border-radius:9px; background:#fff; color:#6f6879; cursor:pointer; }
    .ojo:hover { border-color:#7b0061; color:#7b0061; }
    .search { height:32px; border:1px solid var(--line); border-radius:9px; padding:0 11px; font-size:12.5px; width:280px; max-width:42vw; outline:none; }
    .search:focus { border-color:var(--pri); }
    .live { font-size:11.5px; font-weight:700; color:#16a34a; display:inline-flex; align-items:center; gap:4px; white-space:nowrap; }

    .tw { overflow:auto; }
    .pg { display:flex; align-items:center; gap:14px; flex-wrap:wrap; padding:10px 16px; border-top:1px solid var(--line); font-size:12.5px; color:var(--mut); }
    .pg-txt b { color:#1f1a26; }
    .pg-tam { display:inline-flex; align-items:center; gap:6px; }
    .pg-tam select { height:30px; border:1px solid var(--line); border-radius:8px; padding:0 6px; font:inherit; background:#fff; }
    .pg-nav { margin-left:auto; display:flex; align-items:center; gap:4px; }
    .pg-nav button { min-width:30px; height:30px; padding:0 8px; border:1px solid var(--line); border-radius:8px; background:#fff; color:#3d3747; font:600 12px inherit; font-family:inherit; cursor:pointer; }
    .pg-nav button:hover:not(:disabled) { border-color:#7b0061; color:#7b0061; }
    .pg-nav button:disabled { opacity:.4; cursor:default; }
    .pg-nav .pg-n.on { background:#7b0061; border-color:#7b0061; color:#fff; }
    .pg-dots { padding:0 3px; color:#9a93a3; }
    table { width:100%; border-collapse:collapse; font-size:12.5px; }
    thead th { text-align:left; color:var(--mut); font-weight:700; font-size:11px; text-transform:uppercase; letter-spacing:.3px; padding:9px 10px; border-bottom:1px solid var(--line); white-space:nowrap; background:#fbfafc; }
    tbody td { padding:9px 10px; border-bottom:1px solid #f4f1f7; vertical-align:middle; }
    .drow.click { cursor:pointer; }
    .drow:hover { background:#f9f6fc; }
    .mono { font-family:'Consolas','SFMono-Regular',monospace; }
    .sm { font-size:11.5px; }
    .mut { color:var(--mut); }
    .cen { display:inline-block; max-width:150px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:12px; font-weight:700; color:#4b4357; background:#f5f2f8; border:1px solid var(--line); border-radius:8px; padding:2px 8px; }
    .st { display:inline-block; width:8px; height:8px; border-radius:50%; background:#9ca3af; margin-right:7px; vertical-align:middle; }
    .st.on { background:#16a34a; box-shadow:0 0 0 3px rgba(22,163,74,.15); }
    .rel { font-size:11.5px; color:var(--mut); }
    .tag { display:inline-block; font-size:10.5px; font-weight:700; padding:2px 8px; border-radius:6px; background:#eef2ff; color:#4338ca; }
    .tagw { display:inline-block; font-size:10.5px; font-weight:700; padding:2px 8px; border-radius:6px; background:#fff4e5; color:#b45309; }
    .ok-dot { color:#16a34a; font-weight:800; }
    .go { color:var(--mut); font-size:18px; font-weight:700; text-align:right; }

    table.rt tbody td { padding:7px 14px; white-space:nowrap; }
    /* Una sola linea por router: lo secundario (serie, contrato, "hace 2d", TR181) va al lado, en gris. */
    .eq { min-width:0 !important; gap:8px !important; }
    .eq-ic { width:24px !important; height:24px !important; border-radius:7px !important; font-size:11px !important; }
    .eq .eq-s { margin-top:0 !important; }
    .cl1 { display:flex; align-items:center; gap:8px; max-width:300px; }
    .cl1 .cl-nm { min-width:0; }
    .cl-ct { flex:none; font-size:11px; font-weight:700; color:#6b6577; background:#f3f1f6; padding:1px 7px; border-radius:6px; }
    .es .es-s { font-weight:500; margin:0; }
    .fw1 { display:inline-flex; align-items:center; gap:6px; }
    .fw1 .fw { margin:0; max-width:140px; }
    table.rt thead th { padding:10px 14px; }
    table.rt th.c, table.rt td.c { text-align:center; }
    .eq { display:flex; align-items:center; gap:11px; min-width:200px; }
    .eq-ic { width:34px; height:34px; border-radius:10px; display:grid; place-items:center; background:#f3f1f6; color:#a8a1b3; flex:none; font-size:14px; }
    .eq-ic.on { background:#f6e9f3; color:var(--pri); }
    .eq-tx { min-width:0; }
    .eq-n { font-weight:800; font-size:13px; white-space:nowrap; }
    .eq-n span { font-weight:600; color:#6b6577; }
    .eq-s, .cl-s, .es-s { font-size:11.5px; color:var(--mut); margin-top:2px; white-space:nowrap; }
    .cl-nm { font-weight:700; font-size:12.5px; max-width:220px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .cl-s b { color:var(--ink); }
    .cl-n { font-size:12.5px; color:#6b6577; white-space:nowrap; }
    .cl-n b { color:var(--ink); }
    .ssid { display:inline-block; max-width:180px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:600; vertical-align:middle; }
    .es { display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:700; color:#6b6577; white-space:nowrap; }
    .es i { width:7px; height:7px; border-radius:50%; background:#a8a1b3; }
    .es.on { color:#166534; } .es.on i { background:#16a34a; box-shadow:0 0 0 3px rgba(22,163,74,.15); }
    .fw { font-size:12px; max-width:170px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; margin-bottom:3px; }
    .cr { display:inline-grid; place-items:center; width:26px; height:26px; border-radius:8px; background:#f3f1f6; color:#8a8296; font-size:12px; }
    .cr.ok { background:#ecfdf3; color:#16a34a; }
    .go i { font-size:13px; color:#b8b1c2; }
    .drow:hover .go i { color:var(--pri); }
    .empty { padding:26px 16px; text-align:center; color:var(--mut); font-size:13px; }

    /* Modal */
    .acsov { position:fixed; inset:0; background:rgba(26,21,38,.42); backdrop-filter:blur(2px); -webkit-backdrop-filter:blur(2px); display:flex; align-items:center; justify-content:center; z-index:100050; padding:20px; }
    .acsmd { background:#fff; border-radius:18px; width:100%; max-width:720px; max-height:88vh; overflow:auto; box-shadow:0 24px 70px rgba(26,21,38,.3); z-index:100051; }
    .mh { display:flex; align-items:center; gap:12px; padding:16px 18px; border-bottom:1px solid var(--line); position:sticky; top:0; background:#fff; }
    .mhx { margin-right:auto; }
    .mt { font-size:15.5px; font-weight:800; }
    .ms { font-size:12px; color:var(--mut); margin-top:2px; }
    .pill { font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px; background:#f1f0f3; color:#6b6577; text-transform:uppercase; letter-spacing:.3px; }
    .pill.on { background:#eafaf0; color:#16794a; }
    .x { border:none; background:transparent; font-size:16px; color:var(--mut); cursor:pointer; width:30px; height:30px; border-radius:8px; }
    .x:hover { background:#f4f1f7; color:var(--ink); }
    .mb { padding:16px 18px 20px; }
    .dgrid { display:grid; grid-template-columns:repeat(3,1fr); gap:12px 18px; }
    @media(max-width:560px){ .dgrid { grid-template-columns:repeat(2,1fr); } }
    .dgrid > div { display:flex; flex-direction:column; }
    .dgrid span { font-size:10.5px; color:var(--mut); font-weight:600; text-transform:uppercase; letter-spacing:.3px; }
    .dgrid b { font-size:13px; margin-top:2px; }
    .msec { font-size:11px; font-weight:700; color:var(--mut); text-transform:uppercase; letter-spacing:.4px; margin:18px 0 9px; padding-top:14px; border-top:1px solid var(--line); }
    .dacts { display:flex; gap:8px; flex-wrap:wrap; }
    .espera { display:flex; gap:10px; align-items:flex-start; font-size:12.5px; color:#92400e; background:#fffbeb; border:1px solid #fcd34d; border-radius:10px; padding:9px 12px; margin-bottom:12px; }
    .espera i { margin-top:2px; }
    .espera div { display:flex; flex-direction:column; gap:2px; }
    .espera b { font-size:12.5px; }
    .vivo { font-size:12.5px; color:#1e40af; background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:6px 10px; margin-bottom:10px; display:flex; gap:6px; align-items:center; }
    .bandas { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:10px; margin-bottom:12px; }
    .banda { border:1px solid var(--bd, #e5e7eb); border-radius:10px; padding:10px 12px; display:flex; flex-direction:column; gap:6px; }
    .banda > div { display:flex; flex-direction:column; }
    .banda span { font-size:11px; color:#6b7280; text-transform:uppercase; letter-spacing:.03em; }
    .banda b { font-size:14px; }
    .btag { align-self:flex-start; font-weight:700; color:#7a1d6b !important; background:#f6e9f3; border-radius:999px; padding:2px 8px; }
    .wifinow { display:grid; grid-template-columns:repeat(3,1fr); gap:10px 18px; margin-bottom:12px; }
    @media(max-width:560px){ .wifinow { grid-template-columns:repeat(2,1fr); } }
    .wifinow > div { display:flex; flex-direction:column; }
    .wifinow span { font-size:10.5px; color:var(--mut); font-weight:600; text-transform:uppercase; letter-spacing:.3px; }
    .wifinow b { font-size:13px; margin-top:2px; }
    .wifi { display:flex; flex-direction:column; gap:9px; }
    .link { color:var(--pri); cursor:pointer; }
    .wifibtns { display:flex; gap:8px; margin-bottom:12px; flex-wrap:wrap; }
    .sig { display:inline-flex; align-items:center; gap:6px; white-space:nowrap; font-weight:600; }
    .sig .bars { display:inline-flex; align-items:flex-end; gap:2px; height:12px; }
    .sig .bars i { width:3px; background:#d1d5db; border-radius:1px; }
    .sig .bars i:nth-child(1) { height:4px; } .sig .bars i:nth-child(2) { height:7px; } .sig .bars i:nth-child(3) { height:10px; } .sig .bars i:nth-child(4) { height:12px; }
    .sig.n4 { color:#15803d; } .sig.n3 { color:#4d7c0f; } .sig.n2 { color:#b45309; } .sig.n1 { color:#b91c1c; }
    .sig.n4 .bars i, .sig.n3 .bars i:nth-child(-n+3), .sig.n2 .bars i:nth-child(-n+2), .sig.n1 .bars i:nth-child(1) { background:currentColor; }
    .rbx { border-radius:10px; padding:10px 12px; margin:0 0 12px; border:1px solid; }
    .rbx .rbt { font-size:13px; display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
    .rbx .rbs { font-weight:400; }
    .rbx.wait { background:#fff7ed; border-color:#fdba74; color:#9a3412; }
    .rbx.run { background:#eff6ff; border-color:#93c5fd; color:#1e40af; }
    .rbx.ok { background:#f0fdf4; border-color:#86efac; color:#166534; }
    .rbx.err { background:#fef2f2; border-color:#fca5a5; color:#991b1b; }
    .rbar { height:5px; border-radius:99px; background:rgba(0,0,0,.08); overflow:hidden; margin-top:8px; position:relative; }
    .rbar span { position:absolute; top:0; bottom:0; width:35%; border-radius:99px; background:currentColor; animation:rbmov 1.4s ease-in-out infinite; }
    @keyframes rbmov { 0% { left:-35%; } 100% { left:100%; } }
    .hostbox { border:1px solid var(--line); border-radius:10px; padding:10px 12px; margin-bottom:6px; }
    .hosthd { display:flex; align-items:center; gap:10px; margin-bottom:8px; font-weight:700; font-size:12.5px; }
    .hosthd span:first-child { margin-right:auto; }
    .htw { overflow:auto; }
    .htab { width:100%; border-collapse:collapse; font-size:12px; }
    .htab th { text-align:left; color:var(--mut); font-weight:700; font-size:10.5px; text-transform:uppercase; letter-spacing:.3px; padding:5px 8px; border-bottom:1px solid var(--line); white-space:nowrap; }
    .htab td { padding:5px 8px; border-bottom:1px solid #f4f1f7; }
    /* Ficha del router (rediseño) */
    .acsmd.rx { max-width:780px; border-radius:16px; display:flex; flex-direction:column; overflow:hidden; }
    .acsmd.rx .rx-hd, .acsmd.rx .rx-tools { position:static; flex:none; }
    .acsmd.rx .rx-mb { flex:1; overflow-y:auto; overscroll-behavior:contain; scrollbar-width:none; }
    .acsmd.rx .rx-mb::-webkit-scrollbar { display:none; }
    .acsmd.rx { height:min(640px, 88vh); }
    .rx-ports { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
    .rx-ports .pt { display:inline-flex; align-items:center; gap:6px; height:24px; padding:0 10px; border-radius:999px; border:1px solid var(--line); background:#faf9fc; font-size:11.5px; color:var(--mut); cursor:default; }
    .rx-ports .pt i { font-size:11px; }
    .rx-ports .pt b { color:var(--ink); font-weight:700; }
    .rx-ports .pt.ok { background:#f0fdf4; border-color:#bbf7d0; } .rx-ports .pt.ok i { color:#16a34a; }
    .rx-ports .pt.warn { background:#fffbeb; border-color:#fde68a; } .rx-ports .pt.warn i, .rx-ports .pt.warn b { color:#b45309; }
    .rx-ports .pt.bad { background:#fef2f2; border-color:#fecaca; } .rx-ports .pt.bad i, .rx-ports .pt.bad b { color:#b91c1c; }
    .rx-ports .pt-lan em { font-style:normal; width:18px; height:18px; border-radius:5px; display:grid; place-items:center; font-size:10.5px; font-weight:700; background:#eceaf0; color:#a29bad; }
    .rx-ports .pt-lan em.on { background:#22c55e; color:#fff; }
    .rx-tabs { display:flex; gap:2px; padding:0 14px; border-bottom:1px solid var(--line); background:#fff; flex:none; overflow-x:auto; scrollbar-width:none; }
    .rx-tabs::-webkit-scrollbar { display:none; }
    .rx-tab { appearance:none; border:0; background:none; padding:11px 12px 10px; font:600 12.5px inherit; font-family:inherit; color:#7d7689; border-bottom:2px solid transparent; margin-bottom:-1px; cursor:pointer; display:inline-flex; gap:6px; align-items:center; white-space:nowrap; }
    .rx-tab i { font-size:12px; }
    .rx-tab:hover { color:var(--ink); }
    .rx-tab.on { color:var(--pri); border-bottom-color:var(--pri); }
    .rx-tab .n { font-size:10.5px; font-weight:700; background:#f3eef7; color:var(--pri); border-radius:99px; padding:1px 7px; }
    .rx-tab .dotp { width:7px; height:7px; border-radius:50%; background:#f59e0b; box-shadow:0 0 0 3px #fef3c7; }
    .rx-help { font-size:12px; color:var(--mut); margin:0 0 10px; }
    .rx-datos .dgrid { margin-top:2px; }
    .rx-mb, .acsmd2 .mb { scrollbar-width:thin; scrollbar-color:#d9d2e3 transparent; }
    .rx-mb::-webkit-scrollbar { width:10px; }
    .rx-mb::-webkit-scrollbar-track { background:transparent; margin:6px 0; }
    .rx-mb::-webkit-scrollbar-thumb { background:#ddd6e6; border-radius:99px; border:3px solid #fff; }
    .rx-mb::-webkit-scrollbar-thumb:hover { background:#c9c0d6; }
    .rx-hd { display:flex; align-items:center; gap:12px; padding:16px 20px; border-bottom:1px solid var(--line); position:sticky; top:0; background:#fff; z-index:3; }
    .rx-ico { width:40px; height:40px; border-radius:12px; display:grid; place-items:center; background:#f3f1f6; color:#8a8296; font-size:18px; flex:none; }
    .rx-ico.on { background:#f6e9f3; color:var(--pri); }
    .rx-tt { min-width:0; margin-right:auto; }
    .rx-name { font-size:16px; font-weight:800; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .rx-name span { font-weight:600; color:#4b4458; }
    .rx-sub { font-size:12px; color:var(--mut); margin-top:2px; display:flex; flex-wrap:wrap; gap:4px; align-items:center; }
    .rx-sub b { color:var(--ink); }
    .rx-sub .dot { opacity:.6; }
    .rx-st { display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:700; color:#6b6577; background:#f3f1f6; padding:5px 10px; border-radius:999px; white-space:nowrap; }
    .rx-st i { width:7px; height:7px; border-radius:50%; background:#a8a1b3; }
    .rx-st.on { color:#166534; background:#ecfdf3; }
    .rx-st.on i { background:#16a34a; box-shadow:0 0 0 3px rgba(22,163,74,.18); }
    .rx-tools { display:flex; align-items:center; gap:8px; padding:10px 20px; border-bottom:1px solid var(--line); background:#fcfbfd; position:sticky; top:73px; z-index:2; }
    .rx-tools .sp { flex:1; }
    .tb { display:inline-flex; align-items:center; gap:6px; height:32px; padding:0 12px; border-radius:8px; border:1px solid var(--line); background:#fff; color:var(--ink); font:600 12.5px inherit; font-family:inherit; cursor:pointer; white-space:nowrap; }
    .tb:hover { border-color:#d9d2e3; background:#faf8fc; }
    .tb i { font-size:12.5px; color:#6b6577; }
    .tb.warn i { color:#c2410c; }
    .more { position:relative; }
    .menu { position:absolute; right:0; top:38px; min-width:220px; background:#fff; border:1px solid var(--line); border-radius:10px; box-shadow:0 14px 40px rgba(26,21,38,.16); padding:6px; z-index:5; }
    .menu button { display:flex; align-items:center; gap:10px; width:100%; padding:8px 10px; border:none; background:none; border-radius:7px; font:500 13px inherit; font-family:inherit; color:var(--ink); cursor:pointer; text-align:left; }
    .menu button:hover { background:#f6f3f9; }
    .menu button i { color:#6b6577; width:16px; }
    .menu hr { border:none; border-top:1px solid var(--line); margin:5px 2px; }
    .menu .dz, .menu .dz i { color:#b42318; }
    .rx-mb { padding:16px 20px 22px; }
    .rx-sec { margin-bottom:20px; }
    .rx-sh { display:flex; align-items:center; gap:10px; margin-bottom:10px; }
    .rx-sh h4 { margin:0 auto 0 0; font-size:13px; font-weight:800; color:var(--ink); display:flex; align-items:center; gap:8px; }
    .rx-lk { font-size:12px; color:var(--mut); }
    .rx-lk a, .rx-more { color:var(--pri); cursor:pointer; font-weight:600; }
    .rx-more { display:inline-block; font-size:12.5px; margin-top:8px; }
    .cnt { font-size:11.5px; font-weight:800; color:var(--pri); background:#f6e9f3; border-radius:999px; padding:1px 8px; }
    .live { display:inline-flex; align-items:center; gap:5px; font-size:11.5px; font-weight:600; color:#16794a; }
    .live i { width:6px; height:6px; border-radius:50%; background:#16a34a; }
    .ib { width:30px; height:30px; border-radius:8px; border:1px solid var(--line); background:#fff; color:#6b6577; cursor:pointer; }
    .ib:hover { background:#f6f3f9; }
    .nets { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:12px; }
    .net { border:1px solid var(--line); border-radius:12px; padding:14px; background:linear-gradient(180deg,#fff, #fcfbfd); display:flex; flex-direction:column; gap:8px; }
    .net-top { display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .btag { font-size:11px; font-weight:800; color:#7a1d6b; background:#f6e9f3; border-radius:999px; padding:3px 9px; letter-spacing:.02em; }
    .btag.b5 { color:#1d4ed8; background:#eaf1ff; }
    .net-ch { font-size:12px; color:var(--mut); }
    .net-ch b { color:var(--ink); }
    .net-ch em { font-style:normal; font-size:10.5px; font-weight:700; color:#16794a; background:#ecfdf3; border-radius:5px; padding:1px 5px; margin-left:5px; }
    .net-ssid { font-size:17px; font-weight:800; letter-spacing:-.01em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .net-meta { display:flex; gap:12px; flex-wrap:wrap; font-size:12px; color:var(--mut); }
    .net-meta b { color:var(--ink); }
    .net-meta em { font-style:normal; font-size:10.5px; color:var(--mut); margin-left:4px; }
    .adm { display:flex; align-items:center; flex-wrap:wrap; gap:8px; padding:10px 12px; border:1px solid var(--line); border-radius:12px; margin:-6px 0 18px; font-size:12.5px; background:#fcfbfd; }
    .adm-l { color:#4b4458; font-weight:600; margin-right:auto; display:inline-flex; gap:6px; align-items:center; }
    .adm .kb { width:24px; height:24px; border-radius:6px; border:1px solid var(--line); background:#fff; color:#6b6577; cursor:pointer; display:grid; place-items:center; }
    .adm .kb i { font-size:11px; }
    .tb.sm { height:28px; padding:0 10px; font-size:12px; }
    .net-ch.net-na { color:#9a6700; font-size:11.5px; cursor:help; }
    .dx-hint { color:var(--mut); font-size:13px; cursor:help; margin-right:auto; }
    .dx-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
    .dx-wide { grid-column:1 / -1; }
    @media (max-width:640px) { .dx-grid { grid-template-columns:1fr; } }
    .dx-card { border:1px solid var(--line); border-radius:14px; padding:14px; background:#fff; display:flex; flex-direction:column; gap:10px; min-width:0; }
    .dx-top { display:flex; align-items:center; gap:10px; }
    .dx-ic { width:32px; height:32px; border-radius:10px; background:#f6e9f3; color:var(--pri); display:grid; place-items:center; flex:none; }
    .dx-ic i { font-size:14px; }
    .dx-tt { display:flex; flex-direction:column; min-width:0; margin-right:auto; }
    .dx-tt b { font-size:13px; color:var(--ink); }
    .dx-tt span { font-size:11.5px; color:var(--mut); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .dx-go { height:28px; padding:0 12px; border-radius:8px; border:1px solid var(--line); background:#fff; color:var(--pri); font:600 12px inherit; font-family:inherit; cursor:pointer; flex:none; }
    .dx-go:hover:not(:disabled) { background:#faf5f9; border-color:#e7d3e2; }
    .dx-go:disabled { opacity:.45; cursor:not-allowed; }
    .dx-speed { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
    .dx-sp { border:1px solid var(--line); border-radius:12px; padding:12px; background:#fcfbfd; display:flex; flex-direction:column; gap:6px; min-height:96px; }
    .dx-sp-h { display:flex; align-items:center; justify-content:space-between; font-size:12px; font-weight:700; color:#5b5568; }
    .dx-sp-h i { font-size:11px; color:var(--pri); margin-right:3px; }
    .dx-row { display:flex; align-items:center; gap:10px; }
    .dx-num { font-size:28px; font-weight:800; color:var(--ink); line-height:1; letter-spacing:-.5px; font-variant-numeric:tabular-nums; }
    .dx-num small { font-size:12px; font-weight:600; color:var(--mut); margin-left:4px; letter-spacing:0; }
    .dx-meta { font-size:11.5px; color:var(--mut); }
    .dx-empty { font-size:12.5px; color:#b3adbd; padding:6px 0; }
    .dx-run { font-size:12.5px; color:#8a6d00; display:flex; align-items:center; gap:6px; padding:6px 0; }
    .dx-err { font-size:12px; color:#9a3412; background:#fff7ed; border:1px solid #fde4cc; border-radius:9px; padding:8px 10px; display:flex; gap:7px; align-items:flex-start; line-height:1.4; }
    .dx-err i { margin-top:2px; font-size:12px; }
    .dx-pill { font-size:11px; font-weight:700; padding:2px 9px; border-radius:999px; }
    .dx-pill.ok { background:#dcfce7; color:#15803d; } .dx-pill.med { background:#fef3c7; color:#92400e; } .dx-pill.bad { background:#fee2e2; color:#b91c1c; }
    .dx-kv { display:flex; flex-wrap:wrap; gap:6px 14px; font-size:12px; color:var(--mut); align-items:center; }
    .dx-kv b { color:var(--ink); font-weight:700; }
    .dx-kv b.dx-bad { color:#b91c1c; }
    .dx-hops { list-style:none; margin:0; padding:0; max-height:170px; overflow:auto; display:flex; flex-direction:column; gap:3px; }
    .dx-hops li { display:flex; align-items:center; gap:8px; font-size:12px; }
    .dx-hops em { margin-left:auto; font-style:normal; color:var(--mut); font-variant-numeric:tabular-nums; }
    .dx-hn { width:18px; height:18px; border-radius:6px; background:#f3eff7; color:#6b6577; font-size:10.5px; font-weight:700; display:grid; place-items:center; flex:none; }
    .dx-tbl { border:1px solid var(--line); border-radius:10px; max-height:220px; overflow:auto; }
    .dx-th, .dx-tr { display:grid; grid-template-columns:minmax(0,1fr) 56px 150px; gap:10px; align-items:center; padding:6px 10px; font-size:12px; }
    .dx-th { position:sticky; top:0; background:#faf8fc; color:var(--mut); font-size:10.5px; font-weight:700; text-transform:uppercase; letter-spacing:.3px; border-bottom:1px solid var(--line); }
    .dx-tr + .dx-tr { border-top:1px solid #f4f1f7; }
    .dx-ssid { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:var(--ink); }
    .dx-sig { display:flex; align-items:center; gap:8px; }
    .dx-sig i { display:block; height:6px; border-radius:99px; background:#cbd5e1; min-width:4px; max-width:70px; flex:none; }
    .dx-sig i.ok { background:#22c55e; } .dx-sig i.med { background:#f59e0b; } .dx-sig i.bad { background:#ef4444; }
    .dx-sig em { font-style:normal; color:var(--mut); font-size:11px; font-variant-numeric:tabular-nums; }
    .dx-dest { display:flex; align-items:center; gap:6px; font-size:11.5px; color:var(--mut); }
    .dg-host { width:120px; height:26px; border:1px solid var(--line); border-radius:7px; padding:0 8px; font:12px ui-monospace,Consolas,monospace; margin-left:4px; }
    .dg-acts { display:flex; flex-wrap:wrap; gap:6px; }
    .dg-acts .tb:disabled { opacity:.5; cursor:not-allowed; }
    .dg-res { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:10px; margin-top:10px; }
    .dg-card { border:1px solid var(--line); border-radius:12px; padding:12px; background:#fff; display:flex; flex-direction:column; gap:4px; }
    .dg-card.err { border-color:#fecaca; background:#fef2f2; }
    .dg-h { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:12.5px; }
    .dg-run { font-size:11.5px; color:#b45309; display:inline-flex; gap:5px; align-items:center; }
    .dg-big { font-size:24px; font-weight:800; color:var(--ink); line-height:1.1; }
    .dg-big small { font-size:12px; color:var(--mut); font-weight:600; }
    .dg-s { font-size:11.5px; color:var(--mut); }
    .dg-e { font-size:12px; color:#b42318; }
    .dg-hops { margin:4px 0 0; padding-left:18px; font-size:11.5px; max-height:160px; overflow:auto; }
    .dg-hops em { font-style:normal; color:var(--mut); margin-left:4px; }
    .dg-nb { display:flex; flex-wrap:wrap; gap:4px; max-height:140px; overflow:auto; }
    .dg-nb span { font-size:11px; background:#f6f3f9; border-radius:999px; padding:2px 8px; }
    .dg-nb em { font-style:normal; color:var(--mut); }
    .net-key { display:flex; align-items:center; gap:6px; font-size:12px; color:var(--mut); }
    .net-key b { color:var(--ink); font-size:12.5px; letter-spacing:.02em; }
    .net-key .kb { width:24px; height:24px; border-radius:6px; border:1px solid var(--line); background:#fff; color:#6b6577; cursor:pointer; display:grid; place-items:center; }
    .net-key .kb:hover { border-color:var(--pri); color:var(--pri); }
    .net-key .kb i { font-size:11px; }
    .unif { display:inline-flex; align-items:center; gap:7px; font-size:12px; font-weight:600; color:#4b4458; cursor:pointer; margin-left:auto; }
    .unif input { display:none; }
    .unif i { position:relative; width:30px; height:17px; border-radius:999px; background:#d9d3e1; transition:background .15s; }
    .unif i::after { content:''; position:absolute; top:2px; left:2px; width:13px; height:13px; border-radius:50%; background:#fff; transition:transform .15s; }
    .unif input:checked + i { background:var(--pri); }
    .unif input:checked + i::after { transform:translateX(13px); }
    .ah { font-size:11.5px; color:#9a3412; background:#fff7ed; border-radius:6px; padding:4px 8px; margin-top:4px; }
    .errtxt { color:#b42318 !important; }
    .reglas { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
    .reglas span { display:inline-flex; align-items:center; gap:5px; font-size:11.5px; font-weight:600; color:#8a8296; background:#f6f3f9; border-radius:999px; padding:3px 9px; }
    .reglas span i { font-size:9px; }
    .reglas span.ok { color:#16794a; background:#ecfdf3; }
    .webok { display:flex; gap:10px; padding:12px; border-radius:10px; background:#f0fdf4; border:1px solid #bbf7d0; }
    .webok > i { color:#16a34a; font-size:16px; margin-top:2px; }
    .webok div { display:flex; flex-direction:column; gap:3px; font-size:12.5px; min-width:0; }
    .webok span { color:var(--mut); font-size:12px; }
    .webok a { color:var(--pri); font-weight:600; word-break:break-all; }
    .net-acts { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:5px; margin-top:4px; padding-top:10px; border-top:1px dashed var(--line); }
    .net-acts button { display:inline-flex; align-items:center; justify-content:center; gap:5px; height:32px; padding:0 4px; white-space:nowrap; overflow:hidden; border-radius:7px; border:1px solid var(--line); background:#fff; font:600 12px inherit; font-family:inherit; color:#4b4458; cursor:pointer; }
    .net-acts button:hover { border-color:var(--pri); color:var(--pri); }
    .net-acts i { font-size:11px; }
    .htab tr.off td { opacity:.5; }
    .hn { font-weight:700; font-size:12.5px; }
    .hm { font-size:11px; color:var(--mut); }
    .ifc { display:inline-flex; align-items:center; gap:5px; font-size:12px; color:#1d4ed8; }
    .ifc.cab { color:#4b4458; }
    .ifc i { font-size:11px; }
    .act { list-style:none; margin:0; padding:0; }
    .act li { display:flex; gap:10px; padding:7px 0; border-bottom:1px solid #f4f1f7; }
    .act li:last-child { border-bottom:none; }
    .act .ad { width:8px; height:8px; border-radius:50%; margin-top:6px; flex:none; background:#d6d0de; }
    .act .a-ok .ad { background:#16a34a; } .act .a-err .ad { background:#dc2626; } .act .a-pend .ad { background:#f59e0b; } .act .a-snt .ad { background:#4f46e5; }
    .act .ab { min-width:0; flex:1; }
    .act .at { font-size:12.5px; }
    .act .as { font-size:10.5px; font-weight:700; text-transform:uppercase; letter-spacing:.03em; color:var(--mut); margin-left:6px; }
    .act .a-err .as { color:#b42318; } .act .a-ok .as { color:#16794a; } .act .a-pend .as { color:#b45309; }
    .act .am { font-size:11.5px; color:var(--mut); }
    .act .ae { font-size:12px; color:#b42318; margin-top:2px; }
    .rx-det { border:1px solid var(--line); border-radius:10px; padding:0 14px; }
    .rx-det summary { cursor:pointer; padding:11px 0; font-size:12.5px; font-weight:700; color:#4b4458; }
    .rx-det[open] summary { border-bottom:1px solid var(--line); margin-bottom:12px; }
    .rx-det .dgrid { padding-bottom:14px; }
    .bsel { display:flex; gap:6px; margin-bottom:10px; flex-wrap:wrap; }
    .bsel button { height:30px; padding:0 12px; border-radius:999px; border:1px solid var(--line); background:#fff; font:600 12px inherit; font-family:inherit; cursor:pointer; color:#4b4458; }
    .bsel button.on { border-color:var(--pri); background:#f6e9f3; color:var(--pri); }
    @media(max-width:560px){ .net-acts { grid-template-columns:repeat(2,minmax(0,1fr)); } }
    @media(max-width:560px){ .rx-tools { flex-wrap:wrap; top:0; position:static; } .rx-hd { padding:14px; } .rx-mb { padding:14px; } }
    .acsov2 { position:fixed; inset:0; background:rgba(26,21,38,.35); backdrop-filter:blur(2px); display:flex; align-items:center; justify-content:center; z-index:100060; padding:20px; }
    .acsmd2 { background:#fff; border-radius:16px; overflow:hidden; width:100%; max-width:420px; box-shadow:0 24px 70px rgba(26,21,38,.3); z-index:100061; }
    .inp.full { width:100%; flex:none; }
    .mbtns { margin-top:14px; }
    .tks { display:flex; flex-direction:column; gap:6px; }
    .tk { display:flex; align-items:center; gap:10px; padding:7px 10px; border:1px solid var(--line); border-radius:9px; font-size:12.5px; flex-wrap:wrap; }
    .tst { font-size:10.5px; font-weight:800; padding:2px 8px; border-radius:6px; text-transform:uppercase; letter-spacing:.3px; }
    .tst.pend { background:#fff4e5; color:#b45309; }
    .tst.snt { background:#eef2ff; color:#4338ca; }
    .tst.ok { background:#eafaf0; color:#16794a; }
    .tst.err { background:#fdecec; color:#b42318; }
    .tst.exp { background:#f1f0f3; color:#6b6577; }
    .tkn { font-weight:600; }
    .tkt { color:var(--mut); font-size:11.5px; margin-left:auto; }
    .tke { width:100%; color:#b42318; font-size:11.5px; }
    .tkempty { font-size:12.5px; color:var(--mut); }
    .cf { display:grid; grid-template-columns:220px 1fr; gap:18px; align-items:start; }
    .cf-nav { position:sticky; top:12px; display:flex; flex-direction:column; gap:2px; background:#fff; border:1px solid var(--line); border-radius:14px; padding:6px; }
    .cf-nav button { display:flex; align-items:center; gap:10px; height:38px; padding:0 12px; border:none; background:none; border-radius:9px; font:600 13px inherit; font-family:inherit; color:#4b4458; cursor:pointer; text-align:left; }
    .cf-nav button i { width:16px; font-size:13px; color:var(--mut); }
    .cf-nav button:hover { background:#f6f3f9; }
    .cf-nav button.on { background:#f6e9f3; color:var(--pri); }
    .cf-nav button.on i { color:var(--pri); }
    .cf-main { min-width:0; max-width:760px; }
    .cf-card { background:#fff; border:1px solid var(--line); border-radius:16px; box-shadow:0 1px 2px rgba(26,21,38,.04),0 6px 24px rgba(26,21,38,.05); }
    .cf-card header { padding:16px 22px; border-bottom:1px solid var(--line); }
    .cf-card h3 { margin:0; font-size:15px; font-weight:800; }
    .cf-card header p { margin:4px 0 0; font-size:12.5px; color:var(--mut); }
    .cf-row { display:grid; grid-template-columns:200px 1fr; gap:16px; align-items:center; padding:14px 22px; border-bottom:1px solid #f4f1f7; }
    .cf-row:last-child, .cf-tg:last-child { border-bottom:none; }
    .cf-l { font-size:13px; font-weight:600; color:var(--ink); display:flex; align-items:center; gap:6px; }
    .cf-c { min-width:0; }
    .cf-c .inp { width:100%; }
    .cf-unit { display:flex; align-items:center; gap:8px; max-width:200px; }
    .cf-unit span { font-size:12.5px; color:var(--mut); }
    .cf-copy { display:flex; align-items:center; gap:10px; background:#faf9fc; border:1px dashed #ddd6e6; border-radius:9px; padding:6px 6px 6px 12px; }
    .cf-copy .mono { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:12.5px; }
    .cf-note { margin-top:8px; font-size:12px; color:#6b6577; display:flex; gap:6px; align-items:center; flex-wrap:wrap; }
    .cf-tg { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:14px 22px; border-bottom:1px solid #f4f1f7; }
    .cf-note.warn { color:#b45309; font-weight:600; }
    .cf-note.warn i { font-size:7px; }
    .cf-tg b { font-size:13px; font-weight:600; }
    .cf-tg small { display:block; font-size:12px; color:var(--mut); margin-top:2px; }
    .sw { position:relative; width:40px; height:22px; flex:none; cursor:pointer; }
    .sw input { opacity:0; width:0; height:0; position:absolute; }
    .sw i { position:absolute; inset:0; background:#d9d3e1; border-radius:999px; transition:background .15s; }
    .sw i::after { content:''; position:absolute; top:3px; left:3px; width:16px; height:16px; border-radius:50%; background:#fff; box-shadow:0 1px 3px rgba(0,0,0,.2); transition:transform .15s; }
    .sw input:checked + i { background:var(--pri); }
    .sw input:checked + i::after { transform:translateX(18px); }
    .sw input:focus-visible + i { box-shadow:0 0 0 3px rgba(124,0,97,.2); }
    .hlp { position:relative; display:inline-grid; place-items:center; width:16px; height:16px; border-radius:50%; background:#efebf4; color:#6b6577; font-size:10.5px; font-weight:800; cursor:help; outline:none; flex:none; }
    .hlp:hover, .hlp:focus { background:var(--pri); color:#fff; }
    .hlp::after { content:attr(data-tip); position:absolute; left:50%; bottom:calc(100% + 8px); transform:translateX(-50%); width:max-content; max-width:260px; background:#1a1526; color:#fff; font-size:12px; font-weight:500; line-height:1.45; padding:8px 10px; border-radius:8px; box-shadow:0 8px 24px rgba(26,21,38,.25); opacity:0; pointer-events:none; transition:opacity .12s; z-index:20; white-space:normal; text-align:left; }
    .hlp:hover::after, .hlp:focus::after { opacity:1; }
    .cf-save { position:sticky; bottom:12px; display:flex; align-items:center; gap:10px; margin-top:14px; padding:10px 12px 10px 16px; background:#fff; border:1px solid var(--line); border-radius:12px; box-shadow:0 8px 28px rgba(26,21,38,.10); }
    .cf-save > span { margin-right:auto; font-size:12.5px; font-weight:600; color:#16794a; display:flex; align-items:center; gap:6px; }
    .cf-save.dirty > span { color:#b45309; }
    .cf-save.dirty > span i { font-size:8px; }
    .cf-save .btn[disabled] { opacity:.5; cursor:default; }
    @media(max-width:860px){
      .cf { grid-template-columns:1fr; }
      .cf-nav { position:static; flex-direction:row; overflow-x:auto; }
      .cf-nav button { flex:none; }
      .cf-row { grid-template-columns:1fr; gap:6px; padding:12px 16px; }
      .cf-tg, .cf-card header { padding-left:16px; padding-right:16px; }
      .hlp::after { left:0; transform:none; }
    }
    .cfgtxt2 { background:#faf9fc; border:1px solid var(--line); border-radius:8px; padding:8px 10px; font-family:'Consolas','SFMono-Regular',monospace; font-size:11px; white-space:pre-wrap; word-break:break-all; margin:0 0 10px; }
  `],
})
export class AcsConfig implements OnInit, OnDestroy {
  private api = inject(NocApi);
  private notify = inject(NocNotify);
  cfg: any = { acs_public_url: '', acs_url: '', write_enabled: false, inform_interval_seconds: 900, task_ttl_seconds: 86400, snapshot_horas: 6 };
  msg = signal(''); pushMsg = signal(''); contrato = '';
  devices = signal<any[]>([]);
  asignar: any = {};
  q = '';
  tab = signal<'panel' | 'config'>('panel');
  sel = signal<number | null>(null);
  wifiNombre = ''; wifiClave = '';
  tareas = signal<any[]>([]);
  hosts = signal<any[]>([]);
  hostsOpen = signal(false);
  /** Pestana abierta en la ficha del router: todo en su lugar, sin bajar con scroll. */
  rxTab = signal<'wifi' | 'equipos' | 'diag' | 'seguridad' | 'actividad' | 'datos'>('wifi');
  /** Ordenes que todavia no termino el router (para el numerito de Actividad). */
  pendientes(): number { return this.tareas().filter((t: any) => t?.status === 'PENDING' || t?.status === 'SENT').length; }
  masOpen = signal(false);
  /** Si al abrir la ficha el router no vino al instante: por que y cuando llega (aviso dentro de la ficha). */
  vivoAviso = signal<string | null>(null);
  verTodo = signal(false);
  /** Banda que se edita en el dialogo de nombre/clave (null = las dos). */
  editBanda: string | null = null;

  /** Redes a mostrar: por banda si el router las da; si no, la unica que se conoce. */
  redes(d: any): any[] {
    const b = this.bandas();
    if (b.length > 1 || (b.length === 1 && b[0].banda)) return b;
    return [{ banda: null, ssid: d?.ssid, canal: d?.wifiChannel, autoCanal: null }];
  }
  abrirNombre(banda: string | null) {
    const d = this.selDevice(); this.editBanda = banda;
    const r = this.redes(d).find((x) => x.banda === banda) || this.redes(d)[0];
    this.wifiNombre = (r && r.ssid) || d?.ssid || ''; this.wifiEdit.set('nombre');
  }
  abrirClave(banda: string | null) { this.editBanda = banda; this.wifiClave = ''; this.wifiEdit.set('clave'); }
  ifaceTxt(v: any): string {
    const s = String(v || '').trim();
    if (!s) return '—';
    if (/^2\.4/i.test(s)) return 'WiFi 2,4 GHz';
    if (/^5/i.test(s)) return 'WiFi 5 GHz';
    if (/802\.11/.test(s)) return 'WiFi';
    if (/ethernet/i.test(s)) return 'Cable';
    return s;
  }
  wifiEdit = signal<'nombre' | 'clave' | 'canal' | 'contrato' | 'reiniciar' | 'radio' | 'web' | null>(null);
  unif = signal<any | null>(null);
  diagHost = '';
  diag = signal<Record<string, any>>({});
  readonly diagTipos = [
    { k: 'ping', t: 'Ping', i: 'pi-chart-line', ayuda: 'El router hace 10 pings al destino' },
    { k: 'traza', t: 'Traceroute', i: 'pi-share-alt', ayuda: 'Por dónde pasa el tráfico del router hasta el destino' },
    { k: 'bajada', t: 'Velocidad bajada', i: 'pi-download', ayuda: 'El router baja un archivo del servidor del NOC' },
    { k: 'subida', t: 'Velocidad subida', i: 'pi-upload', ayuda: 'El router sube un archivo al servidor del NOC' },
    { k: 'vecinos', t: 'Redes vecinas', i: 'pi-wifi', ayuda: 'Las redes WiFi que el router ve alrededor y en qué canal' },
  ];
  diagLista(): any[] {
    const d = this.diag();
    return this.diagTipos.map((x) => x.k).filter((k) => d[k]).map((k) => {
      const e = d[k]; let res: any = null;
      try { res = typeof e.resultado === 'string' ? JSON.parse(e.resultado) : e.resultado; } catch { res = null; }
      return { tipo: k, estado: e.estado, error: e.error, fecha: e.fecha, res };
    });
  }
  /** tipo -> {estado, error, fecha, res} para pintar cada tarjeta en su lugar. */
  /** El router acepta canal/ancho/potencia por TR-069 pero no los aplica (ej. TP-Link EC225). */
  radioNA(d: any): boolean { return (this.redes(d) || []).some((b: any) => b?.radioNoAplica); }
  diagMap(): Record<string, any> {
    const m: Record<string, any> = {};
    for (const r of this.diagLista()) m[r.tipo] = r;
    return m;
  }
  /** El error del router en palabras. El texto tecnico queda en el tooltip. */
  diagErrorTxt(e: string | null | undefined): string {
    const t = String(e || '');
    if (/9006|Invalid parameter type/i.test(t)) return 'El router no aceptó los datos de la prueba. Actualiza el NOC y vuelve a probar.';
    if (/9005|Invalid parameter name/i.test(t)) return 'Este router no tiene esta prueba.';
    if (/9001|Request denied/i.test(t)) return 'El router rechazó la prueba.';
    if (/CannotResolveHostName/i.test(t)) return 'El router no encontró el destino. Revisa el nombre o usa una IP.';
    if (/NoRouteToHost|MaxHopCountExceeded/i.test(t)) return 'No hay camino hasta el destino.';
    if (/Timeout|no termin/i.test(t)) return 'El router no terminó la prueba a tiempo. Vuelve a intentar.';
    if (/InitConnectionFailed|NoResponse|TransferFailed/i.test(t)) return 'El router no pudo conectarse al servidor del NOC.';
    return t.replace(/\[\d+\]\s*/g, '').trim() || 'El router no pudo hacer la prueba.';
  }
  calidadPing(ms: any): { t: string; c: string } {
    const v = Number(ms);
    if (!isFinite(v) || ms == null) return { t: 'Sin dato', c: '' };
    if (v < 40) return { t: 'Excelente', c: 'ok' };
    if (v < 90) return { t: 'Buena', c: 'ok' };
    if (v < 160) return { t: 'Regular', c: 'med' };
    return { t: 'Lenta', c: 'bad' };
  }
  perdida(x: any): number {
    const ok = Number(x?.ok) || 0, f = Number(x?.fallidos) || 0;
    return ok + f > 0 ? Math.round((f * 100) / (ok + f)) : 0;
  }
  redesOrden(r: any[]): any[] {
    return [...(r || [])].sort((a, b) => (Number(b?.senal) || -200) - (Number(a?.senal) || -200));
  }
  canalesTop(r: any[]): { canal: string; n: number }[] {
    const c = new Map<string, number>();
    for (const n of r || []) if (n?.canal) c.set(String(n.canal), (c.get(String(n.canal)) || 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([canal, n]) => ({ canal, n }));
  }
  senalPct(dbm: any): number {
    const v = Number(dbm);
    if (!isFinite(v) || dbm == null) return 5;
    return Math.max(5, Math.min(100, Math.round(((v + 95) / 60) * 100)));
  }
  senalCls(dbm: any): string {
    const v = Number(dbm);
    return !isFinite(v) ? '' : v >= -60 ? 'ok' : v >= -75 ? 'med' : 'bad';
  }
  diagCorriendo(): boolean { return Object.values(this.diag()).some((e: any) => e?.estado === 'corriendo'); }
  diagNombre(k: string): string { return this.diagTipos.find((x) => x.k === k)?.t || k; }
  ponerClaveAdmin(d: any) {
    if (!d?.contrato) return;
    this.api.acsClaveAdmin(d.contrato).subscribe({
      next: () => { this.ocultarClave('ADMIN'); this.notify.ok('Clave de administración encolada: cuando el router la confirme, sale aquí.'); this.loadTareas(d.contrato); },
      error: (e: any) => this.notify.error(e?.message || 'No se pudo poner la clave de administración.'),
    });
  }
  loadDiag(contrato: string) { this.api.acsDiagEstado(contrato).subscribe({ next: (r) => this.diag.set(r || {}), error: () => {} }); }
  lanzarDiag(d: any, tipo: string) {
    if (!d?.contrato) return;
    const host = (tipo === 'ping' || tipo === 'traza') ? (this.diagHost.trim() || undefined) : undefined;
    this.api.acsDiag(d.contrato, tipo, host).subscribe({
      next: () => { this.diag.set({ ...this.diag(), [tipo]: { estado: 'corriendo' } }); this.notify.ok(this.diagNombre(tipo) + ': el router la corre y en unos segundos sale el resultado.'); this.loadTareas(d.contrato); },
      error: (e: any) => this.notify.error(e?.message || 'No se pudo lanzar la prueba.'),
    });
  }
  unifEnviando = signal(false);
  claveVis = signal<Record<string, string>>({});
  claveCargando = signal(false);
  webPuerto = 80;
  webRes = signal<any | null>(null);
  webAbriendo = signal(false);

  /** null si la clave sirve; si no, el motivo. Igual que valida el NOC. */
  claveInvalida(v: string, d?: any): string | null {
    if (v.length < 8) return 'Mínimo 8 caracteres.';
    if (v.length > 63) return 'Máximo 63 caracteres.';
    if (!/^[\x21-\x7E][\x20-\x7E]*[\x21-\x7E]$/.test(v)) return 'Tiene ñ, tildes u otro carácter que el router no acepta, o un espacio al inicio/final.';
    if (this.esHuawei(d) && !(this.tiene(v, 'may') && this.tiene(v, 'min') && this.tiene(v, 'num') && this.tiene(v, 'sim')))
      return 'Huawei pide al menos una MAYÚSCULA, una minúscula, un número y un símbolo.';
    return null;
  }
  esHuawei(d: any): boolean { return String(d?.manufacturer || '').toLowerCase().includes('huawei'); }
  tiene(v: string, t: 'may' | 'min' | 'num' | 'sim'): boolean {
    const x = v || '';
    return t === 'may' ? /[A-Z]/.test(x) : t === 'min' ? /[a-z]/.test(x) : t === 'num' ? /[0-9]/.test(x) : /[^A-Za-z0-9]/.test(x);
  }

  verClave(d: any, banda: string, intento = 0) {
    if (!d?.contrato) return;
    this.claveCargando.set(true);
    this.api.acsWifiClaveVer(d.contrato).subscribe({
      next: (r: any) => {
        this.claveCargando.set(false);
        // Si la banda pedida no esta, sirve la de la otra banda (suele ser la misma clave).
        // La de administracion NUNCA se usa como clave WiFi, ni al reves.
        const wifi = Object.keys(r || {}).filter((k) => k !== 'ADMIN' && !k.startsWith('_'));
        const c = banda === 'ADMIN' ? r?.ADMIN?.clave : (r?.[banda]?.clave || (wifi.length ? r[wifi[0]]?.clave : null));
        if (!c) {
          if (banda === 'ADMIN') { this.notify.error('Todavía no se puso una clave de administración desde el NOC. Usa "Poner nueva".'); return; }
          if (r?._estado?.leyendo && intento < 2) {
            // Le pedimos al router que mande su WiFi completo; si entrega la clave, queda guardada.
            if (intento === 0) this.notify.ok('Le estoy pidiendo la clave al router. Espera unos segundos…', 'Leyendo el router');
            setTimeout(() => this.verClave(d, banda, intento + 1), 20000);
            return;
          }
          this.notify.error('Este router no entrega la clave por TR-069 (muchos TP-Link la ocultan). '
            + 'Cámbiala desde aquí con "Clave" y queda guardada para verla siempre, o entra por "Más → Abrir web del router".',
            'El router no muestra la clave');
          return;
        }
        if (intento > 0) this.notify.close();
        this.claveVis.set({ ...this.claveVis(), [banda]: c });
      },
      error: (e: any) => { this.claveCargando.set(false); this.notify.error(e?.message || 'No se pudo leer la clave.'); },
    });
  }
  ocultarClave(banda: string) { const v = { ...this.claveVis() }; delete v[banda]; this.claveVis.set(v); }

  loadUnificar(contrato: string) { this.api.acsWifiUnificar(contrato).subscribe({ next: (r) => this.unif.set(r), error: () => this.unif.set(null) }); }
  cambiarUnificar(d: any, activo: boolean) {
    if (!d?.contrato) return;
    this.unifEnviando.set(true);
    this.api.acsWifiUnificarSet(d.contrato, activo).subscribe({
      next: () => { this.unifEnviando.set(false); this.unif.set({ ...(this.unif() || {}), activo }); this.notify.ok(activo ? 'Unificar redes encolado.' : 'Separar redes encolado.'); this.loadTareas(d.contrato); },
      error: (e: any) => { this.unifEnviando.set(false); this.notify.error(e?.message || 'No se pudo encolar.'); this.loadUnificar(d.contrato); },
    });
  }

  abrirWeb(d: any) {
    if (!d?.contrato) return;
    this.webAbriendo.set(true);
    this.api.acsAbrirWeb(d.contrato, this.webPuerto).subscribe({
      next: (r: any) => { this.webAbriendo.set(false); this.webRes.set(r); if (r?.url) window.open(r.url, '_blank', 'noopener'); },
      error: (e: any) => { this.webAbriendo.set(false); this.notify.error(e?.message || 'No se pudo abrir la web del router.'); },
    });
  }
  radioB: any = null; radioAncho: string | null = null; radioPot: string | null = null;
  abrirRadio(b: any) { this.radioB = b; this.radioAncho = b.ancho || null; this.radioPot = b.potencia || null; this.wifiEdit.set('radio'); }
  guardarRadio(d: any) {
    const b = this.radioB; if (!b) return;
    const width = this.radioAncho && this.radioAncho !== b.ancho ? this.radioAncho : null;
    const power = this.radioPot && this.radioPot !== b.potencia ? Number(this.radioPot) : null;
    if (!width && power == null) { this.wifiEdit.set(null); return; }
    this.api.acsWifiRadio(d.contrato, { band: b.banda, width, power }).subscribe({
      next: () => { this.notify.ok('Cambio enviado al router.', this.bandaTxt(b.banda)); this.wifiEdit.set(null); if (d.contrato) this.loadTareas(d.contrato); },
      error: (e: any) => this.notify.error(e?.error?.mensaje || e?.message || 'No se pudo enviar.'),
    });
  }
  /** "80MHz" / "80M" -> "80 MHz"; "Auto" -> "Automático". */
  anchoTxt(v: any): string {
    const s = String(v || '').trim();
    if (!s) return '—';
    if (/^auto$/i.test(s)) return 'Automático';
    const m = s.match(/^(\d+(?:\/\d+)?)\s*M(?:Hz)?$/i);
    return m ? m[1] + ' MHz' : s;
  }
  /** Potencia como en el router: Baja / Media / Alta segun los niveles que acepta. */
  potTxt(v: any, opciones?: string[]): string {
    const n = Number(v);
    if (isNaN(n)) return String(v || '—');
    if (n < 0) return 'Automática';
    const ops = (opciones || []).map(Number).filter((x) => !isNaN(x) && x >= 0).sort((a, b) => a - b);
    if (ops.length === 3) return (n === ops[0] ? 'Baja' : n === ops[1] ? 'Media' : n === ops[2] ? 'Alta' : n + ' %') + ' (' + n + ' %)';
    if (ops.length === 2) return (n === ops[0] ? 'Baja' : n === ops[1] ? 'Alta' : n + ' %') + ' (' + n + ' %)';
    return n >= 90 ? 'Alta (' + n + ' %)' : n >= 45 ? 'Media (' + n + ' %)' : 'Baja (' + n + ' %)';
  }
  nuevoContrato = '';
  wifiCanal: number = 1;
  wifiBanda = '2.4GHz';
  bandas = signal<any[]>([]);
  bandaTxt(b: any): string { return b === '5GHz' ? '5 GHz' : b === '2.4GHz' ? '2,4 GHz' : b === '6GHz' ? '6 GHz' : 'WiFi'; }
  bandasDisponibles(): string[] {
    const bs = this.bandas().map((x) => x.banda).filter((x) => x === '2.4GHz' || x === '5GHz');
    return bs.length ? Array.from(new Set(bs)) : ['2.4GHz', '5GHz'];
  }
  abrirCanal(banda?: string | null) {
    this.wifiBanda = banda && this.bandasDisponibles().includes(banda) ? banda : this.bandasDisponibles()[0];
    const actual = Number(this.bandas().find((x) => x.banda === this.wifiBanda)?.canal);
    this.wifiCanal = actual > 0 ? actual : (this.wifiBanda === '5GHz' ? 36 : 1);
    this.wifiEdit.set('canal');
  }
  /** "Huawei Technologies Co., Ltd." -> "Huawei" (nombre corto de la marca). */
  marca(m: any): string {
    const s = String(m || '').trim();
    if (!s) return 'Router';
    const l = s.toLowerCase();
    for (const [k, v] of [['huawei', 'Huawei'], ['tp-link', 'TP-Link'], ['tplink', 'TP-Link'], ['mercusys', 'Mercusys'], ['zte', 'ZTE'], ['fiberhome', 'FiberHome'], ['nokia', 'Nokia'], ['cudy', 'Cudy'], ['zyxel', 'Zyxel'], ['v-sol', 'V-SOL'], ['vsol', 'V-SOL'], ['c-data', 'C-Data'], ['cdata', 'C-Data']] as [string, string][])
      if (l.includes(k)) return v;
    return s.replace(/\s*(technologies|technology|co\.?,?|ltd\.?|inc\.?|corp\.?)\b.*$/i, '').trim() || s;
  }
  /** "3.16.0 0.9.1 v6055.0 Build 210107 Rel.25449n" -> "3.16.0 · 210107" */
  fwCorto(v: any): string {
    const s = String(v || '').trim();
    if (!s) return '—';
    const ver = (s.match(/\d+\.\d+\.\d+(?:\.\d+)?/) || [s.split(/\s+/)[0]])[0];
    const b = s.match(/Build\s*(\d{6,8})/i);
    return b ? ver + ' · ' + b[1] : ver;
  }

  /** Hay una lectura del router en curso (ficha o conectados). */
  leyendo(): boolean {
    return (this.tareas() || []).some((t: any) => (t.taskType === 'GET_SUPPORT' || t.taskType === 'GET_HOSTS')
      && ['PENDING', 'SENT'].includes(String(t.status || '').toUpperCase()));
  }
  hostsVacioTxt(d: any): string {
    const pend = (this.tareas() || []).some((t: any) => t.taskType === 'GET_HOSTS' && ['PENDING', 'SENT'].includes(String(t.status || '').toUpperCase()));
    if (pend) return 'Leyendo los conectados del router…';
    if (d?.hostsAt) return 'No hay equipos conectados en este momento (leído ' + this.rel(d.hostsAt) + ').';
    return 'Todavía no se leyeron los conectados de este router.';
  }
  loadBandas(contrato: string) {
    this.api.acsWifiBandas(contrato).subscribe({ next: (r) => this.bandas.set(r || []), error: () => this.bandas.set([]) });
    this.api.acsPuertos(contrato).subscribe({ next: (r) => this.puertos.set(r || null), error: () => this.puertos.set(null) });
  }
  /** WAN, internet y LAN con cable (cabecera de la ficha del router). */
  puertos = signal<any | null>(null);
  velTxt(mbps: any): string { const n = Number(mbps); return !n ? '' : n >= 1000 ? (n / 1000) + ' Gbps' : n + ' Mbps'; }
  canales24 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
  canales5 = [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 149, 153, 157, 161, 165];
  private openSet = new Set<number>();
  private timer: any = null;

  ngOnInit() { this.load(); this.loadDevices(); this.timer = setInterval(() => this.tick(), 8000); }
  /**
   * Cada 8 s. Nada de esto le pregunta a los routers: lee lo que el NOC ya tiene guardado.
   * - Con la ficha abierta: sus tareas, redes y conectados (para ver el resultado en vivo).
   * - La lista de routers: cada 30 s (no cada 8), y nada si la pestaña está oculta.
   */
  private vueltas = 0;
  private tick() {
    if (typeof document !== 'undefined' && document.hidden) return;
    const d = this.selDevice();
    if (d && d.contrato) { this.loadTareas(d.contrato); this.loadBandas(d.contrato); if (this.hostsOpen()) this.loadHosts(d.contrato); if (this.diagCorriendo()) this.loadDiag(d.contrato); }
    if (++this.vueltas % 4 === 0) this.loadDevices();
  }
  loadTareas(contrato: string) { this.api.acsTareas(contrato).subscribe({ next: (t) => this.tareas.set(t || []), error: () => {} }); }
  toggleHosts(d: any) { const o = !this.hostsOpen(); this.hostsOpen.set(o); if (o && d.contrato) { this.loadHosts(d.contrato); this.leerHosts(d); } }
  loadHosts(contrato: string) { this.api.acsHosts(contrato).subscribe({ next: (r) => { try { this.hosts.set(r && r.hostsJson ? JSON.parse(r.hostsJson) : []); } catch { this.hosts.set([]); } }, error: () => this.hosts.set([]) }); }
  leerHosts(d: any) { this.api.acsLeerHosts(d.contrato).subscribe({ next: () => { if (d.contrato) this.loadTareas(d.contrato); }, error: () => {} }); }
  ngOnDestroy() { if (this.timer) { clearInterval(this.timer); this.timer = null; } }

  @HostListener('document:keydown.escape') onEsc() { if (this.sel() !== null) this.closeModal(); }

  readonly cfgSecciones = [
    { id: 'conexion', txt: 'Conexión', icon: 'pi-link' },
    { id: 'routers', txt: 'Routers', icon: 'pi-sliders-h' },
    { id: 'llamada', txt: 'Llamada al instante', icon: 'pi-bolt' },
    { id: 'permisos', txt: 'Permisos', icon: 'pi-lock' },
    { id: 'empujar', txt: 'Empujar a un router', icon: 'pi-send' },
    { id: 'depurar', txt: 'Depuración', icon: 'pi-search' },
  ];
  cfgSec = signal('conexion');
  private cfgOrig = '';
  cfgSucio(): boolean { return JSON.stringify(this.cfg) !== this.cfgOrig; }
  private ponerCfg(c: any) {
    this.cfg = c || {};
    this.cfgOrig = JSON.stringify(this.cfg);
    if (this.cfg.correlacion_ip_debil) this.cfg.correlacion_ip_debil = false;
  }

  load() { this.api.acsConfig().subscribe((c) => { this.ponerCfg(c); this.verClaveAcs.set(false); }); }

  // ---- ver la clave ACS (la pide al NOC solo si hay una guardada; queda en el log quién la vio) ----
  verClaveAcs = signal(false);
  cargandoClaveAcs = signal(false);
  alternarClaveAcs() {
    if (this.verClaveAcs()) { this.verClaveAcs.set(false); return; }
    const tapada = this.cfg.auth_password === '********' || this.cfg.auth_password === '••••••••';
    if (this.cfg.auth_password_configurada && tapada) {
      this.cargandoClaveAcs.set(true);
      this.api.acsVerClave().subscribe({
        next: (r) => {
          this.cargandoClaveAcs.set(false);
          this.cfg.auth_password = r?.clave || '';
          this.cfgOrig = JSON.stringify(this.cfg);   // ver la clave no es un cambio sin guardar
          this.verClaveAcs.set(true);
        },
        error: (e: any) => { this.cargandoClaveAcs.set(false); this.notify.error(e?.message || 'No se pudo leer la clave.'); },
      });
    } else this.verClaveAcs.set(true);
  }
  loadDevices() { this.api.acsDevices().subscribe((d) => this.devices.set(d || [])); }

  save() {
    this.api.acsSaveConfig(this.cfg).subscribe({
      next: (c) => { this.ponerCfg(c); this.msg.set('Guardado'); setTimeout(() => this.msg.set(''), 2500); this.notify.ok('Configuración del ACS guardada.'); },
      error: (e: any) => this.notify.error(e?.message || 'No se pudo guardar la configuración del ACS.'),
    });
  }
  push() {
    if (!this.contrato.trim()) { this.pushMsg.set('Escribe el contrato del cliente.'); return; }
    this.api.acsPushMgmt(this.contrato.trim(), {}).subscribe({
      next: () => this.pushMsg.set('Config encolada para el router'),
      error: (e: any) => this.pushMsg.set((e?.error?.mensaje || 'No se pudo encolar')),
    });
  }
  abrirContrato(d: any) { this.nuevoContrato = d.contrato || ''; this.wifiEdit.set('contrato'); }
  guardarContrato(d: any, quitar: boolean) {
    const c = quitar ? '' : (this.nuevoContrato || '').trim();
    if (!quitar && !c) { this.notify.error('Escribe el contrato.'); return; }
    this.api.acsAsignarContrato(d.id, c).subscribe({
      next: (r: any) => {
        const lib = r && r.liberados ? ` (${r.liberados} router(s) que lo tenían quedaron sin contrato)` : '';
        this.notify.ok((quitar ? 'Contrato quitado.' : 'Contrato cambiado.') + lib);
        this.wifiEdit.set(null); this.tareas.set([]); this.loadDevices();
        if (c) this.loadTareas(c);
      },
      error: (e: any) => this.notify.error(e?.error?.mensaje || 'No se pudo cambiar el contrato.'),
    });
  }
  asignarContrato(d: any) {
    const c = (this.asignar[d.id] || '').trim();
    if (!c) return;
    this.api.acsAsignarContrato(d.id, c).subscribe({
      next: () => { this.notify.ok('Contrato asignado.'); this.asignar[d.id] = ''; this.loadDevices(); },
      error: (e: any) => this.notify.error(e?.error?.mensaje || 'No se pudo asignar el contrato.'),
    });
  }

  refresh(d: any) { this.api.acsRefresh(d.contrato).subscribe({ next: () => this.notify.ok('Refrescar encolado.'), error: (e: any) => this.notify.error(e?.message || 'No se pudo encolar.') }); }
  reboot(d: any) {
    this.wifiEdit.set(null);
    this.api.acsReboot(d.contrato).subscribe({
      next: () => { this.notify.ok('Reinicio enviado al router.', 'Reiniciando'); if (d.contrato) this.loadTareas(d.contrato); },
      error: (e: any) => this.notify.error(e?.message || 'No se pudo enviar el reinicio.'),
    });
  }

  /** Estado del ultimo reinicio (barra de color dentro de la ficha). */
  reinicio(d: any): { cls: string; icon: string; titulo: string; txt: string } | null {
    const t = (this.tareas() || []).filter((x: any) => x.taskType === 'REBOOT')
      .sort((a: any, b: any) => this.tms(b.createdAt) - this.tms(a.createdAt))[0];
    if (!t) return null;
    const ahora = Date.now(), creada = this.tms(t.createdAt);
    if (ahora - creada > 15 * 60000) return null;
    const st = String(t.status || '').toUpperCase();
    if (st === 'PENDING' || st === 'SENT')
      return { cls: 'wait', icon: 'pi-clock', titulo: 'Reinicio enviado', txt: 'Esperando que el router lo reciba…' };
    if (st === 'ERROR' || st === 'EXPIRED')
      return { cls: 'err', icon: 'pi-exclamation-triangle', titulo: 'No se pudo reiniciar', txt: t.errorMessage || 'El router no recibió la orden.' };
    const fin = this.tms(t.completedAt) || creada, boot = this.tms(d?.lastBootAt);
    if (boot && boot >= fin - 5000) {
      return ahora - boot < 3 * 60000
        ? { cls: 'ok', icon: 'pi-check-circle', titulo: 'Router reiniciado', txt: 'Volvió a conectarse ' + this.rel(d.lastBootAt) + '.' }
        : null;
    }
    const seg = Math.max(0, Math.round((ahora - fin) / 1000));
    if (seg > 300) return { cls: 'err', icon: 'pi-exclamation-triangle', titulo: 'El router no volvió', txt: 'Pasaron más de 5 min desde el reinicio: revisar energía o fibra.' };
    return { cls: 'run', icon: 'pi-spin pi-spinner', titulo: 'Reiniciando el router…', txt: 'Vuelve en 1 a 2 minutos (' + seg + ' s). El cliente está sin internet mientras tanto.' };
  }

  /** Nivel de señal 1-4 (dBm negativos o porcentaje). 0 = sin dato. */
  senalNivel(v: any): number {
    const n = Number(String(v ?? '').trim());
    if (v == null || String(v).trim() === '' || isNaN(n) || n === 0) return 0;
    if (n < 0) return n >= -55 ? 4 : n >= -67 ? 3 : n >= -75 ? 2 : 1;
    return n >= 70 ? 4 : n >= 50 ? 3 : n >= 30 ? 2 : 1;
  }
  senalTxt(v: any): string {
    const n = Number(String(v ?? '').trim()), nv = this.senalNivel(v);
    const pal = ['', 'Mala', 'Regular', 'Buena', 'Excelente'][nv];
    return (n < 0 ? n + ' dBm' : n + ' %') + ' · ' + pal;
  }
  connreq(d: any) {
    this.api.acsConnReq(d.contrato).subscribe({
      next: (r: any) => {
        const txt = (r && r.mensaje) || 'Connection Request enviado.';
        if (r && r.contacted === false) { this.vivoAviso.set(txt); this.notify.error(txt, 'El router no contestó'); } else { this.vivoAviso.set(null); this.notify.ok(txt, 'Router contactado'); }
        if (d.contrato) setTimeout(() => this.loadTareas(d.contrato), 4000);
      },
      error: (e: any) => this.notify.error(e?.message || 'No se pudo enviar.'),
    });
  }

  // --- Explorador de parámetros (auto-descubrimiento multimarca) ---
  arbolOpen = signal(false);
  arbolNames = signal<string[]>([]);
  arbolMapaTxt = signal('');
  arbolModeloTxt = signal('');
  arbolContrato = signal('');
  arbolQ = '';
  abrirArbol(d: any) { this.arbolContrato.set(d.contrato); this.arbolOpen.set(true); this.arbolQ = ''; this.recargarArbol(); }
  recargarArbol() {
    const c = this.arbolContrato(); if (!c) return;
    this.api.acsArbol(c).subscribe({
      next: (r: any) => {
        this.arbolModeloTxt.set(r?.modelo || '');
        let names: string[] = [];
        try { names = r?.namesJson ? JSON.parse(r.namesJson) : []; } catch { names = []; }
        this.arbolNames.set(names);
        let mapa = '';
        try { mapa = r?.mapa ? JSON.stringify(JSON.parse(r.mapa), null, 2) : ''; } catch { mapa = r?.mapa || ''; }
        this.arbolMapaTxt.set(mapa);
      },
      error: () => {},
    });
  }
  explorarActual() {
    const c = this.arbolContrato(); if (!c) return;
    this.api.acsDescubrir(c).subscribe({
      next: () => this.notify.ok('Explorando el router… esperá unos segundos y tocá Recargar.'),
      error: (e: any) => this.notify.error(e?.message || 'No se pudo explorar.'),
    });
  }
  arbolFiltradas(): string[] {
    const q = this.arbolQ.trim().toLowerCase();
    const arr = this.arbolNames();
    return q ? arr.filter((n) => n.toLowerCase().includes(q)) : arr;
  }

  // --- Eliminar router del ACS (cambio de equipo del cliente) ---
  borrarDev = signal<any | null>(null);
  pedirEliminar(d: any) { this.borrarDev.set(d); }
  confirmarEliminar() {
    const d = this.borrarDev(); if (!d) return;
    this.api.acsDeleteDevice(d.id).subscribe({
      next: () => { this.notify.ok('Router eliminado del ACS.'); this.borrarDev.set(null); this.closeModal(); this.loadDevices(); },
      error: (e: any) => this.notify.error(e?.message || 'No se pudo eliminar.'),
    });
  }
  optimizar(d: any) { this.api.acsWifiOptimizar(d.contrato).subscribe({ next: () => { this.notify.ok('Optimización WiFi encolada: canal automático + potencia máxima.'); if (d.contrato) this.loadTareas(d.contrato); }, error: (e: any) => this.notify.error(e?.message || 'No se pudo encolar.') }); }
  taskName(t: any): string { const m: any = { SET_WIFI_RADIO:'Ancho y potencia WiFi', DISCOVER_DHCP:'Buscar lista de equipos (DHCP)', REBOOT:'Reiniciar', GET_PARAMETERS:'Refrescar', SET_WIFI_NAME:'Cambiar nombre WiFi', SET_WIFI_PASSWORD:'Cambiar clave WiFi', PUSH_MGMT:'Empujar config', OPTIMIZE_WIFI:'Optimizar WiFi', GET_HOSTS:'Leer conectados', DISCOVER:'Explorar parámetros', SET_WIFI_CHANNEL:'Cambiar canal WiFi', GET_SUPPORT:'Leer ficha del router', SET_CONNREQ:'Clave de contacto del NOC', SET_INFORM:'Reporte cada 5 min', SET_WIFI_UNIFICAR:'Unificar / separar redes WiFi', SET_DIAG:'Lanzar prueba en el router', GET_DIAG:'Leer resultado de la prueba', SET_ADMIN_PASS:'Clave de administración' }; return m[t?.taskType] || t?.taskType || '—'; }
  taskLabel(s: any): string { const m: any = { PENDING:'pendiente', SENT:'enviado', DONE:'hecho', ERROR:'error', EXPIRED:'expirado' }; return m[String(s||'').toUpperCase()] || String(s||'—').toLowerCase(); }
  taskCls(s: any): string { const v = String(s||'').toUpperCase(); const k = v==='DONE'?'ok':v==='ERROR'?'err':v==='SENT'?'snt':v==='EXPIRED'?'exp':'pend'; return 'tst ' + k; }
  wifiNom(d: any) { const v = this.wifiNombre.trim(); if (!v) return; this.api.acsWifiNombre(d.contrato, v, this.editBanda || undefined).subscribe({ next: () => { this.notify.ok('Cambio de nombre WiFi encolado.'); this.wifiEdit.set(null); this.loadDevices(); if (d.contrato) this.loadTareas(d.contrato); }, error: (e: any) => this.notify.error(e?.message || 'No se pudo encolar.') }); }
  wifiCanalGuardar(d: any) {
    const c = Number(this.wifiCanal);
    if (!c) { this.notify.error('Elige un canal.'); return; }
    this.api.acsWifiCanal(d.contrato, c, this.wifiBanda).subscribe({
      next: () => { this.notify.ok('Cambio de canal WiFi encolado (y canal autom\u00e1tico apagado).'); this.wifiEdit.set(null); this.loadDevices(); if (d.contrato) this.loadTareas(d.contrato); },
      error: (e: any) => this.notify.error(e?.message || 'No se pudo encolar.') });
  }

  wifiPass(d: any) { const v = this.wifiClave; const mal = this.claveInvalida(v, d); if (mal) { this.notify.error(mal); return; } this.ocultarClave(this.editBanda || ''); this.claveVis.set({}); this.api.acsWifiClave(d.contrato, v, this.editBanda || undefined).subscribe({ next: () => { this.notify.ok('Cambio de clave WiFi encolado.'); this.wifiClave = ''; this.wifiEdit.set(null); this.loadDevices(); if (d.contrato) this.loadTareas(d.contrato); }, error: (e: any) => this.notify.error(e?.message || 'No se pudo encolar.') }); }

  // --- modal ---
  openModal(d: any) {
    this.vivoAviso.set(null);
    this.bandas.set([]); this.puertos.set(null); if (d.contrato) this.loadBandas(d.contrato);
    this.unif.set(null); this.claveVis.set({}); this.webRes.set(null); if (d.contrato) this.loadUnificar(d.contrato);
    this.diag.set({}); if (d.contrato) this.loadDiag(d.contrato);
    // Abrir la ficha = leer el router en vivo (ficha completa + conectados) y llamarlo ya.
    if (d.contrato) this.api.acsEnVivo(d.contrato).subscribe({
      next: (r: any) => { this.vivoAviso.set(r && r.contacted === false ? (r.mensaje || 'Los datos llegan en su próximo reporte.') : null); this.loadTareas(d.contrato); },
      error: () => {},
    }); this.sel.set(d.id); this.wifiNombre = d.ssid || ''; this.wifiClave = ''; this.tareas.set([]); this.hosts.set([]); this.hostsOpen.set(true); this.masOpen.set(false); this.verTodo.set(false); this.wifiEdit.set(null); this.rxTab.set('wifi'); if (d.contrato) { this.loadTareas(d.contrato); this.loadHosts(d.contrato); } }
  closeModal() { this.sel.set(null); }
  selDevice(): any { const id = this.sel(); if (id == null) return null; return this.devices().find((d) => d.id === id) || null; }

  // --- bandeja ---
  /** Filtro de las tarjetas de arriba (Routers / En línea / Sin contrato / Llamada al instante). */
  filtro = signal<'todos' | 'online' | 'sin' | 'llamada'>('todos');
  setFiltro(f: 'online' | 'sin' | 'llamada') { this.filtro.set(this.filtro() === f ? 'todos' : f); this.pagina.set(0); }

  // ---- paginador ----
  pagina = signal(0);
  porPagina = signal(50);
  totalPaginas(): number { return Math.max(1, Math.ceil(this.filtered().length / this.porPagina())); }
  /** La página pedida, sin pasarse (si la lista se achica con el refresco en vivo). */
  paginaActual(): number { return Math.min(this.pagina(), this.totalPaginas() - 1); }
  desde(): number { return this.filtered().length ? this.paginaActual() * this.porPagina() : -1; }
  hasta(): number { return Math.min(this.filtered().length, (this.paginaActual() + 1) * this.porPagina()); }
  enPagina(): any[] { const i = this.paginaActual() * this.porPagina(); return this.filtered().slice(i, i + this.porPagina()); }
  /** Números a mostrar: primera, última y las vecinas de la actual (-1 = "…"). */
  numerosPagina(): number[] {
    const t = this.totalPaginas(), a = this.paginaActual(), out: number[] = [];
    for (let i = 0; i < t; i++) {
      if (i === 0 || i === t - 1 || Math.abs(i - a) <= 1) out.push(i);
      else if (out[out.length - 1] !== -1) out.push(-1);
    }
    return out;
  }
  filtroTxt(): string {
    return ({ todos: 'Todos', online: 'En línea', sin: 'Sin contrato', llamada: 'Llamada al instante' } as any)[this.filtro()];
  }
  nOffline(): number { return this.devices().length - this.nOnline(); }
  filtered(): any[] {
    const t = this.q.trim().toLowerCase();
    let list = this.devices();
    const f = this.filtro();
    if (f === 'online') list = list.filter((d) => this.dOnline(d));
    else if (f === 'sin') list = list.filter((d) => !d.contrato);
    else if (f === 'llamada') list = list.filter((d) => d.hasConnReq && !d.cgnat);
    if (!t) return list;
    return list.filter((d) => [d.manufacturer, d.modelName, d.serialNumber, d.contrato, d.cliente, d.centro, d.ipCliente, d.ipKlax, d.macAddress, d.dataModel, d.oltName, d.productClass]
      .some((v) => String(v == null ? '' : v).toLowerCase().includes(t)));
  }
  nOnline(): number { return this.devices().filter((d) => this.dOnline(d)).length; }
  nSinContrato(): number { return this.devices().filter((d) => !d.contrato).length; }
  nConnReq(): number { return this.devices().filter((d) => d.hasConnReq && !d.cgnat).length; }

  /**
   * En línea = se reportó en los últimos 30 min (el NOC les pone reporte cada 5 min; se toleran
   * varios perdidos y los que aún traen el intervalo de fábrica). Antes bastaba status='online', que nunca se apagaba: un router
   * sin reportar hace 37 días seguía saliendo "En línea".
   */
  dOnline(d: any): boolean {
    const t = this.tms(d?.lastInformAt);
    if (t > 0) return (Date.now() - t) < 30 * 60000;
    return String(d?.status || '').toLowerCase() === 'online';
  }
  private tms(v: any): number { if (!v) return 0; const t = new Date(v).getTime(); return isNaN(t) ? 0 : t; }
  rel(v: any): string {
    const t = this.tms(v); if (!t) return 'nunca';
    const s = Math.floor((Date.now() - t) / 1000);
    if (s < 60) return 'hace ' + s + 's';
    const m = Math.floor(s / 60); if (m < 60) return 'hace ' + m + 'm';
    const h = Math.floor(m / 60); if (h < 24) return 'hace ' + h + 'h';
    return 'hace ' + Math.floor(h / 24) + 'd';
  }
  abs(v: any): string {
    const t = this.tms(v); if (!t) return '—';
    const dt = new Date(t); const p = (n: number) => String(n).padStart(2, '0');
    return p(dt.getDate()) + '/' + p(dt.getMonth() + 1) + ' ' + p(dt.getHours()) + ':' + p(dt.getMinutes());
  }
  copiar(v: string) { navigator.clipboard?.writeText(v || ''); this.msg.set('Copiado'); setTimeout(() => this.msg.set(''), 1500); }
}
