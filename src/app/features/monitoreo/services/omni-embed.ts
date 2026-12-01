import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SopPanelApi } from './sop-panel.api';

/**
 * Omni embebido en klaxmap (mismo protocolo que kx_omniLlamar / kx_omniWhatsapp del legacy):
 * el iframe carga {omni}/softphone, pide un code de un solo uso ('need-code'), klaxapi lo genera
 * con el secreto del servidor y se le devuelve por postMessage.
 *
 *  - Softphone: widget flotante colgado del <body> (sobrevive a la navegación interna).
 *  - Chat del cliente: iframe EN LÍNEA dentro del ticket ({@link urlChat}). Omni abre la bandeja
 *    en modo «solo conversación» (sin lista ni menú), con el historial del número y el composer.
 *
 * Cada iframe de Omni lleva `data-kx-omni` ("phone" | "chat"): así se sabe a quién contestar.
 */
@Injectable({ providedIn: 'root' })
export class OmniEmbed {
  private api = inject(SopPanelApi);
  private base = '';
  private origin = '';
  private cargado = false;
  private listo = false;
  private pendiente: string | null = null;
  private escuchando = false;
  /** Estado de la llamada (ringing/calling/active/ended/idle). */
  estado = signal('');
  /** Estado del chat embebido: cargando → listo, o error con su mensaje. */
  chatEstado = signal<'cargando' | 'listo' | 'error'>('cargando');
  chatError = signal('');
  /** Omni pidió abrir el «Contactar» del ticket (su botón Llamar, embebido). Cuenta las veces. */
  pideContactar = signal(0);
  /** El cliente nunca escribió por WhatsApp (respuesta del modo «existente»): null = aún no se sabe. */
  sinChat = signal<boolean | null>(null);
  /** Última acción ejecutada desde la botonera de Omni (Reconectar, Reiniciar ONU…). */
  accion = signal<{ accion: string; ok: boolean; mensaje: string; n: number } | null>(null);
  private nAccion = 0;
  /** «Anotar en el ticket» desde la ficha técnica de Omni: texto para Diagnóstico/Nota. */
  anotar = signal<{ texto: string; n: number } | null>(null);
  private nAnotar = 0;
  private esperaChat: any = null;

  /** Si el iframe del chat no contesta en 20 s, se muestra el motivo (con Reintentar) en vez de girar para siempre. */
  private esperar(base: string) {
    clearTimeout(this.esperaChat);
    this.esperaChat = setTimeout(() => {
      if (this.chatEstado() !== 'cargando') return;
      this.chatEstado.set('error');
      this.chatError.set('Omni no respondió (' + base + '). Revise que Omni esté levantado (frontend y backend).');
    }, 20000);
  }

  static numero(n: string): string {
    let d = ('' + (n || '')).replace(/[^0-9]/g, '');
    if (!d) return '';
    if (d.startsWith('593')) d = d.substring(3);
    if (d.charAt(0) !== '0') d = '0' + d;
    return d;
  }

  private async resolver(): Promise<string> {
    if (this.base) return this.base;
    const r = await firstValueFrom(this.api.omniCode());
    this.base = String(r.data.omni_url || '').replace(/\/+$/, '');
    try { this.origin = new URL(this.base).origin; } catch { this.origin = location.origin; }
    return this.base;
  }

  private escuchar() {
    if (this.escuchando) return;
    this.escuchando = true;
    window.addEventListener('message', (ev) => this.mensaje(ev));
  }

  private frameDe(ev: MessageEvent): HTMLIFrameElement | null {
    const frames = Array.from(document.querySelectorAll('iframe[data-kx-omni]')) as HTMLIFrameElement[];
    return frames.find((f) => f.contentWindow === ev.source) || null;
  }

  private mensaje(ev: MessageEvent) {
    const d: any = ev.data;
    if (!d || typeof d.kxOmni === 'undefined') return;
    if (this.origin && ev.origin !== this.origin) return;
    const frame = this.frameDe(ev);
    if (!frame) return;
    const tipo = frame.getAttribute('data-kx-omni');

    if (d.kxOmni === 'need-code') {
      firstValueFrom(this.api.omniCode())
        .then((r) => frame.contentWindow?.postMessage({ kxOmni: 'code', code: r.data.code }, this.origin || '*'))
        .catch((e) => frame.contentWindow?.postMessage({ kxOmni: 'code-error', mensaje: e?.message || 'No se pudo generar el acceso.' }, this.origin || '*'));
      return;
    }
    if ((tipo === 'chat' || tipo === 'ficha') && d.kxOmni === 'anotar' && d.texto) {
      this.anotar.set({ texto: String(d.texto).slice(0, 1500), n: ++this.nAnotar });
      return;
    }
    if (tipo === 'ficha') return; // la ficha del cliente solo necesita el code
    if (tipo === 'chat') {
      if (d.kxOmni === 'ready') { clearTimeout(this.esperaChat); this.chatEstado.set('listo'); }
      if (d.kxOmni === 'error') { this.chatEstado.set('error'); this.chatError.set(d.mensaje || 'No se pudo abrir el chat.'); }
      if (d.kxOmni === 'contactar') this.pideContactar.update((n) => n + 1);
      if (d.kxOmni === 'sin-chat') this.sinChat.set(true);
      if (d.kxOmni === 'con-chat') this.sinChat.set(false);
      if (d.kxOmni === 'accion' && d.accion) this.accion.set({ accion: String(d.accion), ok: !!d.ok, mensaje: String(d.mensaje || ''), n: ++this.nAccion });
      return;
    }
    if (d.kxOmni === 'registered') {
      this.listo = !!d.ok;
      if (d.ok && this.pendiente) {
        frame.contentWindow?.postMessage({ kxOmni: 'dial', numero: this.pendiente }, this.origin || '*');
        this.pendiente = null;
      }
    } else if (d.kxOmni === 'status') {
      this.estado.set(d.state || '');
    } else if (d.kxOmni === 'size' && typeof d.height === 'number') {
      frame.style.height = Math.max(56, Math.min(d.height, Math.floor(window.innerHeight * 0.9))) + 'px';
    }
  }

  // ---------------------------------------------------------------- softphone (flotante)
  private softphone(): HTMLElement {
    let m = document.getElementById('kxmOmniModal');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'kxmOmniModal';
    m.style.cssText = 'position:fixed;right:0;top:50%;z-index:99999;display:none;align-items:center;transform:translate(0,-50%);transition:transform .22s ease';
    m.innerHTML =
      '<button type="button" id="kxmOmniTab" title="Ocultar / mostrar" style="width:22px;height:66px;border:0;cursor:pointer;' +
      'background:linear-gradient(135deg,#7b0061,#921f54);color:#fff;border-radius:10px 0 0 10px;box-shadow:-4px 0 16px rgba(15,23,42,.18);' +
      'font:700 15px system-ui,sans-serif;display:flex;align-items:center;justify-content:center">›</button>' +
      '<iframe id="kxmOmniFrame" data-kx-omni="phone" allow="microphone; autoplay" style="border:0;width:320px;height:120px;display:block;background:#fff;' +
      'border-radius:12px 0 0 12px;box-shadow:0 16px 44px rgba(15,23,42,.22);transition:height .12s ease"></iframe>';
    document.body.appendChild(m);
    const tab = document.getElementById('kxmOmniTab')!;
    tab.onclick = () => {
      const oculto = m!.getAttribute('data-oculto') === '1';
      const w = (document.getElementById('kxmOmniFrame')?.offsetWidth || 320) + 2;
      m!.style.transform = oculto ? 'translate(0,-50%)' : `translate(${w}px,-50%)`;
      m!.setAttribute('data-oculto', oculto ? '0' : '1');
      tab.innerHTML = oculto ? '›' : '‹';
    };
    this.escuchar();
    return m;
  }

  /** Marca el número en el softphone de Omni. Lanza error si Omni no está disponible. */
  async llamar(numero: string): Promise<void> {
    const n = OmniEmbed.numero(numero);
    if (!n) throw new Error('Número inválido para llamar.');
    const m = this.softphone();
    m.style.display = 'flex';
    m.style.transform = 'translate(0,-50%)';
    m.setAttribute('data-oculto', '0');
    this.pendiente = n;
    const frame = document.getElementById('kxmOmniFrame') as HTMLIFrameElement;
    if (this.cargado) {
      if (this.listo) { frame.contentWindow?.postMessage({ kxOmni: 'dial', numero: n }, this.origin || '*'); this.pendiente = null; }
      return;
    }
    this.cargado = true;
    try {
      const base = await this.resolver();
      frame.src = base + '/softphone?parent=' + encodeURIComponent(location.origin);
    } catch (e) {
      this.cargado = false;
      throw e;
    }
  }

  // ---------------------------------------------------------------- chat del cliente (en línea)
  /**
   * Dirección del iframe del chat de WhatsApp de ese número en Omni (bandeja «solo conversación»:
   * historial completo, plantillas, adjuntos y caja de escritura). Si viene `texto`, aparece ya
   * escrito en la caja; no se envía solo. El iframe que la use debe llevar `data-kx-omni="chat"`.
   */
  async urlChat(numero: string, contrato: number | string, texto = '', vista: 'chat' | 'ficha' | 'completa' = 'chat'): Promise<string> {
    const n = OmniEmbed.numero(numero);
    if (!n) throw new Error('Número inválido para el chat.');
    this.escuchar();
    if (vista !== 'ficha') { this.chatEstado.set('cargando'); this.chatError.set(''); this.sinChat.set(false); }
    let destino = '/bandeja?tel=' + encodeURIComponent(n) + '&contratoId=' + encodeURIComponent(String(contrato || '')) + '&accion=whatsapp'
      // vista: 'chat' = solo la conversación; 'ficha' = solo la botonera del cliente (Cliente,
      // Servicio, Tickets, Estado de cuenta, Equipos); 'completa' = las dos juntas, como en Omni.
      + '&vista=' + vista;
    const t = (texto || '').trim();
    if (t) destino += '&texto=' + encodeURIComponent(t.substring(0, 900));
    const base = await this.resolver();
    if (vista !== 'ficha') this.esperar(base);
    return base + '/softphone?to=' + encodeURIComponent(destino) + '&parent=' + encodeURIComponent(location.origin);
  }

  /**
   * Chat del cliente SOLO si ya existe: Omni busca la última conversación del contrato o de sus
   * números y la abre; si el cliente nunca escribió no crea nada y avisa ({@link sinChat}).
   */
  async urlChatCliente(contrato: number | string, numeros: string[]): Promise<string> {
    this.escuchar();
    this.chatEstado.set('cargando');
    this.chatError.set('');
    this.sinChat.set(null);
    const tels = numeros.map((n) => OmniEmbed.numero(n)).filter(Boolean).join(',');
    const destino = '/bandeja?existente=1&contratoId=' + encodeURIComponent(String(contrato || '')) + '&tels=' + encodeURIComponent(tels) + '&vista=completa';
    const base = await this.resolver();
    this.esperar(base);
    return base + '/softphone?to=' + encodeURIComponent(destino) + '&parent=' + encodeURIComponent(location.origin);
  }
}
