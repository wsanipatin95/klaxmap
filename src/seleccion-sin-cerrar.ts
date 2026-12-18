/**
 * NO CERRAR VENTANAS AL SELECCIONAR TEXTO (18-dic-2026).
 *
 * Las ventanas (modales) se cierran con un clic en el fondo oscuro. Al seleccionar en azul un
 * texto adentro y soltar el mouse FUERA de la ventana, el navegador manda ese "clic" al fondo
 * (el ancestro comun de donde se apreto y donde se solto) y la ventana se cerraba sola.
 *
 * Aca se anula ese clic falso, para TODAS las ventanas de la aplicacion a la vez: si el clic
 * empezo en un elemento y termino en otro, y entre medio el mouse se arrastro (mas de 6 px) o
 * quedo texto seleccionado, no fue un clic sino una seleccion. Un clic normal no se toca.
 */
let inicio: { el: EventTarget | null; x: number; y: number } | null = null;

const CONTROLES = 'button,a,[role="button"],label,input,select,textarea,summary';

/** El boton/enlace/campo que contiene al elemento (si apreto en el icono de un boton, ese boton). */
function control(t: EventTarget | null): Element | null {
  if (t instanceof Element) return t.closest(CONTROLES);
  if (t instanceof Node && t.parentElement) return t.parentElement.closest(CONTROLES);
  return null;
}

if (typeof window !== "undefined") {
  window.addEventListener(
    "mousedown",
    (e: MouseEvent) => { inicio = { el: e.target, x: e.clientX, y: e.clientY }; },
    true,
  );
  window.addEventListener(
    "click",
    (e: MouseEvent) => {
      const i = inicio;
      inicio = null;
      if (!i || e.target === i.el) return;
      // Apreto en el icono de un boton y solto en su texto: es el mismo boton, es un clic.
      const c = control(i.el);
      if (c && c === control(e.target)) return;
      const arrastro = Math.abs(e.clientX - i.x) > 6 || Math.abs(e.clientY - i.y) > 6;
      const sel = window.getSelection ? String(window.getSelection() ?? "") : "";
      if (arrastro || sel.trim().length > 0) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    },
    true,
  );
}

export {};
