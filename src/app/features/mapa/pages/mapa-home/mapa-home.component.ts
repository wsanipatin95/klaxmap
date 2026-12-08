import { CommonModule } from '@angular/common';
import { Component, HostListener, ViewChild, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { MapaUiStore } from '../../store/mapa-ui.store';
import { MapaSelectionStore } from '../../store/mapa-selection.store';
import { MapaFiltrosStore } from '../../store/mapa-filtros.store';
import { MapaCapasStore } from '../../store/mapa-capas.store';
import { MapaVisibilityStore } from '../../store/mapa-visibility.store';

import type {
  MapaElemento,
  MapaElementoSaveRequest,
  MapaExportRequest,
  MapaNodo,
  MapaNodoSaveRequest,
  MapaPatchRequest,
  MapaGeomTipo,
  MapaMaterialesCaja,
  MapaNapClientes,
  MapaMovimientoCaja,
} from '../../data-access/mapa.models';

import { MapaLayoutComponent } from '../../components/mapa-layout/mapa-layout.component';
import { MapaToolbarComponent } from '../../components/mapa-toolbar/mapa-toolbar.component';
import { MapaSidebarComponent } from '../../components/mapa-sidebar/mapa-sidebar.component';
import {
  MapaCanvasComponent,
  MapaEditSessionState,
} from '../../components/mapa-canvas/mapa-canvas.component';
import { MapaPropertiesPanelComponent } from '../../components/mapa-properties-panel/mapa-properties-panel.component';
import { MapaStatusbarComponent } from '../../components/mapa-statusbar/mapa-statusbar.component';
import { MapaImportDialogComponent } from '../../components/mapa-import-dialog/mapa-import-dialog.component';
import { MapaExportDialogComponent } from '../../components/mapa-export-dialog/mapa-export-dialog.component';
import { MapaCreateElementDialogComponent } from '../../components/mapa-create-element-dialog/mapa-create-element-dialog.component';
import { MapaContextMenuComponent } from '../../components/mapa-context-menu/mapa-context-menu.component';
import { MapaNodeDialogComponent } from '../../components/mapa-node-dialog/mapa-node-dialog.component';
import { MapaConfirmDialogComponent } from '../../components/mapa-confirm-dialog/mapa-confirm-dialog.component';
import { MapaNapClientesComponent } from '../../components/mapa-nap-clientes/mapa-nap-clientes.component';
import { MapaElementosRepository } from '../../data-access/elemento/mapa-elementos.repository';
import { SessionStore } from '../../../seg/store/session.store';

import { MapaCrudFacade } from '../../application/mapa-crud.facade';
import { MapaInteractionFacade } from '../../application/mapa-interaction.facade';
import { MapaGeoSearchFacade } from '../../application/mapa-geo-search.facade';
import { MapaHomeViewFacade } from '../../application/mapa-home-view.facade';

import type {
  TreeCreateNodeRequest,
  TreeDrawElementRequest,
  TreeElementoVisibilityChange,
  TreeNodeVisibilityChange,
} from '../../components/mapa-tree/mapa-tree.component';
import type { MapaGeoSearchResult } from '../../models/mapa-geo-search.models';
import {
  BasemapKey,
  MAPA_BASEMAP_OPTIONS,
} from '../../models/mapa-basemap.models';
import { getBranchNodeIds } from '../../utils/mapa-visibility.utils';

type PropertiesRequestedTab = 'edicion' | 'historial' | 'soporte' | 'materiales';

@Component({
  selector: 'app-mapa-home',
  standalone: true,
  imports: [
    CommonModule,
    MapaLayoutComponent,
    MapaToolbarComponent,
    MapaSidebarComponent,
    MapaCanvasComponent,
    MapaPropertiesPanelComponent,
    MapaStatusbarComponent,
    MapaImportDialogComponent,
    MapaExportDialogComponent,
    MapaCreateElementDialogComponent,
    MapaContextMenuComponent,
    MapaNodeDialogComponent,
    MapaConfirmDialogComponent,
    MapaNapClientesComponent,
  ],
  templateUrl: './mapa-home.component.html',
  styleUrl: './mapa-home.component.scss',
})
export class MapaHomeComponent {
  readonly ui = inject(MapaUiStore);
  readonly selection = inject(MapaSelectionStore);
  readonly filtros = inject(MapaFiltrosStore);
  readonly capas = inject(MapaCapasStore);
  readonly visibility = inject(MapaVisibilityStore);
  readonly crud = inject(MapaCrudFacade);
  readonly interaction = inject(MapaInteractionFacade);
  readonly router = inject(Router);
  readonly geoSearch = inject(MapaGeoSearchFacade);
  readonly view = inject(MapaHomeViewFacade);

  @ViewChild('importDialog') importDialog?: MapaImportDialogComponent;
  @ViewChild('exportDialog') exportDialog?: MapaExportDialogComponent;
  @ViewChild('createDialog') createDialog?: MapaCreateElementDialogComponent;
  @ViewChild('mapCanvas') mapCanvas?: MapaCanvasComponent;
  @ViewChild('nodeDialog') nodeDialog?: MapaNodeDialogComponent;
  @ViewChild('confirmDialog') confirmDialog?: MapaConfirmDialogComponent;

  readonly nodos = this.crud.nodos;
  readonly tipos = this.crud.tipos;
  readonly elementos = this.crud.elementos;
  readonly deletedElementos = this.crud.deletedElementos;
  readonly error = this.crud.error;

  readonly contextVisible = this.interaction.contextVisible;
  readonly contextX = this.interaction.contextX;
  readonly contextY = this.interaction.contextY;
  readonly contextElemento = this.interaction.contextElemento;

  // ── Modal de clientes de una NAP ──
  private readonly elementosRepo = inject(MapaElementosRepository);
  private readonly sessionStore = inject(SessionStore);

  readonly napOpen = signal(false);
  readonly napLoading = signal(false);
  readonly napSaving = signal(false);
  readonly napError = signal<string | null>(null);
  readonly napData = signal<MapaNapClientes | null>(null);
  readonly napElemento = signal<MapaElemento | null>(null);
  readonly napTitulo = computed(() => this.napElemento()?.nombre?.trim() || 'NAP');
  readonly puedeEditarNap = computed(() => this.sessionStore.hasCompanyPrivilege('eem_red_red'));
  // Privilegio para DESBLOQUEAR una NAP ya bloqueada (cambiar el splitter si se eligio la NAP equivocada).
  // Se reutiliza el permiso de edicion de red; si luego crean un privilegio dedicado, se cambia solo aqui.
  readonly puedeDesbloquearNap = computed(() => this.sessionStore.hasCompanyPrivilege('eem_red_red'));
  readonly contextEsNap = computed(() => this.esNapElemento(this.contextElemento()));

  // --- Pestana "Soporte" del modal del elemento ---------------------------------------
  // Senales PROPIAS, aparte de las del modal de "clientes de la NAP". Comparten el mismo
  // endpoint pero no el mismo estado: si se reusaran, abrir Soporte de una NAP pisaria los
  // datos del modal abierto de otra, y al reves. Son cuatro lineas, vale la pena.
  readonly sopData = signal<MapaNapClientes | null>(null);
  readonly sopLoading = signal(false);
  readonly sopError = signal<string | null>(null);
  readonly sopSplitterSaving = signal(false);
  /** Lo que hicieron los tecnicos en la NAP abierta (para la pestana Historial). */
  readonly movData = signal<MapaMovimientoCaja[]>([]);
  readonly movElementoId = signal<number | null>(null);
  readonly movimientosPanel = computed(() => {
    const el = this.selectedElemento();
    if (!el || this.movElementoId() !== el.idGeoElemento) return [];
    return this.movData();
  });
  /** De que elemento son los datos que tenemos cargados (para no mostrar los de otra NAP). */
  readonly sopElementoId = signal<number | null>(null);
  readonly selectedEsNap = computed(() => this.esNapElemento(this.selectedElemento()));
  /** Los datos solo valen si son del elemento que esta abierto ahora. */
  readonly soportePanel = computed(() => {
    const el = this.selectedElemento();
    if (!el || this.sopElementoId() !== el.idGeoElemento) return null;
    return this.sopData();
  });

  // --- Pestana "Materiales": espejo de lo que el tecnico cargo en la orden ---------------
  readonly matData = signal<MapaMaterialesCaja | null>(null);
  readonly matLoading = signal(false);
  readonly matError = signal<string | null>(null);
  readonly matElementoId = signal<number | null>(null);
  readonly materialesPanel = computed(() => {
    const el = this.selectedElemento();
    if (!el || this.matElementoId() !== el.idGeoElemento) return null;
    return this.matData();
  });

  readonly hiddenNodeIds = this.visibility.hiddenNodeIds;
  readonly hiddenElementoIds = this.visibility.hiddenElementoIds;

  readonly editSessionActive = this.interaction.editSessionActive;
  readonly editSessionDirty = this.interaction.editSessionDirty;
  readonly editSessionElementId = this.interaction.editSessionElementId;
  readonly editSessionElementName = this.interaction.editSessionElementName;
  readonly editSessionGeomTipo = this.interaction.editSessionGeomTipo;
  readonly infoPanelDirty = this.interaction.infoPanelDirty;

  readonly selectedElemento = this.selection.selectedElemento;
  readonly selectedNodo = this.selection.selectedNodo;
  readonly selectedTipo = this.selection.selectedTipo;

  readonly totalElementos = this.crud.totalElementos;

  readonly elementosCanvas = this.view.elementosCanvas;
  readonly searchResultIndex = this.view.searchResultIndex;
  readonly searchResultCount = this.view.searchResultCount;
  readonly deletedElementsVisible = this.ui.deletedElementsVisible;

  readonly geoSearchValue = this.geoSearch.value;
  readonly geoSearchLoading = this.geoSearch.loading;
  readonly geoSearchHasSearched = this.geoSearch.hasSearched;
  readonly geoSearchResults = this.geoSearch.results;
  readonly geoSearchError = this.geoSearch.error;

  readonly basemapOptions = MAPA_BASEMAP_OPTIONS;
  readonly selectedBasemap = signal<BasemapKey>('osm');
  readonly labelsVisible = signal(true);
  readonly locatingMyPosition = signal(false);
  readonly adjustingGeometry = signal(false);

  readonly actionBusy = signal(false);
  readonly actionBusyTitle = signal('Guardando cambios');
  readonly actionBusyText = signal('Espera un momento mientras se procesa la información.');

  readonly successVisible = signal(false);
  readonly successTitle = signal('');
  readonly successText = signal('');
  readonly propertiesRequestedTab = signal<PropertiesRequestedTab>('edicion');

  constructor() {
    this.crud.loadAll();

    if (typeof window !== 'undefined' && window.innerWidth < 860) {
      this.ui.setSidebarHidden(true);
      this.scheduleMapLayoutRefresh(120);
    }
  }

  @HostListener('window:resize')
  onWindowResize() {
    this.scheduleMapLayoutRefresh(120);
  }

  async onGeoSearchRequested(query: string) {
    await this.geoSearch.search(query, {
      onClearedEmptyQuery: () => this.mapCanvas?.clearTemporarySearchMarker(),
      onAutoSelectCoordinates: (result) => this.onGeoSearchResultSelected(result),
    });
  }

  onGeoSearchResultSelected(result: MapaGeoSearchResult) {
    this.geoSearch.select(result);
    this.mapCanvas?.focusOnSearchResult(result);
    this.closeSidebarIfMobile();
  }

  clearGeoSearch() {
    this.geoSearch.clear(() => this.mapCanvas?.clearTemporarySearchMarker());
  }

  onToolbarSidebarToggle() {
    this.ui.toggleSidebar();
    this.scheduleLayoutRefreshForSidebarChange();
  }

  onToolbarBasemapSelect(key: BasemapKey) {
    this.selectedBasemap.set(key);
  }

  onToolbarLabelsToggle() {
    this.labelsVisible.update((value) => !value);
  }

  onDeletedElementsVisibilityChange(visible: boolean) {
    this.ui.setDeletedElementsVisible(visible);

    const selected = this.selectedElemento();
    if (!visible && selected?.fecFin) {
      this.selection.setElemento(null);
      this.propertiesRequestedTab.set('edicion');
      this.interaction.closeInfoPanel();
      this.interaction.closeContextMenu();
    }

    this.defer(() => this.mapCanvas?.refreshMapLayout?.());
  }

  onToolbarMyLocationRequested() {
    if (this.locatingMyPosition()) {
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.crud.setError('Tu navegador no permite obtener la ubicación actual.');
      return;
    }

    this.locatingMyPosition.set(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        this.locatingMyPosition.set(false);
        this.mapCanvas?.focusOnCurrentLocation(
          position.coords.latitude,
          position.coords.longitude,
          position.coords.accuracy
        );
        this.showSuccess('Ubicación actual', 'Se centró el mapa en tu ubicación actual.');
        this.closeSidebarIfMobile();
      },
      (error) => {
        this.locatingMyPosition.set(false);
        this.crud.setError(this.resolveGeolocationError(error));
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 30000,
      }
    );
  }

  onSidebarBackdropRequested() {
    this.ui.setSidebarHidden(true);
    this.scheduleLayoutRefreshForSidebarChange();
  }

  onSearchRequested(q: string) {
    this.runGuarded(() => {
      this.filtros.setQ(q);
      this.interaction.closeContextMenu();

      const item = this.view.getFirstSearchNavigationItem();

      if (!item) {
        this.selection.setElemento(null);
        this.crud.setError(`No se encontraron elementos para "${q}".`);
        return;
      }

      this.interaction.selectElementoWithPendingGuard({
        item,
        nodos: this.nodos(),
        onGeometryDiscardRequested: (onConfirm) => this.confirmDiscardGeometryChanges(onConfirm),
        onInfoDiscardRequested: (onConfirm) => this.confirmDiscardInfoChanges(onConfirm),
        centerOnElemento: (id) => this.defer(() => this.mapCanvas?.panToElementoPreservingZoom(id)),
        afterSelect: () => {
          this.defer(() => this.mapCanvas?.panToElementoPreservingZoom(item.idGeoElemento));
        },
      });
    });
  }

  clearSearch() {
    this.runGuarded(() => {
      this.filtros.setQ('');
      this.interaction.closeContextMenu();
    });
  }

  onSearchPrev() {
    this.navigateSearchResults(-1);
  }

  onSearchNext() {
    this.navigateSearchResults(1);
  }

  onNodoSelect(nodo: MapaNodo | null) {
    this.runGuarded(() => {
      this.selection.setNodo(nodo);
      this.interaction.closeContextMenu();

      this.defer(() => {
        if (!nodo) {
          this.mapCanvas?.centerOnElementos(this.elementosCanvas());
          return;
        }

        this.mapCanvas?.centerOnElementos(this.view.getVisibleBranchElementos(nodo.idRedNodo));
      });
    });
  }

  onTipoSelect(tipoId: number | null) {
    this.runGuarded(() => {
      this.filtros.setTipo(tipoId);
      this.selection.setElemento(null);
      this.interaction.closeContextMenu();
      this.crud.refreshAll((items) => {
        const visibles = this.view.filterCanvasVisible(items);
        if (visibles.length) {
          this.defer(() => this.mapCanvas?.centerOnElementos(visibles));
        }
      });
    });
  }

  onElementoSelect(item: MapaElemento | null) {
    this.interaction.selectElementoWithPendingGuard({
      item,
      nodos: this.nodos(),
      onGeometryDiscardRequested: (onConfirm) => this.confirmDiscardGeometryChanges(onConfirm),
      onInfoDiscardRequested: (onConfirm) => this.confirmDiscardInfoChanges(onConfirm),
      afterSelect: () => {
        if (!item) return;
        // Editando geometria no interrumpimos con el modal encima del mapa.
        if (this.ui.toolMode() === 'edit-geometry') return;

        // Un click sobre el elemento ABRE SU MODAL. Antes solo lo seleccionaba (se veia en el
        // statusbar "Activo: ...") y el panel habia que sacarlo por el menu del click derecho
        // -> "Editar datos". Por eso parecia que el click no hacia nada.
        //
        // Si es NAP, abre directo en Soporte: es lo mismo que hacia antes el click (abrir el
        // modal de clientes de la NAP), solo que ahora vive como pestana adentro. El modal
        // suelto de clientes sigue disponible en el menu del click derecho.
        const esNap = this.esNapElemento(item);
        this.propertiesRequestedTab.set(esNap ? 'soporte' : 'edicion');
        this.ui.openProperties();
        // Al entrar DIRECTO en la pestana Soporte no pasa por setTab(), asi que la carga
        // perezosa no se dispara sola: la pedimos aca.
        if (esNap) this.cargarSoportePanel(item);
      },
    });
  }

  onTreeElementoSelected(item: MapaElemento) {
    this.interaction.selectElementoWithPendingGuard({
      item,
      nodos: this.nodos(),
      onGeometryDiscardRequested: (onConfirm) => this.confirmDiscardGeometryChanges(onConfirm),
      onInfoDiscardRequested: (onConfirm) => this.confirmDiscardInfoChanges(onConfirm),
      centerOnElemento: (id) => this.defer(() => this.mapCanvas?.centerOnElemento(id)),
      afterSelect: () => {
        this.defer(() => this.mapCanvas?.centerOnElemento(item.idGeoElemento));
      },
    });
  }

  onElementoUpdated(item: MapaElemento) {
    this.selection.setElemento(item);
    this.interaction.setInfoPanelDirty(false);
    this.crud.refreshAll(() => {
      this.defer(() => this.mapCanvas?.centerOnElemento(item.idGeoElemento));
    });
    this.showSuccess('Información guardada', `Se actualizó "${item.nombre}" correctamente.`);
  }

  onElementoDeleted(item: MapaElemento) {
    this.interaction.onElementoDeleted(item.idGeoElemento);
    this.visibility.clearElemento(item.idGeoElemento);

    this.crud.refreshAll(() => {
      this.refreshMapPreservingViewport();
    });

    this.showSuccess('Elemento eliminado', `Se movió "${item.nombre}" a la carpeta Eliminados.`);
  }

  onElementoRestored(item: MapaElemento) {
    this.selection.setElemento(item);
    this.interaction.setInfoPanelDirty(false);

    this.crud.refreshAll(() => {
      this.refreshMapPreservingViewport();
    });

    this.showSuccess('Elemento restaurado', `Se restauró "${item.nombre}" correctamente.`);
  }

  onNodeDeleted(node: MapaNodo) {
    if (this.selectedNodo()?.idRedNodo === node.idRedNodo) {
      this.selection.setNodo(null);
    }

    this.crud.refreshAll(() => {
      this.refreshMapPreservingViewport();
    });

    this.showSuccess('Nodo eliminado', `Se eliminó lógicamente "${node.nodo}".`);
  }

  onNodeRestored(node: MapaNodo) {
    this.selection.setNodo(node);

    this.crud.refreshAll(() => {
      this.refreshMapPreservingViewport();
    });

    this.showSuccess('Nodo restaurado', `Se restauró "${node.nodo}" correctamente.`);
  }

  onRefresh() {
    this.runGuarded(() => {
      this.crud.refreshAll((items) => {
        const centeredBySearch = this.view.centerFirstVisibleSearchResultIfNeeded(items, {
          onSelect: (item) => this.selection.setElemento(item),
          centerOnElemento: (id) => this.defer(() => this.mapCanvas?.panToElementoPreservingZoom(id)),
        });

        if (!centeredBySearch) {
          this.defer(() => {
            this.mapCanvas?.centerOnElementos(this.view.filterCanvasVisible(items));
          });
        }
      });
    });
  }

  abrirImportacion() {
    this.runGuarded(() => {
      this.importDialog?.open();
    });
  }

  abrirExportacion() {
    this.runGuarded(() => {
      const prefill: Partial<MapaExportRequest> = {
        q: this.filtros.q(),
        idRedNodoFk: this.filtros.idRedNodoFk(),
        idGeoTipoElementoFk: this.filtros.idGeoTipoElementoFk(),
        visible: this.filtros.visible(),
        nombreDocumento: 'mapa_red_isp',
      };

      this.exportDialog?.open(prefill, {
        resultCount: this.elementosCanvas().length,
        filterSummary: this.view.buildExportSummary(),
      });
    });
  }

  irATiposElemento() {
    this.runGuarded(() => {
      this.router.navigate(['/app/mapa/tipos']);
    });
  }

  irAAccesos() {
    this.runGuarded(() => {
      this.router.navigate(['/app/mapa/accesos']);
    });
  }

  onImported() {
    this.onRefresh();
  }

  onGeometryCreated(payload: { wkt: string; geomTipo: MapaGeomTipo }) {
    this.createDialog?.open({
      wkt: payload.wkt,
      geomTipo: payload.geomTipo,
      nodoId: this.selectedNodo()?.idRedNodo ?? null,
    });

    this.ui.setSelectMode();
  }

  crearElemento(payload: MapaElementoSaveRequest) {
    this.createDialog?.markSaving();

    this.crud.createElemento(
      payload,
      (created) => {
        this.createDialog?.handleSaveSuccess();
        this.showSuccess('Elemento guardado', `Se creó "${created.nombre}" correctamente.`);
        this.defer(() => this.mapCanvas?.centerOnElemento(created.idGeoElemento));
      },
      (message) => {
        this.createDialog?.handleSaveError(message);
      }
    );
  }

  onCreateElementCancelled() {
    this.ui.setSelectMode();
    this.defer(() => {
      this.mapCanvas?.refreshMapLayout(true);
    });
  }

  /** El formulario pidio ajustar el trazo: entra a editar la geometria del elemento nuevo en el mapa. */
  onRequestAdjustGeometry(payload: { wkt: string; geomTipo: MapaGeomTipo }) {
    const ok = this.mapCanvas?.startDraftGeometryEdit(payload.wkt, payload.geomTipo) ?? false;
    if (ok) {
      this.adjustingGeometry.set(true);
    } else {
      this.createDialog?.cancelAdjust();
    }
  }

  /** Termina el ajuste: toma el trazo actualizado y reabre el formulario con esa geometria. */
  terminarAjuste() {
    const result = this.mapCanvas?.finishDraftGeometryEdit() ?? null;
    this.adjustingGeometry.set(false);
    if (result) {
      this.createDialog?.applyAdjustedWkt(result.wkt);
    } else {
      this.createDialog?.cancelAdjust();
    }
  }

  /** Cancela el ajuste y reabre el formulario sin cambiar la geometria. */
  cancelarAjuste() {
    this.mapCanvas?.cancelDraftGeometryEdit();
    this.adjustingGeometry.set(false);
    this.createDialog?.cancelAdjust();
  }

  onEditSessionStateChanged(state: MapaEditSessionState) {
    this.interaction.onEditSessionStateChanged(state);
  }

  onPropertiesDirtyChange(dirty: boolean) {
    this.interaction.setInfoPanelDirty(dirty);
  }

  onPropertiesCloseRequested() {
    if (!this.ui.propertiesOpen()) return;

    if (!this.infoPanelDirty()) {
      this.propertiesRequestedTab.set('edicion');
      this.interaction.closeInfoPanel();
      return;
    }

    this.confirmDiscardInfoChanges(() => {
      this.propertiesRequestedTab.set('edicion');
      this.interaction.closeInfoPanel();
    });
  }

  onToolbarSelectMode() {
    this.runGuarded(() => {
      this.ui.setSelectMode();
    });
  }

  onToolbarEditGeometryMode() {
    const elemento = this.selectedElemento();

    if (!elemento) {
      this.crud.setError('Primero selecciona un elemento para editar su forma.');
      return;
    }

    if (this.editSessionActive() && this.editSessionElementId() !== elemento.idGeoElemento) {
      this.runGuarded(() => {
        this.propertiesRequestedTab.set('edicion');
        this.ui.closeProperties();
        this.interaction.setInfoPanelDirty(false);
        this.ui.setEditGeometryMode();
        this.defer(() => this.mapCanvas?.centerOnElemento(elemento.idGeoElemento));
      });
      return;
    }

    this.propertiesRequestedTab.set('edicion');
    this.ui.closeProperties();
    this.interaction.setInfoPanelDirty(false);
    this.ui.setEditGeometryMode();
    this.defer(() => this.mapCanvas?.centerOnElemento(elemento.idGeoElemento));
  }

  onToolbarDrawPointMode() {
    this.runGuarded(() => {
      this.propertiesRequestedTab.set('edicion');
      this.ui.closeProperties();
      this.interaction.setInfoPanelDirty(false);
      this.ui.setDrawPointMode();
    });
  }

  onToolbarDrawLineMode() {
    this.runGuarded(() => {
      this.propertiesRequestedTab.set('edicion');
      this.ui.closeProperties();
      this.interaction.setInfoPanelDirty(false);
      this.ui.setDrawLineMode();
    });
  }

  onToolbarDrawPolygonMode() {
    this.runGuarded(() => {
      this.propertiesRequestedTab.set('edicion');
      this.ui.closeProperties();
      this.interaction.setInfoPanelDirty(false);
      this.ui.setDrawPolygonMode();
    });
  }

  onToolbarMeasureMode() {
    this.runGuarded(() => {
      this.propertiesRequestedTab.set('edicion');
      this.ui.closeProperties();
      this.interaction.setInfoPanelDirty(false);
      this.ui.setMeasureMode();
    });
  }

  saveGeometryEdition() {
    if (!this.editSessionActive()) {
      return;
    }

    if (!this.editSessionDirty()) {
      this.ui.setSelectMode();
      return;
    }

    const elementName = this.editSessionElementName() || 'elemento';

    this.confirmDialog?.open(
      {
        title: 'Guardar cambios de forma',
        message: `Se guardará la geometría de "${elementName}".\n\n¿Deseas continuar?`,
        confirmLabel: 'Guardar',
        cancelLabel: 'Seguir editando',
        alternateLabel: 'Descartar',
        severity: 'info',
      },
      () => {
        const payload = this.mapCanvas?.saveEditSession();
        if (!payload) return;

        this.actionBusyTitle.set('Guardando forma');
        this.actionBusyText.set('Espera un momento mientras se actualiza la geometría.');
        this.actionBusy.set(true);

        this.crud.saveElementoGeometria(
          {
            id: payload.idGeoElemento,
            wkt: payload.wkt,
          },
          (updated) => {
            this.actionBusy.set(false);
            this.interaction.resetEditSessionState();
            this.ui.setSelectMode();
            this.showSuccess('Forma guardada', `Se actualizó la geometría de "${elementName}".`);
            this.defer(() => this.mapCanvas?.centerOnElemento(updated.idGeoElemento));
          },
          () => {
            this.actionBusy.set(false);
          }
        );
      },
      undefined,
      () => {
        this.mapCanvas?.cancelEditSession();
        this.interaction.resetEditSessionState();
        this.ui.setSelectMode();
      }
    );
  }

  cancelGeometryEdition() {
    this.confirmDiscardGeometryChanges();
  }

  openContextMenu(event: { elemento: MapaElemento; x: number; y: number }) {
    this.interaction.openContextMenu(event);
  }

  closeContextMenu() {
    this.interaction.closeContextMenu();
  }

  centerContextElemento(item: MapaElemento) {
    this.runGuarded(() => {
      this.selection.setElemento(item);
      this.mapCanvas?.centerOnElemento(item.idGeoElemento);
      this.interaction.closeContextMenu();
    });
  }

  editDataContextElemento(item: MapaElemento) {
    this.runGuarded(() => {
      this.openElementoPanel(item, 'edicion');
      this.interaction.closeContextMenu();
    });
  }

  auditContextElemento(item: MapaElemento) {
    this.runGuarded(() => {
      this.openElementoPanel(item, 'historial');
      this.interaction.closeContextMenu();
    });
  }

  /** ¿El elemento es una NAP/splitter (tiene clientes asignables)? */
  esNapElemento(item: MapaElemento | null): boolean {
    if (!item) return false;
    let code = String(item.tipoCodigo ?? '').toUpperCase();
    if (!code) {
      const tipo = this.tipos().find((t) => t.idGeoTipoElemento === item.idGeoTipoElementoFk);
      code = String(tipo?.codigo ?? '').toUpperCase();
    }
    return code.includes('NAP') || code === 'SPLITTER';
  }

  napClientesContextElemento(item: MapaElemento) {
    this.interaction.closeContextMenu();
    this.abrirNapClientes(item);
  }

  abrirNapClientes(item: MapaElemento) {
    this.napElemento.set(item);
    this.napData.set(null);
    this.napError.set(null);
    this.napOpen.set(true);
    this.cargarNapClientes(item.idGeoElemento);
  }

  cerrarNapClientes() {
    this.napOpen.set(false);
  }

  private cargarNapClientes(id: number) {
    this.napLoading.set(true);
    this.napError.set(null);
    this.elementosRepo.clientesNap(id).subscribe({
      next: (data) => {
        this.napData.set(data);
        this.napLoading.set(false);
      },
      error: (err) => {
        this.napLoading.set(false);
        this.napError.set(err?.message || 'No se pudieron cargar los clientes de la NAP');
      },
    });
  }

  /** Carga (o recarga) los clientes para la pestana Soporte del modal del elemento. */
  cargarSoportePanel(item: MapaElemento) {
    if (!item || !this.esNapElemento(item)) return;
    this.sopElementoId.set(item.idGeoElemento);
    this.sopData.set(null);
    this.sopError.set(null);
    this.sopLoading.set(true);
    this.elementosRepo.clientesNap(item.idGeoElemento).subscribe({
      next: (data) => {
        this.sopData.set(data);
        this.sopLoading.set(false);
      },
      error: (err) => {
        this.sopLoading.set(false);
        this.sopError.set(err?.message || 'No se pudieron cargar los clientes de la NAP');
      },
    });
  }

  /** Lo que hicieron los tecnicos en la NAP: se mezcla con la auditoria en Historial. */
  cargarMovimientosPanel(item: MapaElemento) {
    if (!item) return;
    const id = item.idGeoElemento;
    this.movElementoId.set(id);
    this.movData.set([]);
    this.elementosRepo.movimientosCaja(id).subscribe({
      next: (rows) => { if (this.movElementoId() === id) this.movData.set(rows ?? []); },
      error: () => { /* el historial del mapa se sigue viendo igual */ },
    });
  }

  /** Carga (o recarga) el material para la pestana Materiales. */
  cargarMaterialesPanel(item: MapaElemento) {
    if (!item) return;
    this.matElementoId.set(item.idGeoElemento);
    this.matData.set(null);
    this.matError.set(null);
    this.matLoading.set(true);
    this.elementosRepo.materialesCaja(item.idGeoElemento).subscribe({
      next: (data) => {
        this.matData.set(data);
        this.matLoading.set(false);
      },
      error: (err) => {
        this.matLoading.set(false);
        this.matError.set(err?.message || 'No se pudo leer el material de este punto');
      },
    });
  }

  cambiarSplitterNap(valor: string) {
    const el = this.napElemento();
    if (!el || this.napSaving()) return;
    const atributos = { ...(el.atributos ?? {}), splitter: valor };
    this.napSaving.set(true);
    this.elementosRepo.editar({ id: el.idGeoElemento, cambios: { atributos } }).subscribe({
      next: (resp) => {
        this.napElemento.set(resp.data ?? { ...el, atributos });
        this.napSaving.set(false);
        this.cargarNapClientes(el.idGeoElemento);
      },
      error: (err) => {
        this.napSaving.set(false);
        this.napError.set(err?.message || 'No se pudo cambiar el splitter de la NAP');
      },
    });
  }

  /** Cambia el splitter desde la pestana Clientes del elemento abierto. */
  cambiarSplitterPanel(valor: string) {
    const el = this.selectedElemento();
    if (!el || this.sopSplitterSaving()) return;
    const atributos = { ...(el.atributos ?? {}), splitter: valor };
    this.sopSplitterSaving.set(true);
    this.elementosRepo.editar({ id: el.idGeoElemento, cambios: { atributos } }).subscribe({
      next: (resp) => {
        const nuevo = resp.data ?? { ...el, atributos };
        this.sopSplitterSaving.set(false);
        // El formulario de Informacion guarda `atributos` completos: tiene que ver el splitter
        // nuevo, o al guardar otra cosa lo devolveria al valor viejo.
        this.propertiesRequestedTab.set('soporte');
        this.selection.setElemento(nuevo);
        this.cargarSoportePanel(nuevo);
        this.showSuccess('Splitter cambiado', `"${nuevo.nombre}" ahora es ${valor}.`);
      },
      error: (err) => {
        this.sopSplitterSaving.set(false);
        this.sopError.set(err?.message || 'No se pudo cambiar el splitter de la NAP');
      },
    });
  }

  editGeometryContextElemento(item: MapaElemento) {
    this.runGuarded(() => {
      this.selection.setElemento(item);
      this.propertiesRequestedTab.set('edicion');
      this.ui.closeProperties();
      this.interaction.setInfoPanelDirty(false);
      this.ui.setEditGeometryMode();
      this.interaction.closeContextMenu();

      this.defer(() => {
        this.mapCanvas?.centerOnElemento(item.idGeoElemento);
      });
    });
  }

  deleteContextElemento(item: MapaElemento) {
    this.runGuarded(() => {
      this.confirmDeleteElemento(item);
    });
  }

  onTreeNodeVisibilityChange(event: TreeNodeVisibilityChange) {
    this.visibility.setNodeVisibleCascade(
      event.node.idRedNodo,
      event.visible,
      this.nodos(),
      [...this.elementos(), ...this.deletedElementos()]
    );

    if (event.visible) {
      return;
    }

    const hiddenBranchIds = getBranchNodeIds(event.node.idRedNodo, this.nodos());

    const selectedNodo = this.selectedNodo();
    const selectedElemento = this.selectedElemento();

    if (selectedNodo && hiddenBranchIds.has(selectedNodo.idRedNodo)) {
      this.selection.setNodo(null);
    }

    if (
      selectedElemento &&
      (!this.visibility.isElementoVisible(selectedElemento, this.nodos()) ||
        hiddenBranchIds.has(selectedElemento.idRedNodoFk))
    ) {
      this.selection.setElemento(null);

      if (this.ui.propertiesOpen()) {
        this.propertiesRequestedTab.set('edicion');
        this.interaction.closeInfoPanel();
      }
    }

    const contextElemento = this.contextElemento();
    if (
      contextElemento &&
      (!this.visibility.isElementoVisible(contextElemento, this.nodos()) ||
        hiddenBranchIds.has(contextElemento.idRedNodoFk))
    ) {
      this.interaction.closeContextMenu();
    }
  }

  onTreeElementoVisibilityChange(event: TreeElementoVisibilityChange) {
    this.visibility.setElementoVisible(event.elemento.idGeoElemento, event.visible);

    if (!event.visible && this.selectedElemento()?.idGeoElemento === event.elemento.idGeoElemento) {
      this.selection.setElemento(null);
    }
  }

  onTreeCreateNodeRequested(event: TreeCreateNodeRequest) {
    this.runGuarded(() => {
      this.nodeDialog?.openCreate(event.parent, event.tipo);
    });
  }

  onTreeEditNodeRequested(node: MapaNodo) {
    this.runGuarded(() => {
      this.nodeDialog?.openEdit(node);
    });
  }

  onTreeAuditNodeRequested(node: MapaNodo) {
    this.runGuarded(() => {
      this.nodeDialog?.openAudit(node);
    });
  }

  onTreeDeleteNodeRequested(node: MapaNodo) {
    this.runGuarded(() => {
      this.confirmDeleteNode(node);
    });
  }

  onTreeDrawElementRequested(event: TreeDrawElementRequest) {
    this.runGuarded(() => {
      this.propertiesRequestedTab.set('edicion');
      this.ui.closeProperties();
      this.interaction.setInfoPanelDirty(false);
      this.selection.setNodo(event.node);
      this.selection.setElemento(null);

      if (event.geomTipo === 'point') {
        this.ui.setDrawPointMode();
        return;
      }

      if (event.geomTipo === 'linestring') {
        this.ui.setDrawLineMode();
        return;
      }

      this.ui.setDrawPolygonMode();
    });
  }

  onTreeCenterElementoRequested(elemento: MapaElemento) {
    this.interaction.selectElementoWithPendingGuard({
      item: elemento,
      nodos: this.nodos(),
      onGeometryDiscardRequested: (onConfirm) => this.confirmDiscardGeometryChanges(onConfirm),
      onInfoDiscardRequested: (onConfirm) => this.confirmDiscardInfoChanges(onConfirm),
      centerOnElemento: (id) => this.defer(() => this.mapCanvas?.centerOnElemento(id)),
      afterSelect: () => {
        this.defer(() => this.mapCanvas?.centerOnElemento(elemento.idGeoElemento));
      },
    });
  }

  onTreeEditDataElementoRequested(elemento: MapaElemento) {
    this.runGuarded(() => {
      this.openElementoPanel(elemento, 'edicion');
    });
  }

  onTreeAuditElementoRequested(elemento: MapaElemento) {
    this.runGuarded(() => {
      this.openElementoPanel(elemento, 'historial');
    });
  }

  onTreeEditGeometryElementoRequested(elemento: MapaElemento) {
    this.interaction.selectElementoWithPendingGuard({
      item: elemento,
      nodos: this.nodos(),
      onGeometryDiscardRequested: (onConfirm) => this.confirmDiscardGeometryChanges(onConfirm),
      onInfoDiscardRequested: (onConfirm) => this.confirmDiscardInfoChanges(onConfirm),
      centerOnElemento: (id) => this.defer(() => this.mapCanvas?.centerOnElemento(id)),
      afterSelect: () => {
        this.propertiesRequestedTab.set('edicion');
        this.ui.closeProperties();
        this.interaction.setInfoPanelDirty(false);
        this.ui.setEditGeometryMode();
        this.defer(() => this.mapCanvas?.centerOnElemento(elemento.idGeoElemento));
      },
    });
  }

  onTreeDeleteElementoRequested(elemento: MapaElemento) {
    this.deleteContextElemento(elemento);
  }

  onTreeRestoreDeletedElementoRequested(elemento: MapaElemento) {
    this.runGuarded(() => {
      this.confirmRestoreElemento(elemento);
    });
  }

  onCreateNodeSubmitted(payload: MapaNodoSaveRequest) {
    this.nodeDialog?.markSaving();

    this.crud.createNodo(
      payload,
      (created) => {
        this.nodeDialog?.handleCreateSuccess();
        this.showSuccess('Nodo guardado', `Se creó "${created.nodo}" correctamente.`);
        this.selection.setNodo(created);

        this.defer(() => {
          this.mapCanvas?.centerOnElementos(this.view.getVisibleBranchElementos(created.idRedNodo));
        });
      },
      (message) => {
        this.nodeDialog?.handleSaveError(message);
      }
    );
  }

  onEditNodeSubmitted(payload: MapaPatchRequest) {
    this.nodeDialog?.markSaving();

    this.crud.editNodo(
      payload,
      (updated) => {
        this.nodeDialog?.handleEditSaveSuccess(updated);
        this.selection.setNodo(updated);

        this.defer(() => {
          this.mapCanvas?.centerOnElementos(this.view.getVisibleBranchElementos(updated.idRedNodo));
        });
      },
      (message) => {
        this.nodeDialog?.handleSaveError(message);
      }
    );
  }

  clearError() {
    this.crud.clearError();
  }

  clearSuccess() {
    this.successVisible.set(false);
    this.successTitle.set('');
    this.successText.set('');
  }

  private runGuarded(action: () => void) {
    this.interaction.runWithPendingGuards(
      action,
      (onConfirm) => this.confirmDiscardGeometryChanges(onConfirm),
      (onConfirm) => this.confirmDiscardInfoChanges(onConfirm)
    );
  }

  private showSuccess(title: string, text: string) {
    this.successTitle.set(title);
    this.successText.set(text);
    this.successVisible.set(true);
  }

  private navigateSearchResults(direction: 1 | -1) {
    const nextItem = this.view.getNextSearchNavigationItem(direction);
    if (!nextItem) {
      return;
    }

    this.interaction.selectElementoWithPendingGuard({
      item: nextItem,
      nodos: this.nodos(),
      onGeometryDiscardRequested: (onConfirm) => this.confirmDiscardGeometryChanges(onConfirm),
      onInfoDiscardRequested: (onConfirm) => this.confirmDiscardInfoChanges(onConfirm),
      centerOnElemento: (id) => this.defer(() => this.mapCanvas?.panToElementoPreservingZoom(id)),
      afterSelect: () => {
        this.defer(() => this.mapCanvas?.panToElementoPreservingZoom(nextItem.idGeoElemento));
      },
    });
  }

  private openElementoPanel(elemento: MapaElemento, tab: PropertiesRequestedTab) {
    this.interaction.selectElementoWithPendingGuard({
      item: elemento,
      nodos: this.nodos(),
      onGeometryDiscardRequested: (onConfirm) => this.confirmDiscardGeometryChanges(onConfirm),
      onInfoDiscardRequested: (onConfirm) => this.confirmDiscardInfoChanges(onConfirm),
      centerOnElemento: (id) => this.defer(() => this.mapCanvas?.centerOnElemento(id)),
      afterSelect: () => {
        this.propertiesRequestedTab.set(tab);
        this.interaction.openInfoPanelForElemento(elemento, this.nodos());
        this.ui.setSelectMode();
        this.defer(() => this.mapCanvas?.centerOnElemento(elemento.idGeoElemento));
      },
    });
  }

  private closeSidebarIfMobile() {
    if (typeof window !== 'undefined' && window.innerWidth < 860) {
      this.ui.setSidebarHidden(true);
      this.scheduleLayoutRefreshForSidebarChange();
    }
  }

  private scheduleLayoutRefreshForSidebarChange() {
    this.scheduleMapLayoutRefresh();
    this.scheduleMapLayoutRefresh(80);
    this.scheduleMapLayoutRefresh(180);
    this.scheduleMapLayoutRefresh(360);
    this.scheduleMapLayoutRefresh(720);
  }

  private scheduleMapLayoutRefresh(delay = 0) {
    if (typeof window === 'undefined') {
      return;
    }

    const run = () => {
      this.mapCanvas?.refreshMapLayout?.();

      window.requestAnimationFrame(() => {
        this.mapCanvas?.refreshMapLayout?.();
      });
    };

    if (delay > 0) {
      window.setTimeout(run, delay);
      return;
    }

    run();
  }

  private resolveGeolocationError(error: { code?: number; message?: string }): string {
    switch (error.code) {
      case 1:
        return 'No se pudo obtener tu ubicación porque el permiso fue denegado.';
      case 2:
        return 'No se pudo determinar tu ubicación actual.';
      case 3:
        return 'La ubicación tardó demasiado en responder. Intenta nuevamente.';
      default:
        return error.message || 'No se pudo obtener tu ubicación actual.';
    }
  }

  private confirmDiscardGeometryChanges(onConfirm?: () => void) {
    this.confirmDialog?.open(
      {
        title: 'Hay cambios sin guardar',
        message:
          'La forma fue modificada.\n\nSi continúas, esos cambios se perderán.',
        confirmLabel: 'Descartar',
        cancelLabel: 'Seguir editando',
        severity: 'warning',
      },
      () => {
        this.mapCanvas?.cancelEditSession();
        this.interaction.resetEditSessionState();
        this.ui.setSelectMode();
        onConfirm?.();
      }
    );
  }

  private confirmDiscardInfoChanges(onConfirm?: () => void) {
    this.confirmDialog?.open(
      {
        title: 'Hay cambios sin guardar',
        message:
          'Los datos del elemento fueron modificados.\n\nSi continúas, esos cambios se perderán.',
        confirmLabel: 'Descartar',
        cancelLabel: 'Seguir editando',
        severity: 'warning',
      },
      () => {
        this.propertiesRequestedTab.set('edicion');
        this.interaction.closeInfoPanel();
        onConfirm?.();
      }
    );
  }

  private confirmDeleteNode(node: MapaNodo) {
    this.confirmDialog?.open(
      {
        title: 'Eliminar nodo',
        message: `El nodo "${node.nodo}" se marcará como eliminado.\n\nMientras permanezca eliminado no aparecerá en el árbol principal.`,
        confirmLabel: 'Eliminar nodo',
        cancelLabel: 'Cancelar',
        severity: 'danger',
      },
      () => {
        this.crud.deleteNodo(
          node.idRedNodo,
          () => {
            if (this.selectedNodo()?.idRedNodo === node.idRedNodo) {
              this.selection.setNodo(null);
            }

            this.showSuccess('Nodo eliminado', `Se eliminó lógicamente "${node.nodo}".`);
            this.refreshMapPreservingViewport();
          },
          (message) => this.crud.setError(message)
        );
      }
    );
  }

  private confirmDeleteElemento(item: MapaElemento) {
    this.confirmDialog?.open(
      {
        title: 'Eliminar elemento',
        message: `El elemento "${item.nombre}" se moverá a la carpeta Eliminados.\n\nPodrás restaurarlo luego.`,
        confirmLabel: 'Eliminar elemento',
        cancelLabel: 'Cancelar',
        severity: 'danger',
      },
      () => {
        this.crud.deleteElemento(
          item.idGeoElemento,
          () => {
            this.interaction.closeContextMenu();

            if (this.editSessionElementId() === item.idGeoElemento) {
              this.interaction.resetEditSessionState();
              this.ui.setSelectMode();
            }

            if (this.selectedElemento()?.idGeoElemento === item.idGeoElemento) {
              this.propertiesRequestedTab.set('edicion');
              this.interaction.closeInfoPanel();
            }

            this.showSuccess('Elemento eliminado', `Se movió "${item.nombre}" a Eliminados.`);
            this.refreshMapPreservingViewport();
          },
          (message) => this.crud.setError(message)
        );
      }
    );
  }

  private confirmRestoreElemento(item: MapaElemento) {
    this.confirmDialog?.open(
      {
        title: 'Restaurar elemento',
        message: `El elemento "${item.nombre}" volverá a su ubicación original dentro del árbol.\n\n¿Deseas continuar?`,
        confirmLabel: 'Restaurar',
        cancelLabel: 'Cancelar',
        severity: 'info',
      },
      () => {
        this.crud.restoreElemento(
          item.idGeoElemento,
          (restored) => {
            this.selection.setElemento(restored);
            this.interaction.closeContextMenu();
            this.showSuccess('Elemento restaurado', `Se restauró "${restored.nombre}" correctamente.`);
            this.refreshMapPreservingViewport();
          },
          (message) => this.crud.setError(message)
        );
      }
    );
  }

  private refreshMapPreservingViewport() {
    this.defer(() => this.mapCanvas?.refreshMapLayout(true));

    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        this.mapCanvas?.refreshMapLayout(true);
      });
    }
  }

  private defer(action: () => void) {
    setTimeout(action, 0);
  }
}
