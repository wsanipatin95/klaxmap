import { Component, ElementRef, OnDestroy, ViewChild, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NocApi } from '../services/noc-api';

/**
 * Pestañas MikroTik de la ficha de Equipos — ETAPA 1: SOLO LECTURA.
 *
 * Cada pestaña pide al NOC una lectura fija del router (todo es "print"); la pantalla
 * nunca manda comandos. El único "acto" es el ping de prueba, que tampoco cambia nada.
 */
type Chip = { k: string; t: string; n: number; tono?: 'ok' | 'mal' | 'warn' | 'gris' | 'kx' };

@Component({
  selector: 'app-mikrotik-panel',
  standalone: true,
  imports: [FormsModule],
  styles: [`
    :host{display:block}
    .mk-bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 16px;border-bottom:1px solid var(--border)}
    .mk-tt{display:flex;flex-direction:column;gap:2px;min-width:0}
    .mk-tt b{font-size:14.5px;display:flex;align-items:center;gap:8px}
    .mk-tt b i{color:var(--primary);font-size:14px}
    .mk-tt span{font-size:12px;color:var(--muted)}
    .mk-der{margin-left:auto;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
    .mk-leido{font-size:11.5px;color:var(--muted);display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
    .mk-leido .pt{width:7px;height:7px;border-radius:50%;background:var(--green)}
    .mk-leido.viejo .pt{background:var(--amber)}
    .mk-ro{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:700;color:#0b6b3a;background:#e7f6ec;border-radius:20px;padding:3px 10px;cursor:help;white-space:nowrap}
    .mk-btn{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--border);background:var(--panel);color:var(--text);border-radius:9px;padding:6px 12px;font:600 12px inherit;font-family:inherit;cursor:pointer;transition:background .12s,border-color .12s}
    .mk-btn:hover{border-color:#cfc6da;background:#faf8fc}
    .mk-btn.pri{background:var(--primary);border-color:var(--primary);color:#fff}
    .mk-btn.pri:hover{filter:brightness(1.08)}
    .mk-btn:disabled{opacity:.55;cursor:default}
    .mk-btn.xs{padding:3px 9px;font-size:11px;border-radius:7px}
    .mk-tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 16px;background:#fcfbfd;border-bottom:1px solid var(--border)}
    .mk-chips{display:flex;gap:6px;flex-wrap:wrap}
    .mk-chip{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--border);background:var(--panel);border-radius:20px;padding:4px 11px;font:600 12px inherit;font-family:inherit;color:var(--text);cursor:pointer;transition:all .12s}
    .mk-chip:hover{border-color:#cdbfd8}
    .mk-chip .n{font-variant-numeric:tabular-nums;color:var(--muted);font-weight:700}
    .mk-chip.on{background:var(--primary);border-color:var(--primary);color:#fff}
    .mk-chip.on .n{color:#ffd9f3}
    .mk-chip .d{width:7px;height:7px;border-radius:50%}
    .d-ok{background:var(--green)} .d-mal{background:var(--red)} .d-warn{background:var(--amber)} .d-gris{background:#b8b3c0} .d-kx{background:var(--primary)}
    .mk-busca{position:relative;display:inline-flex;align-items:center;margin-left:auto}
    .mk-busca i{position:absolute;left:11px;color:var(--muted);font-size:12px;pointer-events:none}
    .mk-busca input{padding:7px 12px 7px 31px;border:1px solid var(--border);border-radius:10px;font-size:12.5px;width:260px;background:var(--panel);font-family:inherit}
    .mk-busca input:focus{outline:none;border-color:var(--primary);box-shadow:0 0 0 3px var(--primary-soft)}
    .mk-wrap{min-height:120px}
    @media(max-width:1100px){.mk-wrap{overflow-x:auto}}
    table.mk-t{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px}
    .mk-t th{position:sticky;top:var(--topbar-height,3rem);z-index:2;background:#faf9fc;text-align:left;font-size:10.5px;text-transform:uppercase;letter-spacing:.4px;color:var(--muted);font-weight:700;padding:9px 12px;border-bottom:1px solid var(--border);white-space:nowrap;user-select:none}
    .mk-t th.s{cursor:pointer} .mk-t th.s:hover{color:var(--text)}
    .mk-t td{padding:8px 12px;border-bottom:1px solid #f3f0f6;vertical-align:middle}
    .mk-t tbody tr:hover td{background:#fbf8fd}
    .mk-t tr.off td{opacity:.55}
    .mk-t .num{text-align:right;font-variant-numeric:tabular-nums}
    .mono{font-family:'JetBrains Mono','Consolas',monospace;font-size:12px}
    .sub{display:block;font-size:11px;color:var(--muted);margin-top:1px}
    .est{display:inline-flex;align-items:center;gap:7px;font-weight:600;font-size:12px;white-space:nowrap}
    .est .d{width:8px;height:8px;border-radius:50%;flex:none}
    .est.ok{color:#0b7a3b} .est.mal{color:var(--red)} .est.warn{color:#a86b00} .est.gris{color:var(--muted)}
    .est.ok .d{background:var(--green);box-shadow:0 0 0 3px #00ac4a22}
    .est.mal .d{background:var(--red);box-shadow:0 0 0 3px #ec184822}
    .est.warn .d{background:var(--amber)} .est.gris .d{background:#b8b3c0}
    .tag{display:inline-block;padding:1px 8px;border-radius:6px;font-size:11px;font-weight:600;background:#f2eff5;color:#4b4558;white-space:nowrap}
    .tag.kx{background:var(--primary-soft);color:var(--primary)}
    .tag.ok{background:#e7f6ec;color:#0b7a3b} .tag.mal{background:#fdeaea;color:#c0123a} .tag.warn{background:#fff4dc;color:#8a5a00} .tag.az{background:#e6f6fc;color:#0077a3}
    .vacio{padding:42px 16px;text-align:center;color:var(--muted);font-size:13px}
    .vacio i{font-size:26px;display:block;margin-bottom:10px;color:#cbc4d4}
    .mk-err{margin:18px 16px;padding:14px 16px;border-radius:12px;background:#fff5f6;border:1px solid #f6c9d2;display:flex;gap:12px;align-items:flex-start;color:#7a0b23;font-size:13px}
    .mk-err i{font-size:18px;color:var(--red);margin-top:1px}
    .mk-err b{display:block;margin-bottom:3px}
    .mk-nota{margin:10px 16px 0;padding:9px 12px;border-radius:10px;background:#fff8ea;border:1px solid #f4dfae;color:#6b4a00;font-size:12px;display:flex;gap:8px;align-items:center}
    .mk-nota.info{background:#f4f8fd;border-color:#d7e6f6;color:#1d4c74}
    .mk-mas{display:flex;justify-content:center;padding:12px}
    .sk{height:12px;border-radius:6px;background:linear-gradient(90deg,#f1eef4 25%,#e7e2ec 50%,#f1eef4 75%);background-size:200% 100%;animation:skl 1.2s infinite}
    @keyframes skl{0%{background-position:200% 0}100%{background-position:-200% 0}}
    .spin{animation:gir .8s linear infinite;display:inline-block}
    @keyframes gir{to{transform:rotate(360deg)}}
    .ping{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;white-space:nowrap}
    .ping.ok{color:#0b7a3b} .ping.mal{color:var(--red)} .ping.warn{color:#a86b00}
    .mk-probar{display:flex;align-items:center;gap:8px}
    .mk-probar input{padding:6px 10px;border:1px solid var(--border);border-radius:9px;font-size:12.5px;width:150px;font-family:'JetBrains Mono','Consolas',monospace}
    .mk-res{display:inline-flex;align-items:center;gap:8px;font-size:12px;padding:5px 10px;border-radius:9px;background:#f6f4f8}
    /* Sistema */
    .sys{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px;padding:14px 16px}
    .sys .c{border:1px solid var(--border);border-radius:12px;padding:11px 13px;background:var(--panel);min-width:0}
    .sys .k{font-size:10.5px;text-transform:uppercase;letter-spacing:.4px;color:var(--muted);font-weight:700;margin-bottom:5px;display:flex;align-items:center;gap:6px}
    .sys .v{font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .sys .s2{font-size:11.5px;color:var(--muted);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .bar{height:6px;border-radius:4px;background:#efebf3;margin-top:8px;overflow:hidden}
    .bar i{display:block;height:100%;border-radius:4px}
    /* Cambios */
    .cb{display:grid;grid-template-columns:300px 1fr;min-height:420px}
    .cb-l{border-right:1px solid var(--border);overflow:auto;max-height:calc(100vh - 300px)}
    .cb-i{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid #f3f0f6;cursor:pointer;font-size:12.5px}
    .cb-i:hover{background:#fbf8fd}
    .cb-i.on{background:var(--primary-soft);box-shadow:inset 3px 0 0 var(--primary)}
    .cb-i.no{cursor:default;opacity:.6}
    .cb-i .f{font-weight:700} .cb-i .m{font-size:11px;color:var(--muted)}
    .cb-i .ic{width:28px;height:28px;border-radius:8px;display:grid;place-items:center;background:#f2eff5;color:#6b6577;flex:none}
    .cb-i.on .ic{background:var(--primary);color:#fff}
    .cb-r{min-width:0;display:flex;flex-direction:column}
    .cb-h{display:flex;align-items:center;gap:10px;padding:10px 16px;border-bottom:1px solid var(--border);font-size:12.5px;flex-wrap:wrap}
    .diff{overflow:auto;max-height:calc(100vh - 350px);font-family:'JetBrains Mono','Consolas',monospace;font-size:12px;line-height:1.55}
    .dl{display:grid;grid-template-columns:52px 52px 18px 1fr;white-space:pre}
    .dl span{padding:0 8px}
    .dl .g{color:#a59fb0;text-align:right;user-select:none;background:#faf9fc;border-right:1px solid #f0edf3}
    .dl.mas{background:#e9f8ee} .dl.mas .s{color:#0b7a3b}
    .dl.menos{background:#fdecef} .dl.menos .s{color:#c0123a}
    .dl.hunk{background:#f3eef8;color:#6b2a87;grid-template-columns:1fr;font-weight:600}
    .dl.hunk span{padding:4px 12px}
    .ping.lk{border:none;background:none;cursor:pointer;padding:0;font:inherit;font-size:11.5px;font-weight:600;text-decoration:underline dotted;text-underline-offset:3px}
    .pm-fondo{position:fixed;inset:0;background:rgba(23,10,21,.45);backdrop-filter:blur(2px);z-index:2000}
    .pm{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:620px;max-width:94vw;max-height:90vh;overflow:auto;background:#fff;border-radius:16px;box-shadow:0 24px 60px rgba(23,10,21,.35);z-index:2001}
    .pm-h{display:flex;align-items:center;gap:12px;padding:16px 18px;border-bottom:1px solid var(--border)}
    .pm-ic{width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:var(--primary-soft);color:var(--primary)}
    .pm-tt{display:flex;flex-direction:column}
    .pm-tt b{font-size:15px} .pm-tt span{font-size:13px;color:var(--muted)}
    .pm-x{margin-left:auto;border:none;background:none;width:32px;height:32px;border-radius:8px;cursor:pointer;color:var(--muted)}
    .pm-x:hover{background:#f3f0f6;color:var(--text)}
    .pm-desde{margin:12px 18px 0;padding:9px 12px;border-radius:10px;background:#f4f8fd;border:1px solid #d7e6f6;color:#1d4c74;font-size:12.5px;line-height:1.5}
    .pm-desde i{font-size:11px;margin-right:4px}
    .pm-info{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 14px;padding:14px 18px}
    .pm-info div{min-width:0} .pm-info span{display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:.4px;color:var(--muted);font-weight:700}
    .pm-info b{display:block;font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
    .pm-carga{margin:6px 18px 14px;padding:22px;text-align:center;color:var(--muted);font-size:13px;background:#faf9fc;border-radius:12px}
    .pm-ver{display:flex;gap:12px;align-items:flex-start;margin:4px 18px 0;padding:12px 14px;border-radius:12px;font-size:12.5px}
    .pm-ver i{font-size:20px;margin-top:1px} .pm-ver b{display:block;font-size:14px;margin-bottom:2px} .pm-ver span{line-height:1.45}
    .pm-ver.ok{background:#e9f8ee;color:#0b5c2f} .pm-ver.warn{background:#fff6e5;color:#7a4b00} .pm-ver.mal{background:#fdecef;color:#8c0f2e}
    .pm-sec{margin:14px 18px 0}
    .pm-st{font-size:11px;text-transform:uppercase;letter-spacing:.5px;font-weight:800;color:var(--muted);margin-bottom:8px}
    .pm-kpi{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
    .pm-kpi div{border:1px solid var(--border);border-radius:10px;padding:7px 10px}
    .pm-kpi span{display:block;font-size:10.5px;color:var(--muted);font-weight:600} .pm-kpi b{font-size:14px}
    table.pm-t{width:100%;border-collapse:collapse;margin-top:8px;font-size:12px}
    .pm-t th{text-align:left;font-size:10px;text-transform:uppercase;color:var(--muted);padding:5px 8px;border-bottom:1px solid var(--border)}
    .pm-t td{padding:5px 8px;border-bottom:1px solid #f3f0f6}
    .pm-bar{display:block;height:6px;border-radius:4px;background:#f0edf3;overflow:hidden}
    .pm-bar i{display:block;height:100%;border-radius:4px;background:linear-gradient(90deg,#00ac4a,#4ad38a)}
    .pm-nota{font-size:12px;color:#8a5a00;margin-top:6px}
    .pm-pie{margin:12px 18px 0;font-size:11.5px;color:var(--muted)}
    .pm-acc{display:flex;justify-content:flex-end;gap:8px;padding:14px 18px;margin-top:12px;border-top:1px solid var(--border);background:#fbfafc;border-radius:0 0 16px 16px}
    /* Sin barras de scroll: la ventana se ajusta a la pantalla y la terminal sigue sola al final
       (se puede subir con la rueda del mouse, pero sin barra a la vista). */
    .pm{width:920px !important;display:flex;flex-direction:column;overflow:hidden !important;max-height:92vh}
    .pm > *{flex:none}
    .pm > .tm{flex:1 1 auto;min-height:min(320px,42vh);height:auto;max-height:none}
    .tm,.pm{scrollbar-width:none}
    .tm::-webkit-scrollbar,.pm::-webkit-scrollbar{display:none}
    .pm-chips{display:flex;gap:6px;flex-wrap:wrap;margin-left:8px;min-width:0}
    .tm-bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 18px;border-bottom:1px solid var(--border);background:#fbfafc}
    .tm-acc{display:flex;gap:6px}
    .tm-b{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--border);background:#fff;border-radius:8px;padding:6px 12px;font:600 12px inherit;font-family:inherit;color:var(--text);cursor:pointer}
    .tm-b:hover:not(:disabled){border-color:#7b0061;color:#7b0061}
    .tm-b.on,.tm-b.on:hover:not(:disabled){background:#7b0061;border-color:#7b0061;color:#fff}
    .tm-b.stop:hover:not(:disabled){color:#fff;filter:brightness(1.1)}
    .tm-b.stop{background:#c0123a;border-color:#c0123a;color:#fff}
    .tm-b:disabled{opacity:.45;cursor:default}
    .tm-op{display:flex;gap:10px}
    .tm-op label{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--muted);font-weight:600}
    .tm-op select{border:1px solid var(--border);border-radius:7px;padding:4px 6px;font-size:12px;background:#fff;font-family:inherit}
    .tm{background:#fff;color:#1f1a26;border-top:1px solid var(--border);border-bottom:1px solid var(--border);font-family:'JetBrains Mono',Consolas,monospace;font-size:12.5px;line-height:1.55;padding:12px 16px;height:340px;overflow:auto;white-space:pre}
    .tl.cmd{color:#7b0061;font-weight:600;margin-top:6px} .tl.cmd:first-child{margin-top:0}
    .tl.hd{color:#8a8296} .tl.sum{color:#0b7a3b;font-weight:600} .tl.mal{color:#c0123a} .tl.warn{color:#a86b00}
    .tl.pr{color:#7b0061;font-weight:600;margin-top:6px}
    .cur{display:inline-block;width:8px;height:15px;vertical-align:-2px;background:transparent}
    .cur.on{background:#7b0061;animation:parp 1s steps(1) infinite}
    @keyframes parp{50%{opacity:0}}
    .tm-res{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 18px;border-top:1px solid var(--border)}
    .tm-res .ver{display:inline-flex;align-items:center;gap:7px;font-weight:700;font-size:12.5px;padding:5px 11px;border-radius:20px;background:#f3f0f6;color:#4b4558}
    .tm-res .ver.ok{background:#e9f8ee;color:#0b5c2f} .tm-res .ver.warn{background:#fff6e5;color:#7a4b00} .tm-res .ver.mal{background:#fdecef;color:#8c0f2e}
    .tm-res .kp{display:inline-flex;flex-direction:column;border:1px solid var(--border);border-radius:9px;padding:3px 10px;min-width:76px}
    .tm-res .kp small{font-size:10px;color:var(--muted);font-weight:600} .tm-res .kp b{font-size:13px;font-family:'JetBrains Mono',Consolas,monospace}
    .pm .pm-desde{margin:0 18px 16px}
    @media(max-width:640px){.pm-info{grid-template-columns:repeat(2,minmax(0,1fr))}.pm-kpi{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(max-width:1200px){.sys{grid-template-columns:repeat(3,minmax(0,1fr))}}
    @media(max-width:800px){.sys{grid-template-columns:repeat(2,minmax(0,1fr))}.cb{grid-template-columns:1fr}.mk-busca{margin-left:0}.mk-busca input{width:100%}}
  `],
  template: `
  <div class="panel" style="overflow:clip">
    <div class="mk-bar">
      <div class="mk-tt">
        <b><i class="pi" [class]="'pi ' + meta().i"></i> {{ meta().t }}</b>
        <span>{{ subtitulo() }}</span>
      </div>
      <div class="mk-der">
        @if (seccion() !== 'cambios') {
          <span class="mk-ro" [title]="'El NOC entra como ' + (dato()?.acceso || 'usuario del equipo') + '. Esta pantalla solo lee: no hay forma de enviar cambios al router desde aquí.'">
            <i class="pi pi-lock" style="font-size:10px"></i> Solo lectura
          </span>
          @if (dato()?.via) {
            <span class="tag" [class.kx]="dato().via === 'api'" [title]="dato().via === 'api' ? 'Leído por la API de RouterOS' : 'Leído por SSH'">{{ dato().via === 'api' ? 'API' : 'SSH' }}</span>
          }
        }
        @if (dato()?.leido_at) {
          <span class="mk-leido" [class.viejo]="edad() > 120" [title]="'Leído del router: ' + fechaHora(dato().leido_at)">
            <span class="pt"></span> Leído {{ haceTxt(edad()) }} @if (dato().ms != null) { · {{ dato().ms }} ms }
          </span>
        }
        <button class="mk-btn" (click)="recargar()" [disabled]="cargando()">
          <i class="pi pi-refresh" [class.spin]="cargando()"></i> {{ cargando() ? 'Leyendo…' : 'Refrescar' }}
        </button>
      </div>
    </div>

    @if (chips().length || mostrarBusqueda()) {
      <div class="mk-tools">
        <div class="mk-chips">
          @for (c of chips(); track c.k) {
            <button class="mk-chip" [class.on]="filtro() === c.k" (click)="setFiltro(c.k)">
              @if (c.tono) { <span class="d" [class]="'d d-' + c.tono"></span> }
              {{ c.t }} <span class="n">{{ fmtN(c.n) }}</span>
            </button>
          }
        </div>
        @if (seccion() === 'arp') {
          <div class="mk-probar">
            <input [(ngModel)]="ipLibre" placeholder="IP a probar" (keydown.enter)="probarLibre()" />
            <button class="mk-btn xs" (click)="probarLibre()" [disabled]="!ipLibre.trim()"><i class="pi pi-bolt"></i> Probar</button>

          </div>
        }
        @if (mostrarBusqueda()) {
          <label class="mk-busca"><i class="pi pi-search"></i><input [ngModel]="q()" (ngModelChange)="q.set($event); limite.set(300)" [placeholder]="placeholder()" /></label>
        }
      </div>
    }

    @if (dato()?.cortado) {
      <div class="mk-nota"><i class="pi pi-info-circle"></i> La tabla del router es muy grande: se leyó solo la primera parte para no cargarlo. Use la búsqueda para encontrar lo que necesita.</div>
    }
    @if (dato()?.aviso) {
      <div class="mk-nota"><i class="pi pi-exclamation-triangle"></i> El router respondió: <span class="mono">{{ dato().aviso }}</span></div>
    }
    @if (seccion() === 'rutas' && dato()) {
      <div class="mk-nota info"><i class="pi pi-info-circle"></i> Se muestran rutas conectadas y estáticas. Las aprendidas por BGP no se listan: en un borde pueden ser cientos de miles.</div>
    }
    @if (seccion() === 'addresslist' && dato()?.dinamicas) {
      <div class="mk-nota info"><i class="pi pi-info-circle"></i> Además hay {{ fmtN(dato().dinamicas) }} entradas dinámicas (las agrega el propio router, p. ej. listas de bloqueo); no se listan.</div>
    }

    @if (error(); as e) {
      <div class="mk-err"><i class="pi pi-exclamation-circle"></i>
        <div><b>No se pudo leer el MikroTik</b>{{ e }}
          <div style="margin-top:10px"><button class="mk-btn xs" (click)="recargar()"><i class="pi pi-refresh"></i> Reintentar</button></div></div>
      </div>
    } @else if (!dato() && cargando()) {
      <div style="padding:14px 16px;display:flex;flex-direction:column;gap:12px">
        @for (i of [1,2,3,4,5,6]; track i) { <div class="sk" [style.width.%]="100 - i * 7"></div> }
      </div>
    } @else if (dato()) {

      <!-- ============ SISTEMA (va arriba del Resumen) ============ -->
      @if (seccion() === 'sistema') {
        @if (dato().sistema; as s) {
          <div class="sys">
            <div class="c"><div class="k"><i class="pi pi-tag"></i> Identidad</div><div class="v">{{ s.identidad || '—' }}</div><div class="s2">{{ s.modelo || s.placa || '' }}</div></div>
            <div class="c"><div class="k"><i class="pi pi-box"></i> RouterOS</div><div class="v">{{ s.version || '—' }}</div><div class="s2">firmware {{ s.firmware || '—' }} · {{ s.arquitectura || '' }}</div></div>
            <div class="c"><div class="k"><i class="pi pi-clock"></i> Encendido</div><div class="v">{{ uptime(s.uptime) }}</div><div class="s2">hora del router {{ s.hora || '—' }}</div></div>
            <div class="c"><div class="k"><i class="pi pi-microchip"></i> CPU</div><div class="v">{{ s.cpu_carga || '—' }}</div>
              <div class="bar"><i [style.width.%]="pct(s.cpu_carga)" [style.background]="colorPct(pct(s.cpu_carga))"></i></div>
              <div class="s2">{{ s.cpu_nucleos || '?' }} núcleos · {{ s.cpu || '' }}</div></div>
            <div class="c"><div class="k"><i class="pi pi-database"></i> Memoria</div><div class="v">{{ usoTxt(s.mem_libre, s.mem_total) }}</div>
              <div class="bar"><i [style.width.%]="uso(s.mem_libre, s.mem_total)" [style.background]="colorPct(uso(s.mem_libre, s.mem_total))"></i></div>
              <div class="s2">libre {{ s.mem_libre || '—' }} de {{ s.mem_total || '—' }}</div></div>
            <div class="c"><div class="k"><i class="pi pi-save"></i> Disco</div><div class="v">{{ usoTxt(s.disco_libre, s.disco_total) }}</div>
              <div class="bar"><i [style.width.%]="uso(s.disco_libre, s.disco_total)" [style.background]="colorPct(uso(s.disco_libre, s.disco_total))"></i></div>
              <div class="s2">libre {{ s.disco_libre || '—' }} · serie {{ s.serie || '—' }}</div></div>
          </div>
        }
      }

      <!-- ============ CAMBIOS ============ -->
      @else if (seccion() === 'cambios') {
        @if (!dato().respaldos?.length) {
          <div class="vacio"><i class="pi pi-history"></i>Todavía no hay respaldos de este equipo. Se generan solos con el respaldo programado (Respaldos).</div>
        } @else {
          <div class="cb">
            <div class="cb-l">
              @for (r of dato().respaldos; track r.id; let i = $index) {
                <div class="cb-i" [class.on]="sel() === r.id" [class.no]="!r.legible" (click)="r.legible && elegir(r.id)"
                     [title]="r.legible ? 'Ver qué cambió respecto al respaldo anterior' : (r.status !== 'ok' ? 'Este respaldo falló: ' + (r.error || '') : 'Cifrado: el NOC no puede abrirlo')">
                  <span class="ic"><i class="pi" [class.pi-file]="r.legible" [class.pi-lock]="r.legible === false && r.status === 'ok'" [class.pi-times]="r.status !== 'ok'"></i></span>
                  <div style="min-width:0">
                    <div class="f">{{ fechaHora(r.created_at) }}</div>
                    <div class="m">{{ r.status === 'ok' ? (fmtN(r.lines) + ' líneas · ' + kb(r.bytes)) : 'falló' }} · {{ r.created_by === 'scheduler' ? 'automático' : r.created_by }}</div>
                  </div>
                </div>
              }
            </div>
            <div class="cb-r">
              @if (difErr()) {
                <div class="mk-err"><i class="pi pi-exclamation-circle"></i><div>{{ difErr() }}</div></div>
              } @else if (difCargando()) {
                <div style="padding:16px;display:flex;flex-direction:column;gap:10px">@for (i of [1,2,3,4,5]; track i) { <div class="sk" [style.width.%]="90 - i * 9"></div> }</div>
              } @else if (dif(); as d) {
                <div class="cb-h">
                  <span>Del <b>{{ fechaHora(difPar()?.a?.created_at) }}</b> al <b>{{ fechaHora(difPar()?.b?.created_at) }}</b></span>
                  <span class="tag ok">+{{ d.agregadas }}</span><span class="tag mal">−{{ d.quitadas }}</span>
                </div>
                @if (!d.lineas.length) {
                  <div class="vacio"><i class="pi pi-check-circle" style="color:var(--green)"></i>Sin cambios de configuración entre estos dos respaldos.</div>
                } @else {
                  <div class="diff">
                    @for (l of d.lineas; track $index) {
                      @if (l.t === '@') { <div class="dl hunk"><span>{{ l.x }}</span></div> }
                      @else { <div class="dl" [class.mas]="l.t === '+'" [class.menos]="l.t === '-'"><span class="g">{{ l.a ?? '' }}</span><span class="g">{{ l.b ?? '' }}</span><span class="s">{{ l.t === ' ' ? '' : (l.t === '-' ? '−' : '+') }}</span><span>{{ l.x }}</span></div> }
                    }
                  </div>
                }
              } @else {
                <div class="vacio"><i class="pi pi-arrow-left"></i>Elija un respaldo para ver qué cambió respecto al anterior.</div>
              }
            </div>
          </div>
        }
      }

      <!-- ============ TABLAS ============ -->
      @else {
        <div class="mk-wrap">
        @switch (seccion()) {
          @case ('interfaces') {
            <table class="mk-t"><thead><tr>
              <th class="s" (click)="ordenar('_est')">Estado{{ flecha('_est') }}</th>
              <th class="s" (click)="ordenar('name')">Interfaz{{ flecha('name') }}</th>
              <th class="s" (click)="ordenar('type')">Tipo{{ flecha('type') }}</th>
              <th>Direcciones IP</th>
              <th class="s" (click)="ordenar('mac-address')">MAC{{ flecha('mac-address') }}</th>
              <th class="s num" (click)="ordenar('mtu')">MTU{{ flecha('mtu') }}</th>
              <th class="s" (click)="ordenar('last-link-up-time')" title="Última vez que el puerto se conectó (volvió el enlace).">Último enlace{{ flecha('last-link-up-time') }}</th>
              <th class="s num" (click)="ordenar('link-downs')" title="Cuántas veces se cayó el enlace de ese puerto (se desconectó y volvió) desde que el router se prendió o desde que alguien borró los contadores. En rojo: más de 20.">Caídas{{ flecha('link-downs') }}</th>
            </tr></thead><tbody>
              @for (r of visibles(); track $index) {
                <tr [class.off]="tiene(r,'X')">
                  <td><span class="est" [class]="'est ' + ifTono(r)"><span class="d"></span>{{ ifTxt(r) }}</span></td>
                  <td><b>{{ r.name }}</b>@if (r.comment) { <span class="sub">{{ r.comment }}</span> }</td>
                  <td><span class="tag">{{ r.type || '—' }}</span>@if (r.vlan_id) { <span class="sub">VLAN {{ r.vlan_id }} sobre {{ r.vlan_padre }}</span> }</td>
                  <td class="mono">@for (ip of r.ips; track ip) { <div>{{ ip }}</div> } @empty { <span style="color:var(--muted)">—</span> }</td>
                  <td class="mono">{{ r['mac-address'] || '—' }}</td>
                  <td class="num mono">{{ r['actual-mtu'] || r.mtu || '—' }}</td>
                  <td>{{ r['last-link-up-time'] || '—' }}</td>
                  <td class="num"><span [style.color]="+r['link-downs'] > 20 ? 'var(--red)' : ''" [style.font-weight]="+r['link-downs'] > 20 ? 700 : 400">{{ r['link-downs'] ?? '—' }}</span></td>
                </tr>
              }
            </tbody></table>
          }

          @case ('arp') {
            <table class="mk-t"><thead><tr>
              <th class="s" (click)="ordenar('estado')">Estado{{ flecha('estado') }}</th>
              <th class="s" (click)="ordenar('address')">IP{{ flecha('address') }}</th>
              <th class="s" (click)="ordenar('mac-address')">MAC{{ flecha('mac-address') }}</th>
              <th class="s" (click)="ordenar('interface')">Interfaz{{ flecha('interface') }}</th>
              <th class="s" (click)="ordenar('cliente')">Cliente (ERP){{ flecha('cliente') }}</th>
              <th>ONU</th>
              <th>Router (ACS)</th>
              <th style="text-align:right">Prueba</th>
            </tr></thead><tbody>
              @for (r of visibles(); track $index) {
                <tr [class.off]="r.estado === 'deshabilitada'">
                  <td><span class="est" [class]="'est ' + arpTono(r.estado)" [title]="arpAyuda(r)"><span class="d"></span>{{ arpTxt(r.estado) }}</span></td>
                  <td class="mono"><b>{{ r.address }}</b>@if (r.comment) { <span class="sub" style="font-family:inherit">{{ r.comment }}</span> }</td>
                  <td class="mono">{{ r['mac-address'] || '—' }}@if (tiene(r,'D') === false) { <span class="sub">estática</span> }</td>
                  <td><span class="tag">{{ r.interface || '—' }}</span></td>
                  <td>@if (r.cliente) { <b>{{ r.contrato }}</b><span class="sub">{{ nombreCliente(r.cliente) }}</span> } @else { <span style="color:var(--muted)">—</span> }</td>
                  <td>@if (r.onu_estado) {
                        <span class="tag" [class]="'tag ' + onuTono(r.onu_estado)">{{ onuTxt(r.onu_estado) }}</span>
                        @if (r.rx != null) { <span class="mono" style="margin-left:6px" [style.color]="rxColor(r.rx)">{{ (+r.rx).toFixed(2) }} dBm</span> }
                        <span class="sub">{{ r.olt }} · {{ r.pon }}</span>
                        @if (r.ip_repetida) { <span class="tag warn" style="margin-top:3px" [title]="'Esta IP figura en ' + r.ip_repetida + ' ONU:\n' + r.ip_onus.join('\n') + '\nSe muestra la que está en línea.'">⚠ IP en {{ r.ip_repetida }} ONU</span> }
                      } @else { <span style="color:var(--muted)">—</span> }</td>
                  <td>@if (r.router) { {{ r.router }}<span class="sub">inform {{ haceIso(r.router_inform) }}</span> } @else { <span style="color:var(--muted)">—</span> }</td>
                  <td style="text-align:right;white-space:nowrap">
                    @if (pings()[r.address]; as p) {
                      @if (p.cargando) { <span class="ping"><i class="pi pi-spinner spin"></i> probando…</span> }
                      @else { <button type="button" class="ping lk" [class]="'ping lk ' + pingTono(p)" (click)="verPrueba(r)" title="Ver el detalle de la prueba">{{ pingTxt(p) }}</button>
                              <button class="mk-btn xs" style="margin-left:6px" (click)="abrirPrueba(r)" title="Probar otra vez"><i class="pi pi-replay"></i></button> }
                    } @else {
                      <button class="mk-btn xs" (click)="abrirPrueba(r)" title="El MikroTik le hace ping a esta IP (y ARP-ping por su interfaz)"><i class="pi pi-bolt"></i> Probar</button>
                    }
                  </td>
                </tr>
              }
            </tbody></table>
          }

          @case ('rutas') {
            <table class="mk-t"><thead><tr>
              <th class="s" (click)="ordenar('_act')">Estado{{ flecha('_act') }}</th>
              <th class="s" (click)="ordenar('dst-address')">Destino{{ flecha('dst-address') }}</th>
              <th class="s" (click)="ordenar('gateway')">Gateway{{ flecha('gateway') }}</th>
              <th class="s num" (click)="ordenar('distance')">Distancia{{ flecha('distance') }}</th>
              <th>Tipo</th>
              <th class="s" (click)="ordenar('_tabla')">Tabla{{ flecha('_tabla') }}</th>
              <th>Comentario</th>
            </tr></thead><tbody>
              @for (r of visibles(); track $index) {
                <tr [class.off]="tiene(r,'X')">
                  <td><span class="est" [class]="'est ' + (tiene(r,'A') ? 'ok' : 'gris')"><span class="d"></span>{{ tiene(r,'X') ? 'Deshabilitada' : (tiene(r,'A') ? 'Activa' : 'Inactiva') }}</span></td>
                  <td class="mono"><b>{{ r['dst-address'] }}</b></td>
                  <td class="mono">{{ r.gateway || '—' }}@if (r['immediate-gw'] || r['gateway-status']) { <span class="sub">{{ r['immediate-gw'] || r['gateway-status'] }}</span> }</td>
                  <td class="num mono">{{ r.distance ?? '—' }}</td>
                  <td><span class="tag" [class.az]="rutaTipo(r) === 'conectada'" [class.kx]="rutaTipo(r) === 'estática'">{{ rutaTipo(r) }}</span></td>
                  <td>{{ r['routing-table'] || r['routing-mark'] || 'main' }}</td>
                  <td style="color:var(--muted)">{{ r.comment || '' }}</td>
                </tr>
              }
            </tbody></table>
          }

          @case ('firewall') {
            <table class="mk-t"><thead><tr>
              <th class="num">#</th><th>Cadena</th><th>Acción</th><th>Origen</th><th>Destino</th><th>Protocolo / puerto</th><th>Interfaz</th><th>Comentario</th>
            </tr></thead><tbody>
              @for (r of visibles(); track $index) {
                <tr [class.off]="tiene(r,'X')">
                  <td class="num mono" style="color:var(--muted)">{{ r._i }}</td>
                  <td><span class="tag">{{ r.chain }}</span>@if (tiene(r,'X')) { <span class="sub">deshabilitada</span> }</td>
                  <td><span class="tag" [class]="'tag ' + accionTono(r.action)">{{ r.action }}</span>
                      @if (r['to-addresses'] || r['to-ports']) { <span class="sub mono">→ {{ r['to-addresses'] || '' }}{{ r['to-ports'] ? ':' + r['to-ports'] : '' }}</span> }</td>
                  <td class="mono">{{ r['src-address'] || '' }}@if (r['src-address-list']) { <span class="tag kx">{{ r['src-address-list'] }}</span> }@if (!r['src-address'] && !r['src-address-list']) { <span style="color:var(--muted)">cualquiera</span> }</td>
                  <td class="mono">{{ r['dst-address'] || '' }}@if (r['dst-address-list']) { <span class="tag kx">{{ r['dst-address-list'] }}</span> }@if (!r['dst-address'] && !r['dst-address-list']) { <span style="color:var(--muted)">cualquiera</span> }</td>
                  <td class="mono">{{ r.protocol || '' }}{{ r['dst-port'] ? ' :' + r['dst-port'] : '' }}@if (r['connection-state']) { <span class="sub">{{ r['connection-state'] }}</span> }</td>
                  <td>{{ r['in-interface'] || r['in-interface-list'] || '' }}{{ (r['out-interface'] || r['out-interface-list']) ? ' → ' + (r['out-interface'] || r['out-interface-list']) : '' }}</td>
                  <td style="color:var(--muted)">{{ r.comment || '' }}</td>
                </tr>
              }
            </tbody></table>
          }

          @case ('addresslist') {
            <table class="mk-t"><thead><tr>
              <th class="s" (click)="ordenar('list')">Lista{{ flecha('list') }}</th>
              <th class="s" (click)="ordenar('address')">Dirección{{ flecha('address') }}</th>
              <th>Comentario</th>
              <th class="s" (click)="ordenar('creation-time')">Creada{{ flecha('creation-time') }}</th>
              <th>Estado</th>
            </tr></thead><tbody>
              @for (r of visibles(); track $index) {
                <tr [class.off]="tiene(r,'X')">
                  <td><span class="tag kx">{{ r.list }}</span></td>
                  <td class="mono"><b>{{ r.address }}</b></td>
                  <td>{{ r.comment || '' }}</td>
                  <td style="color:var(--muted)">{{ r['creation-time'] || '—' }}</td>
                  <td>{{ tiene(r,'X') ? 'Deshabilitada' : (r.timeout ? 'vence en ' + r.timeout : 'Permanente') }}</td>
                </tr>
              }
            </tbody></table>
          }

          @case ('colas') {
            <table class="mk-t"><thead><tr>
              <th class="s" (click)="ordenar('name')">Nombre{{ flecha('name') }}</th>
              <th class="s" (click)="ordenar('target')">Destino{{ flecha('target') }}</th>
              <th class="num">Subida máx.</th><th class="num">Bajada máx.</th>
              <th class="num">Garantizado</th>
              <th>Padre</th><th>Estado</th>
            </tr></thead><tbody>
              @for (r of visibles(); track $index) {
                <tr [class.off]="tiene(r,'X')">
                  <td><b>{{ r.name }}</b>@if (r.comment) { <span class="sub">{{ r.comment }}</span> }</td>
                  <td class="mono">{{ r.target || '—' }}</td>
                  <td class="num mono">{{ velocidad(r['max-limit'], 0) }}</td>
                  <td class="num mono">{{ velocidad(r['max-limit'], 1) }}</td>
                  <td class="num mono">{{ r['limit-at'] && r['limit-at'] !== '0/0' ? r['limit-at'] : '—' }}</td>
                  <td>{{ r.parent && r.parent !== 'none' ? r.parent : '—' }}</td>
                  <td><span class="est" [class]="'est ' + (tiene(r,'X') ? 'gris' : 'ok')"><span class="d"></span>{{ tiene(r,'X') ? 'Deshabilitada' : 'Activa' }}</span></td>
                </tr>
              }
            </tbody></table>
            @if (dato().arbol?.length) {
              <div class="ph" style="border-top:1px solid var(--border)">Queue tree <span class="mini">{{ dato().arbol.length }} colas</span></div>
              <table class="mk-t"><thead><tr><th>Nombre</th><th>Padre</th><th>Marca</th><th class="num">Máx.</th><th class="num">Prioridad</th></tr></thead><tbody>
                @for (r of dato().arbol; track $index) {
                  <tr [class.off]="tiene(r,'X')"><td><b>{{ r.name }}</b></td><td>{{ r.parent }}</td><td class="mono">{{ r['packet-mark'] || '—' }}</td><td class="num mono">{{ r['max-limit'] || '—' }}</td><td class="num">{{ r.priority || '—' }}</td></tr>
                }
              </tbody></table>
            }
          }

          @case ('dhcp') {
            <table class="mk-t"><thead><tr>
              <th class="s" (click)="ordenar('status')">Estado{{ flecha('status') }}</th>
              <th class="s" (click)="ordenar('address')">IP{{ flecha('address') }}</th>
              <th class="s" (click)="ordenar('mac-address')">MAC{{ flecha('mac-address') }}</th>
              <th class="s" (click)="ordenar('host-name')">Equipo{{ flecha('host-name') }}</th>
              <th class="s" (click)="ordenar('server')">Servidor{{ flecha('server') }}</th>
              <th>Último visto</th><th>Vence en</th><th>Tipo</th>
            </tr></thead><tbody>
              @for (r of visibles(); track $index) {
                <tr [class.off]="tiene(r,'X')">
                  <td><span class="est" [class]="'est ' + (r.status === 'bound' ? 'ok' : (tiene(r,'B') ? 'mal' : 'gris'))"><span class="d"></span>{{ tiene(r,'B') ? 'Bloqueada' : (r.status === 'bound' ? 'Asignada' : (r.status || '—')) }}</span></td>
                  <td class="mono"><b>{{ r.address }}</b></td>
                  <td class="mono">{{ r['mac-address'] || '—' }}</td>
                  <td>{{ r['host-name'] || '—' }}@if (r.comment) { <span class="sub">{{ r.comment }}</span> }</td>
                  <td><span class="tag">{{ r.server || '—' }}</span></td>
                  <td style="color:var(--muted)">{{ r['last-seen'] || '—' }}</td>
                  <td style="color:var(--muted)">{{ r['expires-after'] || '—' }}</td>
                  <td>{{ tiene(r,'D') ? 'dinámica' : 'estática' }}</td>
                </tr>
              }
            </tbody></table>
          }

          @case ('log') {
            <table class="mk-t"><thead><tr><th style="width:150px">Hora</th><th style="width:220px">Tema</th><th>Mensaje</th></tr></thead><tbody>
              @for (r of visibles(); track $index) {
                <tr>
                  <td class="mono" style="color:var(--muted);white-space:nowrap">{{ r.time }}</td>
                  <td>@for (t of temas(r.topics); track t) { <span class="tag" [class]="'tag ' + temaTono(t)" style="margin:1px 3px 1px 0">{{ t }}</span> }</td>
                  <td [style.color]="logTono(r.topics) === 'mal' ? '#a3102f' : ''">{{ r.message }}</td>
                </tr>
              }
            </tbody></table>
          }
        }
        @if (!filas().length) {
          <div class="vacio"><i class="pi pi-inbox"></i>{{ q() || filtro() !== 'todas' ? 'Nada coincide con el filtro.' : 'El router no tiene registros en esta tabla.' }}</div>
        }
        @if (filas().length > limite()) {
          <div class="mk-mas"><button class="mk-btn" (click)="limite.set(limite() + 300)">Mostrar 300 más <span style="color:var(--muted);font-weight:500">· {{ fmtN(filas().length - limite()) }} restantes</span></button></div>
        }
        </div>
      }
    }
  </div>

  <!-- ============ PRUEBA EN VIVO (vista de terminal) ============ -->
  @if (prueba(); as pr) {
    <div class="pm-fondo" (click)="cerrarPrueba()"></div>
    <div class="pm" role="dialog" aria-modal="true">
      <div class="pm-h">
        <span class="pm-ic"><i class="pi pi-bolt"></i></span>
        <div class="pm-tt"><b>Prueba de conexión</b><span class="mono">{{ pr.address }}</span></div>
        <div class="pm-chips">
          @if (pr['mac-address']) { <span class="tag mono">{{ pr['mac-address'] }}</span> }
          @if (pr.interface) { <span class="tag">{{ pr.interface }}</span> }
          @if (pr.contrato) { <span class="tag kx">{{ pr.contrato }} · {{ nombreCliente(pr.cliente) }}</span> }
          @if (pr.onu_estado) { <span class="tag" [class]="'tag ' + onuTono(pr.onu_estado)">ONU {{ onuTxt(pr.onu_estado) }}@if (pr.rx != null) { · {{ (+pr.rx).toFixed(1) }} dBm }</span> }
        </div>
        <button type="button" class="pm-x" (click)="cerrarPrueba()" aria-label="Cerrar"><i class="pi pi-times"></i></button>
      </div>

      <!-- Botones: que hacer -->
      <div class="tm-bar">
        <div class="tm-acc">
          <button class="tm-b" [class.on]="corrida()?.tipo === 'ping'" (click)="correr('ping')" [disabled]="enCurso()"><i class="pi pi-play"></i> Ping</button>
          <button class="tm-b" [class.on]="corrida()?.tipo === 'arp'" (click)="correr('arp')" [disabled]="enCurso() || !pr.interface" [title]="pr.interface ? 'Pregunta por la MAC en ' + pr.interface + ': sirve aunque el equipo bloquee el ping' : 'Necesita la interfaz (abra la prueba desde la tabla ARP)'"><i class="pi pi-wifi"></i> ARP-ping</button>
          <button class="tm-b" [class.on]="corrida()?.tipo === 'traceroute'" (click)="correr('traceroute')" [disabled]="enCurso()" title="Por dónde pasa el tráfico hasta esa IP, salto por salto"><i class="pi pi-directions"></i> Traceroute</button>
        </div>
        <div class="tm-op">
          <label>Cantidad
            <select [(ngModel)]="cantidad" [disabled]="enCurso()">
              <option [ngValue]="5">5</option><option [ngValue]="10">10</option><option [ngValue]="50">50</option>
              <option [ngValue]="100">100</option><option [ngValue]="600">Continuo</option>
            </select></label>
          <label>Tamaño
            <select [(ngModel)]="tamano" [disabled]="enCurso()">
              <option [ngValue]="0">normal</option><option [ngValue]="512">512 B</option><option [ngValue]="1400">1400 B</option><option [ngValue]="1500">1500 B</option>
            </select></label>
        </div>
        <div class="tm-acc" style="margin-left:auto">
          @if (enCurso()) { <button class="tm-b stop" (click)="detener()"><i class="pi pi-stop"></i> Detener</button> }
          <button class="tm-b" (click)="limpiarTerm()" [disabled]="enCurso()" title="Borrar la pantalla"><i class="pi pi-eraser"></i></button>
          <button class="tm-b" (click)="copiarTerm()" title="Copiar todo"><i class="pi" [class.pi-copy]="!copiado()" [class.pi-check]="copiado()"></i></button>
        </div>
      </div>

      <!-- Terminal -->
      <div class="tm" #tm>
        @for (l of lineasTerm(); track $index) { <div class="tl" [class]="'tl ' + l.c">{{ l.t }}</div> }
        <div class="tl pr">{{ prompt() }}<span class="cur" [class.on]="!enCurso()"></span></div>
      </div>

      <!-- Resumen de la corrida actual -->
      @if (resumen(); as r) {
        <div class="tm-res">
          <span class="ver" [class]="'ver ' + r.tono"><i class="pi" [class.pi-check-circle]="r.tono === 'ok'" [class.pi-exclamation-triangle]="r.tono === 'warn'" [class.pi-times-circle]="r.tono === 'mal'" [class.pi-spinner]="r.tono === ''" [class.spin]="r.tono === ''"></i> {{ r.txt }}</span>
          @for (k of r.kpis; track k.k) { <span class="kp"><small>{{ k.k }}</small><b [style.color]="k.c || ''">{{ k.v }}</b></span> }
        </div>
      }
      <div class="pm-desde"><i class="pi pi-info-circle"></i> Lo hace el MikroTik <b>{{ corrida()?.desde || dato()?.equipo }}</b>, no su PC. No cambia nada en el router.</div>
    </div>
  }
  `,
})
export class MikrotikPanel implements OnDestroy {
  private api = inject(NocApi);

  deviceId = input.required<number>();
  seccion = input.required<string>();

  private cache = signal<Record<string, any>>({});
  cargando = signal(false);
  error = signal('');
  q = signal('');
  filtro = signal('todas');
  orden = signal<{ k: string; asc: boolean } | null>(null);
  limite = signal(300);
  ahora = signal(Date.now());
  pings = signal<Record<string, any>>({});
  ipLibre = '';

  // cambios
  sel = signal<number | null>(null);
  dif = signal<any | null>(null);
  difErr = signal('');
  difCargando = signal(false);
  difPar = signal<{ a: any; b: any } | null>(null);

  private reloj = setInterval(() => this.ahora.set(Date.now()), 5000);
  private pedido = 0;

  private static META: Record<string, { t: string; i: string; s: string }> = {
    sistema: { t: 'RouterOS', i: 'pi-server', s: 'Datos del sistema leídos del router' },
    interfaces: { t: 'Interfaces', i: 'pi-sitemap', s: 'Puertos, VLAN y direcciones del router' },
    arp: { t: 'Tabla ARP', i: 'pi-wifi', s: 'Quién está conectado detrás de este router' },
    rutas: { t: 'Rutas', i: 'pi-directions', s: 'Tabla de ruteo (sin BGP)' },
    firewall: { t: 'Firewall', i: 'pi-shield', s: 'Reglas de filtro y NAT' },
    addresslist: { t: 'Address list', i: 'pi-list', s: 'Listas de direcciones del firewall' },
    colas: { t: 'Colas', i: 'pi-sliders-h', s: 'Límites de velocidad (simple queues)' },
    dhcp: { t: 'DHCP', i: 'pi-server', s: 'Direcciones entregadas por el router' },
    log: { t: 'Log del router', i: 'pi-file', s: 'Últimos eventos, el más nuevo arriba' },
    cambios: { t: 'Cambios de configuración', i: 'pi-history', s: 'Qué cambió entre un respaldo y otro' },
  };

  constructor() {
    effect(() => {
      const id = this.deviceId(), sec = this.seccion();
      if (!sec) return;   // en Resumen sin pestana previa: no hay nada que leer
      untracked(() => {
        this.q.set(''); this.filtro.set(sec === 'firewall' ? 'filter' : 'todas'); this.orden.set(null); this.limite.set(300);
        this.error.set('');
        const c = this.cache()[sec];
        // Lo ya leído se muestra al instante; si tiene más de un minuto se relee en silencio.
        if (!c || Date.now() - c._recibido > 60_000) this.cargar(false);
        if (sec === 'cambios' && c) this.autoElegir(c);
      });
    });
  }

  ngOnDestroy(): void { clearInterval(this.reloj); }

  meta = computed(() => MikrotikPanel.META[this.seccion()] || { t: this.seccion(), i: 'pi-circle', s: '' });
  dato = computed(() => this.cache()[this.seccion()] || null);
  edad = computed(() => {
    const d = this.dato();
    if (!d?.leido_at) return 0;
    return Math.max(0, Math.round((this.ahora() - new Date(d.leido_at).getTime()) / 1000));
  });
  subtitulo = computed(() => {
    const d = this.dato(), s = this.seccion();
    if (!d) return this.meta().s;
    const n = (x: any) => this.fmtN(+x || 0);
    switch (s) {
      case 'arp': return `${n(d.total)} entradas · ${n(d.activas)} activas · ${n(d.con_cliente)} identificadas con un cliente`;
      case 'interfaces': return `${n(d.total)} interfaces`;
      case 'rutas': return `${n(d.total)} rutas`;
      case 'firewall': return `${n(d.total)} reglas de filtro · ${n(d.nat?.length)} de NAT`;
      case 'addresslist': return `${n(d.total)} direcciones en ${n(Object.keys(d.listas || {}).length)} listas`;
      case 'colas': return `${n(d.total)} colas simples` + (d.arbol?.length ? ` · ${n(d.arbol.length)} en árbol` : '');
      case 'dhcp': return `${n(d.total)} direcciones · ${n(d.servidores?.length)} servidores`;
      case 'log': return `${n(d.total)} eventos`;
      case 'cambios': return `${n(d.respaldos?.length)} respaldos guardados`;
      default: return this.meta().s;
    }
  });
  mostrarBusqueda = computed(() => !['sistema', 'cambios'].includes(this.seccion()));
  placeholder = computed(() => ({
    arp: 'Buscar IP, MAC, cliente, contrato…', interfaces: 'Buscar interfaz, IP, comentario…', rutas: 'Buscar destino o gateway…',
    firewall: 'Buscar regla, IP, lista, comentario…', addresslist: 'Buscar dirección o comentario…', colas: 'Buscar cola o IP…',
    dhcp: 'Buscar IP, MAC o nombre…', log: 'Buscar en el log…',
  } as any)[this.seccion()] || 'Buscar…');

  // ------------------------------------------------------------------ carga
  recargar() { this.cargar(true); }

  private cargar(forzar: boolean) {
    const id = this.deviceId(), sec = this.seccion(), n = ++this.pedido;
    this.cargando.set(true);
    const req = sec === 'cambios' ? this.api.mkCambios(id) : this.api.mkLeer(id, sec, forzar);
    req.subscribe({
      next: (d) => {
        d = { ...(d || {}), _recibido: Date.now() };
        if (sec === 'cambios') d.leido_at = new Date().toISOString();
        this.cache.update((c) => ({ ...c, [sec]: d }));
        if (n === this.pedido) { this.cargando.set(false); this.error.set(''); }
        if (sec === 'cambios' && this.seccion() === 'cambios') this.autoElegir(d);
      },
      error: (e: any) => {
        if (n !== this.pedido) return;
        this.cargando.set(false);
        this.error.set(e?.error?.mensaje || e?.message || 'Error desconocido');
      },
    });
  }

  // ------------------------------------------------------------------ filtros
  setFiltro(k: string) { this.filtro.set(k); this.limite.set(300); }

  private base = computed<any[]>(() => {
    const d = this.dato(), s = this.seccion();
    if (!d) return [];
    if (s === 'firewall') return this.filtro() === 'nat' ? (d.nat || []) : (d.filas || []);
    return d.filas || [];
  });

  chips = computed<Chip[]>(() => {
    const d = this.dato(), s = this.seccion(), f: any[] = d?.filas || [];
    if (!d) return [];
    const c = (p: (r: any) => boolean) => f.filter(p).length;
    switch (s) {
      case 'arp': return [
        { k: 'todas', t: 'Todas', n: f.length },
        { k: 'activa', t: 'Activas', n: c((r) => r.estado === 'activa'), tono: 'ok' },
        { k: 'quieta', t: 'Sin tráfico reciente', n: c((r) => r.estado === 'quieta'), tono: 'warn' },
        { k: 'sin_respuesta', t: 'No responden', n: c((r) => r.estado === 'sin_respuesta'), tono: 'mal' },
        { k: 'cliente', t: 'Con cliente', n: c((r) => !!r.cliente), tono: 'kx' },
        { k: 'sincliente', t: 'Sin identificar', n: c((r) => !r.cliente), tono: 'gris' },
      ];
      case 'interfaces': return [
        { k: 'todas', t: 'Todas', n: f.length },
        { k: 'arriba', t: 'Con enlace', n: c((r) => this.ifTono(r) === 'ok'), tono: 'ok' },
        { k: 'abajo', t: 'Sin enlace', n: c((r) => this.ifTono(r) === 'mal'), tono: 'mal' },
        { k: 'deshab', t: 'Deshabilitadas', n: c((r) => this.tiene(r, 'X')), tono: 'gris' },
      ];
      case 'rutas': return [
        { k: 'todas', t: 'Todas', n: f.length },
        { k: 'activas', t: 'Activas', n: c((r) => this.tiene(r, 'A')), tono: 'ok' },
        { k: 'inactivas', t: 'Inactivas', n: c((r) => !this.tiene(r, 'A')), tono: 'gris' },
        { k: 'estaticas', t: 'Estáticas', n: c((r) => this.rutaTipo(r) === 'estática'), tono: 'kx' },
        { k: 'conectadas', t: 'Conectadas', n: c((r) => this.rutaTipo(r) === 'conectada') },
      ];
      case 'firewall': return [
        { k: 'filter', t: 'Filtro', n: f.length },
        { k: 'nat', t: 'NAT', n: (d.nat || []).length },
      ];
      case 'addresslist': return [
        { k: 'todas', t: 'Todas', n: f.length },
        ...Object.entries(d.listas || {}).map(([k, n]) => ({ k: 'l:' + k, t: k, n: n as number, tono: 'kx' as const })),
      ];
      case 'colas': return [
        { k: 'todas', t: 'Todas', n: f.length },
        { k: 'activas', t: 'Activas', n: c((r) => !this.tiene(r, 'X')), tono: 'ok' },
        { k: 'deshab', t: 'Deshabilitadas', n: c((r) => this.tiene(r, 'X')), tono: 'gris' },
      ];
      case 'dhcp': return [
        { k: 'todas', t: 'Todas', n: f.length },
        { k: 'bound', t: 'Asignadas', n: c((r) => r.status === 'bound'), tono: 'ok' },
        { k: 'otras', t: 'Esperando', n: c((r) => r.status !== 'bound' && !this.tiene(r, 'B')), tono: 'gris' },
        { k: 'estaticas', t: 'Estáticas', n: c((r) => !this.tiene(r, 'D')), tono: 'kx' },
        { k: 'bloq', t: 'Bloqueadas', n: c((r) => this.tiene(r, 'B')), tono: 'mal' },
      ];
      case 'log': return [
        { k: 'todas', t: 'Todo', n: f.length },
        { k: 'error', t: 'Errores', n: c((r) => this.logTono(r.topics) === 'mal'), tono: 'mal' },
        { k: 'warning', t: 'Avisos', n: c((r) => this.logTono(r.topics) === 'warn'), tono: 'warn' },
        { k: 'account', t: 'Ingresos', n: c((r) => (r.topics || '').includes('account')), tono: 'kx' },
      ];
      default: return [];
    }
  });

  private pasa(r: any, f: string): boolean {
    if (f === 'todas' || f === 'filter' || f === 'nat') return true;
    switch (this.seccion()) {
      case 'arp': return f === 'cliente' ? !!r.cliente : f === 'sincliente' ? !r.cliente : r.estado === f;
      case 'interfaces': return f === 'deshab' ? this.tiene(r, 'X') : f === 'arriba' ? this.ifTono(r) === 'ok' : this.ifTono(r) === 'mal';
      case 'rutas': return f === 'activas' ? this.tiene(r, 'A') : f === 'inactivas' ? !this.tiene(r, 'A')
        : f === 'estaticas' ? this.rutaTipo(r) === 'estática' : this.rutaTipo(r) === 'conectada';
      case 'addresslist': return f.startsWith('l:') ? r.list === f.slice(2) : true;
      case 'colas': return f === 'deshab' ? this.tiene(r, 'X') : !this.tiene(r, 'X');
      case 'dhcp': return f === 'bound' ? r.status === 'bound' : f === 'estaticas' ? !this.tiene(r, 'D')
        : f === 'bloq' ? this.tiene(r, 'B') : (r.status !== 'bound' && !this.tiene(r, 'B'));
      case 'log': return f === 'account' ? (r.topics || '').includes('account') : this.logTono(r.topics) === (f === 'error' ? 'mal' : 'warn');
    }
    return true;
  }

  filas = computed<any[]>(() => {
    const f = this.filtro(), q = this.q().trim().toLowerCase();
    let rows = this.base().filter((r) => this.pasa(r, f));
    if (q) rows = rows.filter((r) => this.texto(r).includes(q));
    const o = this.orden();
    if (o) {
      const k = o.k, s = o.asc ? 1 : -1;
      rows = [...rows].sort((a, b) => this.cmp(this.valor(a, k), this.valor(b, k)) * s);
    }
    return rows;
  });
  visibles = computed(() => this.filas().slice(0, this.limite()));

  private texto(r: any): string {
    let t = '';
    for (const k in r) { const v = r[k]; if (v != null && typeof v !== 'object') t += ' ' + v; else if (Array.isArray(v)) t += ' ' + v.join(' '); }
    return t.toLowerCase();
  }

  ordenar(k: string) {
    const o = this.orden();
    this.orden.set(o?.k === k ? (o.asc ? { k, asc: false } : null) : { k, asc: true });
  }
  flecha(k: string) { const o = this.orden(); return o?.k === k ? (o.asc ? ' ▲' : ' ▼') : ''; }
  private valor(r: any, k: string): any {
    if (k === '_est') return this.ifTono(r);
    if (k === '_act') return this.tiene(r, 'A') ? 0 : 1;
    if (k === '_tabla') return r['routing-table'] || r['routing-mark'] || 'main';
    if (k === 'estado') return ['sin_respuesta', 'quieta', 'activa', 'invalida', 'deshabilitada'].indexOf(r.estado);
    return r[k];
  }
  private cmp(a: any, b: any): number {
    if (a == null || a === '') return 1;
    if (b == null || b === '') return -1;
    const ia = this.ipNum(a), ib = this.ipNum(b);
    if (ia != null && ib != null) return ia - ib;
    const na = +a, nb = +b;
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return String(a).localeCompare(String(b), 'es', { numeric: true });
  }
  private ipNum(v: any): number | null {
    const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)/.exec(String(v));
    return m ? ((+m[1] * 256 + +m[2]) * 256 + +m[3]) * 256 + +m[4] : null;
  }

  // ------------------------------------------------------------------ ping
  probar(ip: string, interfaz?: string) {
    if (!ip) return;
    this.pings.update((p) => ({ ...p, [ip]: { cargando: true } }));
    this.api.mkPing(this.deviceId(), ip, interfaz || '').subscribe({
      next: (r) => this.pings.update((p) => ({ ...p, [ip]: r })),
      error: (e: any) => this.pings.update((p) => ({ ...p, [ip]: { error: e?.error?.mensaje || e?.message || 'falló' } })),
    });
  }
  probarLibre() {
    const ip = this.ipLibre.trim();
    if (!ip) return;
    const fila = (this.dato()?.filas || []).find((r: any) => r.address === ip);
    this.abrirPrueba(fila || { address: ip });
  }

  // ------------------------------------------------------------------ prueba en vivo
  /** Fila (de la tabla ARP o una IP suelta) que se esta probando. */
  prueba = signal<any | null>(null);
  /** Corridas en pantalla (como el historial de la terminal). La ultima es la actual. */
  corridas = signal<any[]>([]);
  // equal:false -> la corrida se modifica en el lugar (llegan filas); asi avisa igual a quien la mira.
  corrida = computed(() => { const c = this.corridas(); return c.length ? c[c.length - 1] : null; }, { equal: () => false });
  enCurso = computed(() => !!this.corrida() && !this.corrida().fin);
  cantidad = 10;
  tamano = 0;
  copiado = signal(false);
  private sondeo: any;
  @ViewChild('tm') tmRef?: ElementRef<HTMLDivElement>;

  abrirPrueba(r: any) {
    this.prueba.set(r);
    this.corridas.set([]);
    this.cantidad = 10; this.tamano = 0;
    this.correr('ping', 5);
  }
  verPrueba(r: any) { this.abrirPrueba(r); }
  cerrarPrueba() { if (this.enCurso()) this.detener(); clearTimeout(this.sondeo); this.prueba.set(null); }

  correr(tipo: string, cant?: number) {
    const pr = this.prueba();
    if (!pr || this.enCurso()) return;
    const n = cant ?? this.cantidad;
    const c: any = { tipo, filas: [], fin: false, comando: '', desde: '', error: '', id: '' };
    this.corridas.update((l) => [...l, c]);
    this.api.mkPruebaIniciar(this.deviceId(), tipo, pr.address, pr.interface || '', n, tipo === 'ping' ? this.tamano : 0).subscribe({
      next: (r) => { this.absorber(c, r); this.seguir(c); },
      error: (e: any) => { c.fin = true; c.error = e?.error?.mensaje || e?.message || 'falló'; this.refrescar(); },
    });
  }

  private seguir(c: any) {
    clearTimeout(this.sondeo);
    if (c.fin || !this.prueba()) { this.alTerminar(c); return; }
    this.sondeo = setTimeout(() => {
      this.api.mkPruebaVer(this.deviceId(), c.id, c.filas.length).subscribe({
        next: (r) => { this.absorber(c, r); this.seguir(c); },
        error: (e: any) => { c.fin = true; c.error = e?.error?.mensaje || e?.message || 'se perdió la prueba'; this.refrescar(); },
      });
    }, 700);
  }

  private absorber(c: any, r: any) {
    c.id = r.id; c.comando = r.comando; c.desde = r.desde; c.fin = !!r.fin; c.detenida = !!r.detenida;
    if (r.error) c.error = r.error;
    if (r.filas?.length) c.filas = [...c.filas, ...r.filas];
    this.refrescar();
  }

  private refrescar() {
    this.corridas.update((l) => [...l]);
    setTimeout(() => { const el = this.tmRef?.nativeElement; if (el) el.scrollTop = el.scrollHeight; });
  }

  /** Al terminar un ping, la fila de la tabla ARP muestra el resultado (como antes). */
  private alTerminar(c: any) {
    const pr = this.prueba();
    if (!pr || c.tipo === 'traceroute' || !c.filas.length) return;
    const u = c.filas[c.filas.length - 1];
    const res = { ok: +u.received > 0, enviados: +u.sent || 0, recibidos: +u.received || 0, perdida: +String(u['packet-loss'] || 0).replace('%', ''), avg: u['avg-rtt'] };
    this.pings.update((p) => {
      const viejo = p[pr.address] || {};
      return { ...p, [pr.address]: { ...viejo, [c.tipo === 'arp' ? 'arp' : 'icmp']: res, leido_at: new Date().toISOString(), via: 'api' } };
    });
  }

  detener() {
    const c = this.corrida();
    if (!c?.id) return;
    this.api.mkPruebaDetener(this.deviceId(), c.id).subscribe({ next: () => {}, error: () => {} });
  }
  limpiarTerm() { this.corridas.set([]); }
  copiarTerm() {
    const txt = [...this.lineasTerm().map((l) => l.t), this.prompt()].join('\n');
    try { navigator.clipboard.writeText(txt); this.copiado.set(true); setTimeout(() => this.copiado.set(false), 1500); } catch { /* sin portapapeles */ }
  }

  prompt = computed(() => {
    const u = String(this.dato()?.acceso || 'noc-api').split(' ')[0];
    const eq = this.corrida()?.desde || this.dato()?.equipo || 'router';
    return `[${u}@${eq}] > `;
  });

  /** Texto de la terminal, armado como lo muestra RouterOS. */
  lineasTerm = computed<{ t: string; c: string }[]>(() => {
    const out: { t: string; c: string }[] = [];
    const L = (t: string, c = '') => out.push({ t, c });
    const pad = (v: any, n: number, izq = false) => { const s = String(v ?? ''); return izq ? s.padStart(n) : s.padEnd(n); };
    for (const c of this.corridas()) {
      L(this.prompt() + (c.comando || (c.tipo === 'traceroute' ? '/tool traceroute' : '/ping')), 'cmd');
      if (c.tipo === 'traceroute') {
        L(' #  ' + pad('ADDRESS', 18) + pad('LOSS', 7) + pad('SENT', 6) + pad('LAST', 10) + pad('AVG', 9) + pad('BEST', 9) + pad('WORST', 9) + 'STATUS', 'hd');
        for (const [i, h] of this.saltos(c.filas).entries()) {
          const perd = parseFloat(String(h.loss || '0'));
          L(pad(i + 1, 2, true) + '  ' + pad(h.address || '*', 18) + pad(h.loss ?? '', 7) + pad(h.sent ?? '', 6) + pad(h.last ?? '', 10) + pad(h.avg ?? '', 9) + pad(h.best ?? '', 9) + pad(h.worst ?? '', 9) + (h.status || ''),
            !h.address ? 'mal' : perd >= 50 ? 'mal' : perd > 0 ? 'warn' : '');
        }
      } else {
        L('  SEQ ' + pad('HOST', 41) + pad('SIZE', 5, true) + pad('TTL', 4, true) + ' ' + pad('TIME', 11) + 'STATUS', 'hd');
        for (const f of c.filas) {
          const ok = !!f.time && !f.status;
          L(pad(f.seq ?? '', 5, true) + ' ' + pad(f.host || f.address || '', 41) + pad(f.size ?? '', 5, true) + pad(f.ttl ?? '', 4, true) + ' ' + pad(f.time ?? '', 11) + (f.status || f['mac-address'] || ''), ok ? '' : 'mal');
        }
        const u = c.filas[c.filas.length - 1];
        if (u && u.sent) {
          L(`    sent=${u.sent} received=${u.received ?? 0} packet-loss=${u['packet-loss'] ?? 0}%` + (u['min-rtt'] ? ` min-rtt=${u['min-rtt']} avg-rtt=${u['avg-rtt']} max-rtt=${u['max-rtt']}` : ''), 'sum');
        }
      }
      if (c.detenida) L('-- detenido por el usuario --', 'warn');
      if (c.error) L('failure: ' + c.error, 'mal');
    }
    return out;
  });

  /** Traceroute: RouterOS manda la tabla entera varias veces; se queda la ultima vuelta. */
  private saltos(filas: any[]): any[] {
    if (!filas.length) return [];
    if (filas.some((f) => f['.section'] != null)) {
      const ult = filas[filas.length - 1]['.section'];
      return filas.filter((f) => f['.section'] === ult);
    }
    return filas;
  }

  resumen = computed(() => {
    const c = this.corrida();
    if (!c) return null;
    if (c.tipo === 'traceroute') {
      const h = this.saltos(c.filas);
      const ult = h[h.length - 1];
      const llego = ult && ult.address === this.prueba()?.address;
      return { tono: !c.fin ? '' : llego ? 'ok' : 'warn', txt: !c.fin ? 'Trazando la ruta…' : llego ? (h.length === 1 ? 'Llega directo (1 salto)' : `Llega en ${h.length} saltos`) : 'No se llegó hasta la IP',
        kpis: [{ k: 'Saltos', v: String(h.length) }] };
    }
    const u = c.filas[c.filas.length - 1] || {};
    const env = +u.sent || 0, rec = +u.received || 0, per = +String(u['packet-loss'] || 0).replace('%', '');
    const tono = !c.fin && !env ? '' : rec === 0 ? 'mal' : per > 0 ? 'warn' : 'ok';
    const txt = !c.fin && !env ? 'Probando…'
      : rec === 0 ? (c.tipo === 'arp' ? 'No contesta ni por ARP: apagado o desconectado' : 'No responde el ping')
      : per > 0 ? `Responde, pero pierde paquetes (${per}%)`
      : c.tipo === 'arp' ? 'Está conectado (contesta por ARP)' : 'Responde bien';
    return { tono, txt, kpis: [
      { k: 'Enviados', v: String(env) }, { k: 'Recibidos', v: String(rec) },
      { k: 'Pérdida', v: per + '%', c: per > 0 ? 'var(--red)' : '#0b7a3b' },
      { k: 'Promedio', v: u['avg-rtt'] || '—' },
    ] };
  });
  pingTono(p: any): string {
    if (p?.cargando) return '';
    if (p?.error && !p.icmp) return 'mal';
    if (p?.icmp?.ok) return 'ok';
    if (p?.arp?.ok) return 'warn';
    return 'mal';
  }
  pingTxt(p: any): string {
    if (p?.cargando) return 'probando…';
    if (p?.error && !p.icmp) return p.error;
    const i = p?.icmp, a = p?.arp;
    if (i?.ok) return `Responde · ${i.recibidos}/${i.enviados}${i.avg ? ' · ' + i.avg : ''}`;
    if (a?.ok) return `Responde solo ARP (bloquea ping)`;
    return 'No responde';
  }
  pingDetalle(p: any): string {
    const i = p?.icmp, a = p?.arp;
    let t = i ? `Ping: ${i.recibidos ?? 0}/${i.enviados ?? 0} recibidos, pérdida ${i.perdida ?? '?'}%` : '';
    if (a) t += `\nARP-ping: ${a.recibidos ?? 0}/${a.enviados ?? 0}`;
    if (i?.error) t += `\n${i.error}`;
    return t;
  }

  // ------------------------------------------------------------------ cambios
  private autoElegir(d: any) {
    if (this.sel() != null) return;
    const r = (d?.respaldos || []).find((x: any) => x.legible);
    if (r) this.elegir(r.id);
  }
  elegir(id: number) {
    const lista: any[] = this.dato()?.respaldos || this.cache()['cambios']?.respaldos || [];
    const i = lista.findIndex((x) => x.id === id);
    if (i < 0) return;
    this.sel.set(id);
    const ant = lista.slice(i + 1).find((x) => x.legible);
    this.dif.set(null); this.difErr.set('');
    if (!ant) { this.difErr.set('Es el respaldo más antiguo que se puede leer: no hay con qué compararlo.'); return; }
    this.difPar.set({ a: ant, b: lista[i] });
    this.difCargando.set(true);
    this.api.mkDiferencia(this.deviceId(), ant.id, id).subscribe({
      next: (r) => { this.difCargando.set(false); this.dif.set(r); },
      error: (e: any) => { this.difCargando.set(false); this.difErr.set(e?.error?.mensaje || e?.message || 'No se pudo comparar.'); },
    });
  }

  // ------------------------------------------------------------------ formato
  tiene(r: any, f: string): boolean { return String(r?._f || '').includes(f); }
  ifTono(r: any): string { return this.tiene(r, 'X') ? 'gris' : this.tiene(r, 'R') ? 'ok' : 'mal'; }
  ifTxt(r: any): string { return this.tiene(r, 'X') ? 'Deshabilitada' : this.tiene(r, 'R') ? 'Con enlace' : 'Sin enlace'; }
  arpTono(e: string): string { return e === 'activa' ? 'ok' : e === 'quieta' ? 'warn' : e === 'sin_respuesta' ? 'mal' : 'gris'; }
  arpTxt(e: string): string {
    return ({ activa: 'Activa', quieta: 'Sin tráfico reciente', sin_respuesta: 'No responde', deshabilitada: 'Deshabilitada', invalida: 'Inválida' } as any)[e] || e;
  }
  arpAyuda(r: any): string {
    const st = r.status ? `Estado en el router: ${r.status}. ` : '';
    return st + ({
      activa: 'El router habló con este equipo hace poco.',
      quieta: 'El equipo estuvo conectado pero no ha tenido tráfico en los últimos minutos.',
      sin_respuesta: 'El router preguntó por esta IP y nadie contestó.',
    } as any)[r.estado] || st;
  }
  rutaTipo(r: any): string {
    const f = String(r?._f || '');
    // RouterOS 6 usa C/S en mayúscula; el 7, c/s en minúscula.
    if (/[cC]/.test(f)) return 'conectada';
    if (/[sS]/.test(f)) return 'estática';
    if (f.includes('o')) return 'OSPF';
    if (f.includes('d')) return 'DHCP';
    if (f.includes('v')) return 'VPN';
    if (f.includes('D')) return 'dinámica';
    return 'estática';
  }
  accionTono(a: string): string {
    return a === 'accept' ? 'ok' : (a === 'drop' || a === 'reject' || a === 'tarpit') ? 'mal'
      : (a === 'dst-nat' || a === 'src-nat' || a === 'masquerade' || a === 'netmap' || a === 'redirect') ? 'az' : '';
  }
  onuTono(s: string): string { const v = (s || '').toLowerCase(); return v === 'working' ? 'ok' : v === 'los' ? 'mal' : 'warn'; }
  onuTxt(s: string): string { const v = (s || '').toLowerCase(); return v === 'working' ? 'en línea' : v === 'los' ? 'LOS' : v === 'offline' ? 'apagada' : s; }
  rxColor(rx: number): string { return rx > -25 ? '#0b7a3b' : rx > -27 ? '#a86b00' : 'var(--red)'; }
  nombreCliente(n: string): string {
    const p = String(n || '').split(/-{3,}/).map((x) => x.trim()).filter(Boolean);
    return p.length >= 2 ? p[1] : String(n || '').replace(/^\S+\s*/, '');
  }
  temas(t: string): string[] { return String(t || '').split(',').filter(Boolean); }
  temaTono(t: string): string { return (t === 'error' || t === 'critical') ? 'mal' : t === 'warning' ? 'warn' : t === 'account' ? 'kx' : ''; }
  logTono(t: string): string {
    const v = String(t || '');
    return /error|critical/.test(v) ? 'mal' : v.includes('warning') ? 'warn' : '';
  }
  velocidad(ml: string, i: number): string {
    if (!ml) return '—';
    const p = String(ml).split('/');
    const v = p[i] ?? '';
    return !v || v === '0' ? 'sin límite' : v.replace(/(\d)([kKMG])$/, '$1 $2') + 'bps';
  }
  uptime(u: string): string {
    if (!u) return '—';
    const g = (re: RegExp) => { const m = re.exec(u); return m ? +m[1] : 0; };
    const w = g(/(\d+)w/), d = g(/(\d+)d/);
    let h = g(/(\d+)h/);
    const hms = /(\d+):(\d+):(\d+)/.exec(u);
    if (hms) h = +hms[1];
    const dias = w * 7 + d;
    return dias > 0 ? `${dias} d ${h} h` : (h > 0 ? `${h} h` : u);
  }
  private bytes(s: string): number | null {
    const m = /([\d.]+)\s*(KiB|MiB|GiB|B)?/i.exec(String(s || ''));
    if (!m) return null;
    const f: any = { kib: 1024, mib: 1024 ** 2, gib: 1024 ** 3, b: 1 };
    return +m[1] * (f[(m[2] || 'b').toLowerCase()] || 1);
  }
  uso(libre: string, total: string): number {
    const l = this.bytes(libre), t = this.bytes(total);
    return l == null || !t ? 0 : Math.round((1 - l / t) * 100);
  }
  usoTxt(libre: string, total: string): string { return this.bytes(total) ? this.uso(libre, total) + '% usado' : '—'; }
  pct(s: string): number { const m = /(\d+)/.exec(String(s || '')); return m ? Math.min(100, +m[1]) : 0; }
  colorPct(p: number): string { return p >= 90 ? 'var(--red)' : p >= 75 ? 'var(--amber)' : 'var(--green)'; }
  fmtN(n: number): string { return (n ?? 0).toLocaleString('es-EC'); }
  kb(b: number): string { return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.round((b || 0) / 1024) + ' KB'; }
  haceTxt(s: number): string {
    if (s < 10) return 'recién';
    if (s < 60) return `hace ${s} s`;
    const m = Math.round(s / 60);
    return m < 60 ? `hace ${m} min` : `hace ${Math.round(m / 60)} h`;
  }
  haceIso(iso: string): string {
    if (!iso) return '—';
    return this.haceTxt(Math.max(0, Math.round((this.ahora() - new Date(iso).getTime()) / 1000)));
  }
  fechaHora(v: any): string {
    if (!v) return '—';
    const t = new Date(v);
    if (isNaN(t.getTime())) return String(v);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(t.getDate())}/${p(t.getMonth() + 1)}/${t.getFullYear()} ${p(t.getHours())}:${p(t.getMinutes())}`;
  }
}
