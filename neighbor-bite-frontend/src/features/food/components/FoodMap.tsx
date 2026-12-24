/// <reference types="leaflet.markercluster" />
import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Circle, CircleMarker, MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import 'leaflet/dist/leaflet.css';
import 'react-leaflet-cluster/dist/assets/MarkerCluster.css';
import type { MapBounds, MapItem, MapResult } from '../types/food.types';
import { STATUS_LABELS, type SavedView } from '../utils/mapView';
import './FoodMap.scss';

// CARTO's dark basemap (OpenStreetMap data). No key needed at this volume; to
// move to a paid provider later, change these two values.
const TILE_URL = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';

// Pins are only accurate to about 1 km, so don't zoom in to street level,
// where a pin would look like an exact address.
const MAX_ZOOM = 16;
const MIN_ZOOM = 3;

/** Where to move the map once: a key so the same request is not repeated. */
export interface FitRequest {
  key: string;
  bounds: L.LatLngBounds | null;
}

interface FoodMapProps {
  items: MapItem[];
  origin: MapResult['origin'];
  radiusKm: number | null;
  fit: FitRequest | null;
  initialView: SavedView | null;
  selectedId: number | null;
  hoveredId: number | null;
  onSelect: (id: number) => void;
  /** The area on screen, after the map stops moving (debounced). */
  onBounds: (bounds: MapBounds, view: SavedView) => void;
}

// One icon per look, shared by every pin that looks the same.
const iconCache = new Map<string, L.DivIcon>();

function pinIcon(item: MapItem, state: 'selected' | 'hovered' | null) {
  const key = `${item.status}|${item.is_mine}|${state}`;
  let icon = iconCache.get(key);
  if (!icon) {
    const classes = ['fm-pin', `fm-pin--${item.status.toLowerCase()}`];
    if (item.is_mine) classes.push('fm-pin--mine');
    if (state) classes.push(`is-${state}`);
    icon = L.divIcon({
      className: 'fm-pin-wrap',
      // The glyph's shape repeats the status (full, half, ring), so it's not colour alone.
      html: `<span class="${classes.join(' ')}"><span class="fm-pin-glyph"></span></span>`,
      iconSize: [30, 38],
      iconAnchor: [15, 36],
    });
    iconCache.set(key, icon);
  }
  return icon;
}

function clusterIcon(cluster: L.MarkerCluster) {
  const count = cluster.getChildCount();
  const size = count < 10 ? 34 : count < 50 ? 40 : 46;
  return L.divIcon({
    className: 'fm-cluster-wrap',
    html: `<span class="fm-cluster" style="width:${size}px;height:${size}px">${count}</span>`,
    iconSize: [size, size],
  });
}

function boundsOf(map: L.Map): MapBounds {
  const b = map.getBounds();
  const clamp = (n: number, limit: number) => Math.max(-limit, Math.min(limit, n));
  return {
    min_lng: clamp(b.getWest(), 180),
    min_lat: clamp(b.getSouth(), 90),
    max_lng: clamp(b.getEast(), 180),
    max_lat: clamp(b.getNorth(), 90),
  };
}

/** Reports the visible area 300 ms after the map stops moving, and runs fit requests. */
function MapController({ fit, onBounds }: Pick<FoodMapProps, 'fit' | 'onBounds'>) {
  const map = useMap();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fitted = useRef<string | null>(null);
  const onBoundsRef = useRef(onBounds);

  useEffect(() => {
    onBoundsRef.current = onBounds;
  }, [onBounds]);

  const report = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const center = map.getCenter();
      onBoundsRef.current(boundsOf(map), { center: [center.lat, center.lng], zoom: map.getZoom() });
    }, 300);
  }, [map]);

  useMapEvents({ moveend: report });

  useEffect(() => {
    if (!fit || fitted.current === fit.key) return;
    fitted.current = fit.key;
    if (fit.bounds) map.fitBounds(fit.bounds, { padding: [24, 24], maxZoom: 14, animate: false });
    // Report even if the map didn't move (no moveend then).
    report();
  }, [fit, map, report]);

  useEffect(() => () => clearTimeout(timer.current), []);
  return null;
}

/** Brings the selected pin into view, opening its cluster if needed. */
function SelectionFocus({
  selectedId,
  markers,
  cluster,
}: {
  selectedId: number | null;
  markers: React.RefObject<Map<number, L.Marker>>;
  cluster: React.RefObject<L.MarkerClusterGroup | null>;
}) {
  const map = useMap();
  useEffect(() => {
    if (selectedId === null) return;
    const marker = markers.current.get(selectedId);
    if (!marker) return;
    const group = cluster.current;
    if (group?.hasLayer(marker)) {
      group.zoomToShowLayer(marker);
    } else if (!map.getBounds().contains(marker.getLatLng())) {
      map.panTo(marker.getLatLng());
    }
  }, [selectedId, map, markers, cluster]);
  return null;
}

export function FoodMap({
  items,
  origin,
  radiusKm,
  fit,
  initialView,
  selectedId,
  hoveredId,
  onSelect,
  onBounds,
}: FoodMapProps) {
  const markers = useRef(new Map<number, L.Marker>());
  const cluster = useRef<L.MarkerClusterGroup | null>(null);

  // The first view only; later moves come from fit requests and the user.
  const [[startCenter, startZoom]] = useState<[L.LatLngExpression, number]>(() => {
    if (initialView) return [initialView.center, initialView.zoom];
    if (origin) return [[origin.latitude, origin.longitude], 13];
    return [[20, 0], MIN_ZOOM];
  });

  const originLabel = origin?.source === 'device' ? 'You are here' : (origin?.label ?? 'Your saved address');

  return (
    <MapContainer
      className="fm-map"
      center={startCenter}
      zoom={startZoom}
      minZoom={MIN_ZOOM}
      maxZoom={MAX_ZOOM}
      maxBounds={[
        [-85, -180],
        [85, 180],
      ]}
      maxBoundsViscosity={1}
    >
      <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} subdomains="abcd" maxZoom={20} />
      <MapController fit={fit} onBounds={onBounds} />
      <SelectionFocus selectedId={selectedId} markers={markers} cluster={cluster} />

      {origin && (
        <>
          {radiusKm !== null && (
            <Circle
              center={[origin.latitude, origin.longitude]}
              radius={radiusKm * 1000}
              interactive={false}
              pathOptions={{ className: 'fm-radius' }}
            />
          )}
          <CircleMarker
            center={[origin.latitude, origin.longitude]}
            radius={7}
            pathOptions={{ className: 'fm-origin' }}
          >
            <Tooltip direction="top" offset={[0, -8]}>
              {originLabel}
            </Tooltip>
          </CircleMarker>
        </>
      )}

      <MarkerClusterGroup
        ref={cluster}
        chunkedLoading
        showCoverageOnHover={false}
        // Posts in one neighbourhood share a spot (locations are rounded);
        // once zooming can't separate them, a click fans them out.
        spiderfyOnMaxZoom
        maxClusterRadius={48}
        iconCreateFunction={clusterIcon}
      >
        {items.map((item) => (
          <Marker
            key={item.food_post_id}
            position={[item.latitude, item.longitude]}
            icon={pinIcon(item, item.food_post_id === selectedId ? 'selected' : item.food_post_id === hoveredId ? 'hovered' : null)}
            title={`${item.title}: ${STATUS_LABELS[item.status]}${item.is_mine ? ' (your post)' : ''}`}
            zIndexOffset={item.food_post_id === selectedId ? 1000 : 0}
            keyboard
            eventHandlers={{ click: () => onSelect(item.food_post_id) }}
            ref={(marker) => {
              if (marker) markers.current.set(item.food_post_id, marker);
              else markers.current.delete(item.food_post_id);
            }}
          />
        ))}
      </MarkerClusterGroup>
    </MapContainer>
  );
}
