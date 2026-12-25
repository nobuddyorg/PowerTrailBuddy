'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import 'leaflet/dist/leaflet.css';
import type {
  Canvas,
  LayerGroup,
  LeafletMouseEvent,
  Map as LeafletMap,
  TileLayer,
} from 'leaflet';

import {
  badgeElement,
  foundElement,
  parkingElement,
  positionElement,
  targetPulseElement,
  textElement,
} from './elements';
import { nearestMarker } from './nearestMarker';
import { retryFailedTiles } from './retryFailedTiles';
import { GUIDE_STYLE, lineStyle, markerStyle } from './styles';
import { stackAtBottom } from './stacking';
import type { MapMarker, MapProps } from './types';
import { watchUserMoves } from './userMoves';
import { followView, revealPoint, showView, toLatLng } from './views';
import { drawWayArrows } from './wayArrows';

type Leaflet = typeof import('leaflet');

interface LoadedMap {
  L: Leaflet;
  map: LeafletMap;
  tiles: TileLayer;
  renderer: Canvas;
  lineLayer: LayerGroup;
  guideLayer: LayerGroup;
  backgroundLayer: LayerGroup;
  markerLayer: LayerGroup;
  overlayLayer: LayerGroup;
  positionLayer: LayerGroup;
}

const iconOf = (L: Leaflet, html: HTMLElement, size: number) =>
  L.divIcon({ html, className: '', iconSize: [size, size] });

const cacheDot = ({ L, renderer }: LoadedMap, entry: MapMarker) =>
  L.circleMarker(toLatLng(entry), { renderer, ...markerStyle(entry) })
    // Built on opening: thousands of dots are drawn and few are ever named.
    .bindTooltip(() => textElement(entry.label));

/** The only Leaflet wrapper: draws exactly the content and position it is given. */
export default function MapView({
  content,
  background,
  guideLine,
  position,
  frame,
  follow,
  coveredBottom,
  onSelectTrail,
  onSelectCache,
  onUserPan,
  labels,
}: MapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<LoadedMap>();
  const labelsRef = useRef(labels);
  const callbacks = useRef({ onSelectTrail, onSelectCache, onUserPan });
  const coveredRef = useRef(coveredBottom);
  const followRef = useRef(follow);
  const markersRef = useRef({ background, content });
  // How to show the last frame again; unset once the user or following has moved the map on.
  const reframe = useRef<() => void>(undefined);

  useEffect(() => {
    callbacks.current = { onSelectTrail, onSelectCache, onUserPan };
    coveredRef.current = coveredBottom;
    followRef.current = follow;
    markersRef.current = { background, content };
  });

  useEffect(() => {
    let cancelled = false;
    let map: LeafletMap | undefined;
    let zoomAnimating = false;
    let stopWatching = () => {};
    void (async () => {
      // Imported here: Leaflet touches window on import, which the static prerender has none of.
      const L = (await import('leaflet')).default;
      if (cancelled || !containerRef.current) return;
      const { zoomIn, zoomOut, attribution } = labelsRef.current;
      map = L.map(containerRef.current, {
        zoomControl: false,
        attributionControl: false,
      }).setView([51, 10], 5);
      // On the left, clear of the buttons: raised above the sheet, it would cover the lowest one on a small phone.
      L.control.attribution({ position: 'bottomleft' }).addTo(map);
      const zoomControl = L.control
        .zoom({
          position: 'topright',
          zoomInTitle: zoomIn,
          zoomOutTitle: zoomOut,
        })
        .addTo(map);
      const tiles = L.tileLayer(
        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        {
          maxZoom: 19,
          // A pinch would otherwise fetch a screenful at every zoom level it passes on OpenStreetMap's volunteer-run servers.
          updateWhenZooming: false,
          // A CORS tile is a readable response public/sw.js can keep for offline; an opaque one is not.
          crossOrigin: true,
          attribution: `&copy; <a href="https://www.openstreetmap.org/copyright">${attribution}</a>`,
        },
      );
      stopWatching = watchUserMoves(map, zoomControl, () => {
        reframe.current = undefined;
        callbacks.current.onUserPan?.();
      });
      map.on('zoomanim', () => (zoomAnimating = true));
      // Not moveend, which a resize fires too, in the middle of an animation.
      map.on('zoomend', () => (zoomAnimating = false));
      setLoaded({
        L,
        map,
        tiles,
        // A generous tolerance, so a fingertip hits a thin trail line.
        renderer: L.canvas({ padding: 0.5, tolerance: 8 }),
        lineLayer: L.layerGroup().addTo(map),
        guideLayer: L.layerGroup().addTo(map),
        backgroundLayer: L.layerGroup().addTo(map),
        markerLayer: L.layerGroup().addTo(map),
        overlayLayer: L.layerGroup().addTo(map),
        positionLayer: L.layerGroup().addTo(map),
      });
    })();
    return () => {
      cancelled = true;
      stopWatching();
      setLoaded(undefined);
      const removed = map;
      // Leaflet 1.9 ends a zoom animation on a timer that remove() leaves running, which then reads the removed pane.
      if (zoomAnimating)
        removed?.once('zoomend', () =>
          removed.once('moveend', () => removed.remove()),
        );
      else removed?.remove();
    };
  }, []);

  // Leaflet reports the topmost marker within a fingertip's reach, on a dense trail often a neighbour of the one tapped.
  const selectNearest = useCallback(
    ({ originalEvent }: LeafletMouseEvent) => {
      if (!loaded) return;
      const { map } = loaded;
      // The event's own point is that marker's centre, not where the finger was.
      const tapped = map.mouseEventToLayerPoint(originalEvent);
      const { background, content } = markersRef.current;
      const { code } = nearestMarker(
        [...background, ...content.markers],
        (marker) => map.latLngToLayerPoint(toLatLng(marker)).distanceTo(tapped),
      );
      callbacks.current.onSelectCache?.(code);
    },
    [loaded],
  );

  useEffect(() => {
    if (!loaded) return;
    const { L, renderer, lineLayer, guideLayer, markerLayer, overlayLayer } =
      loaded;
    lineLayer.clearLayers();
    markerLayer.clearLayers();
    overlayLayer.clearLayers();
    const selectTrail = (trailId: string) => () => {
      if (trailId) callbacks.current.onSelectTrail?.(trailId);
    };
    for (const line of content.lines) {
      L.polyline(line.points.map(toLatLng), {
        renderer,
        ...lineStyle(line.tone, line.color),
        interactive: line.trailId !== '',
      })
        .on('click', selectTrail(line.trailId))
        .addTo(lineLayer);
    }
    for (const entry of content.markers) {
      if (entry.tone === 'found') {
        L.marker(toLatLng(entry), {
          icon: iconOf(L, foundElement(), 20),
          keyboard: false,
        })
          .bindTooltip(() => textElement(entry.label))
          .on('click', selectNearest)
          .addTo(overlayLayer);
        continue;
      }
      if (entry.tone === 'target') {
        L.marker(toLatLng(entry), {
          icon: iconOf(L, targetPulseElement(), 34),
          interactive: false,
          keyboard: false,
        }).addTo(overlayLayer);
      }
      cacheDot(loaded, entry).on('click', selectNearest).addTo(markerLayer);
    }
    for (const badge of content.badges) {
      L.marker(toLatLng(badge), {
        icon: L.divIcon({
          html: badgeElement(badge),
          className: '',
          iconSize: [26, 26],
          iconAnchor: [13, 30],
        }),
        keyboard: false,
        zIndexOffset: badge.emphasised ? 1000 : 0,
      })
        .on('click', selectTrail(badge.trailId))
        .addTo(overlayLayer);
    }
    for (const spot of content.parking) {
      L.marker(toLatLng(spot), {
        icon: iconOf(L, parkingElement(), 22),
        interactive: false,
        keyboard: false,
      }).addTo(overlayLayer);
    }
    // Not the background too: it is under the new markers already, and restacking thousands of dots costs more than drawing the trails.
    stackAtBottom(lineLayer, guideLayer);
  }, [loaded, content, selectNearest]);

  useEffect(() => {
    if (!loaded) return;
    const { lineLayer, guideLayer, backgroundLayer } = loaded;
    backgroundLayer.clearLayers();
    for (const entry of background) {
      cacheDot(loaded, entry).on('click', selectNearest).addTo(backgroundLayer);
    }
    stackAtBottom(lineLayer, guideLayer, backgroundLayer);
  }, [loaded, background, selectNearest]);

  useEffect(() => {
    if (!loaded) return;
    const { L, renderer, lineLayer, guideLayer } = loaded;
    guideLayer.clearLayers();
    if (guideLine.length === 0) return;
    L.polyline(guideLine.map(toLatLng), {
      renderer,
      ...GUIDE_STYLE,
      interactive: false,
    }).addTo(guideLayer);
    stackAtBottom(lineLayer, guideLayer);
  }, [loaded, guideLine]);

  useEffect(() => {
    if (!loaded || content.wayAhead.length === 0) return;
    return drawWayArrows(loaded, content.wayAhead);
  }, [loaded, content.wayAhead]);

  useEffect(() => {
    if (!loaded) return;
    const { L, positionLayer } = loaded;
    positionLayer.clearLayers();
    if (!position) return;
    const center = toLatLng(position.coordinates);
    L.circle(center, {
      radius: position.accuracyMeters,
      color: '#2563eb',
      weight: 1,
      opacity: 0.4,
      fillColor: '#2563eb',
      fillOpacity: 0.1,
      interactive: false,
    }).addTo(positionLayer);
    L.marker(center, {
      icon: iconOf(L, positionElement(position.heading), 44),
      interactive: false,
      keyboard: false,
      zIndexOffset: 2000,
    }).addTo(positionLayer);
  }, [loaded, position]);

  // Shows the frame once per frame object, keeping clear of what covers the map's bottom.
  useEffect(() => {
    if (!loaded || !frame || frame.points.length === 0) return;
    const { map } = loaded;
    // A fit against a container Leaflet has not measured yet frames the wrong box.
    map.invalidateSize();
    // The follow fit below runs in the same commit, and this fit's zoom animation would outlast it.
    if (followRef.current.length > 0) return;
    const show = frame.zoom === 'keep' ? revealPoint : showView;
    reframe.current = () =>
      show(map, { points: frame.points, coveredBottom: coveredRef.current });
    reframe.current();
  }, [loaded, frame]);

  useEffect(() => {
    if (!loaded || follow.length === 0) return;
    reframe.current = undefined;
    followView(loaded.map, {
      points: follow,
      coveredBottom: coveredRef.current,
    });
  }, [loaded, follow]);

  // After the fits above: added with the map, the tiles of its start view are fetched from OpenStreetMap only to be dropped.
  useEffect(() => {
    if (!loaded) return;
    const stopRetrying = retryFailedTiles(loaded.tiles);
    loaded.tiles.addTo(loaded.map);
    return stopRetrying;
  }, [loaded]);

  // Leaflet caches the container size, so a resize leaves grey tiles until it re-measures; it keeps the centre, which a phone turned sideways has under the sheet.
  useEffect(() => {
    const element = containerRef.current;
    if (!loaded || !element) return;
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      loaded.map.invalidateSize();
      // The height alone changes with the keyboard and the address bar too.
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      reframe.current?.();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [loaded]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={labels.region}
      data-testid="map"
      className="h-full w-full"
      style={{ '--map-covered': `${coveredBottom * 100}dvh` } as CSSProperties}
    />
  );
}
