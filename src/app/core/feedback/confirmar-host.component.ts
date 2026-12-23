import { Component, HostListener, inject } from '@angular/core';
import { ConfirmarService } from './confirmar.service';

/** Modal del confirmador global. Se monta una sola vez en la raíz de la app. */
@Component({
  selector: 'app-confirmar-host',
  standalone: true,
  template: `
    @if (svc.actual(); as c) {
      <div class="cf-fondo" (click)="c.responder(false)"></div>
      <div class="cf" role="alertdialog" aria-modal="true">
        <div class="cf-ic" [class.peligro]="c.peligro"><i class="pi" [class.pi-trash]="c.peligro" [class.pi-question-circle]="!c.peligro"></i></div>
        <div class="cf-tx">
          <b>{{ c.titulo }}</b>
          <span>{{ c.texto }}</span>
        </div>
        <div class="cf-acc">
          <button type="button" class="cf-b" (click)="c.responder(false)">Cancelar</button>
          <button type="button" class="cf-b si" [class.peligro]="c.peligro" (click)="c.responder(true)" #si>{{ c.boton || 'Sí, continuar' }}</button>
        </div>
      </div>
    }
  `,
  styles: [`
    .cf-fondo{position:fixed;inset:0;background:rgba(23,16,30,.45);z-index:100100;animation:cfIn .12s ease-out}
    .cf{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:100101;width:min(420px,92vw);background:#fff;border-radius:16px;
        box-shadow:0 24px 60px rgba(23,10,30,.3);padding:20px 20px 16px;display:grid;grid-template-columns:44px 1fr;gap:14px;font-family:'Inter',system-ui,sans-serif;animation:cfIn .14s ease-out}
    .cf-ic{width:44px;height:44px;border-radius:12px;display:grid;place-items:center;background:#f3e3ee;color:#7b0061;font-size:18px}
    .cf-ic.peligro{background:#fdecef;color:#c0123a}
    .cf-tx{display:flex;flex-direction:column;gap:5px;padding-top:2px}
    .cf-tx b{font-size:15px;color:#1f1a26}
    .cf-tx span{font-size:13px;color:#5f5869;line-height:1.5}
    .cf-acc{grid-column:1/3;display:flex;justify-content:flex-end;gap:8px;margin-top:6px}
    .cf-b{height:36px;padding:0 16px;border-radius:10px;border:1px solid #e3dfe8;background:#fff;color:#2a2430;font:600 13px inherit;font-family:inherit;cursor:pointer}
    .cf-b:hover{border-color:#c9bfd2}
    .cf-b.si{background:#7b0061;border-color:#7b0061;color:#fff}
    .cf-b.si.peligro{background:#c0123a;border-color:#c0123a}
    .cf-b.si:hover{filter:brightness(1.08)}
    @keyframes cfIn{from{opacity:0}to{opacity:1}}
  `],
})
export class ConfirmarHostComponent {
  svc = inject(ConfirmarService);

  @HostListener('document:keydown', ['$event'])
  tecla(e: KeyboardEvent) {
    const c = this.svc.actual();
    if (!c) return;
    if (e.key === 'Escape') { e.preventDefault(); c.responder(false); }
    if (e.key === 'Enter') { e.preventDefault(); c.responder(true); }
  }
}
