import { Injectable, signal } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class MapaChromeService {
  readonly isMapaRouteActive = signal(false);
  readonly hidden = signal(false);
  /** Menu lateral del mapa (hamburguesa al lado del buscador). */
  readonly menuOpen = signal(false);
  /**
   * Pantallas a PANTALLA COMPLETA (Soporte): sin barra superior ni menu fijo. El menu, el
   * usuario y el Salir van en la hamburguesa de la propia pantalla (mismo cajon que el mapa).
   */
  readonly pantallaCompleta = signal(false);

  syncRoute(url: string) {
    const isMapa = this.isMapaRoute(url);
    this.isMapaRouteActive.set(isMapa);
    this.hidden.set(isMapa);
    this.pantallaCompleta.set(this.isPantallaCompletaRoute(url));
    this.menuOpen.set(false);
  }

  toggleMenu() { this.menuOpen.update((v) => !v); }
  closeMenu() { this.menuOpen.set(false); }

  toggle() {
    if (!this.isMapaRouteActive()) {
      return;
    }

    this.hidden.update((value) => !value);
  }

  show() {
    if (!this.isMapaRouteActive()) {
      return;
    }

    this.hidden.set(false);
  }

  hide() {
    if (!this.isMapaRouteActive()) {
      return;
    }

    this.hidden.set(true);
  }

  private isPantallaCompletaRoute(url: string): boolean {
    const cleanUrl = (url || '').split('?')[0].split('#')[0];
    return cleanUrl === '/app/monitoreo/soporte' || cleanUrl.startsWith('/app/monitoreo/soporte/');
  }

  private isMapaRoute(url: string): boolean {
    const cleanUrl = (url || '').split('?')[0].split('#')[0];
    return cleanUrl === '/app/mapa' || cleanUrl.startsWith('/app/mapa/');
  }
}
