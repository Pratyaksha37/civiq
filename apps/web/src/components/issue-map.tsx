'use client';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Map as LibreMap, Marker } from 'maplibre-gl';
import type { IssueSummary } from '@civiq/shared';

export function IssueMap({
  points = [],
  heatpoints = [],
  selected,
  onPick,
}: {
  points?: IssueSummary[];
  heatpoints?: { longitude: number; latitude: number; count: number }[];
  selected?: [number, number] | null;
  onPick?: (point: [number, number]) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const map = useRef<LibreMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const callback = useRef(onPick);
  const initialData = useRef({ selected, points, heatpoints });
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    callback.current = onPick;
  }, [onPick]);
  useEffect(() => {
    const { selected, points, heatpoints } = initialData.current;
    let disposed = false;
    import('maplibre-gl')
      .then((lib) => {
        if (disposed || !container.current) return;
        try {
          lib.setWorkerUrl(
            new URL(
              'maplibre-gl/dist/maplibre-gl-worker.mjs',
              import.meta.url,
            ).toString(),
          );
          const initial =
            selected ??
            points[0]?.location.coordinates ??
            (heatpoints[0]
              ? ([heatpoints[0].longitude, heatpoints[0].latitude] as [
                  number,
                  number,
                ])
              : [0, 20]);
          const instance = new lib.Map({
            container: container.current,
            center: initial,
            zoom: selected || points.length || heatpoints.length ? 12 : 1,
            cooperativeGestures: true,
            style: {
              version: 8,
              sources: {
                osm: {
                  type: 'raster',
                  tiles: [
                    process.env.NEXT_PUBLIC_MAP_TILE_URL ||
                      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                  ],
                  tileSize: 256,
                  attribution:
                    '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
                },
              },
              layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
            },
          });
          map.current = instance;
          instance.addControl(new lib.NavigationControl(), 'top-right');
          marker.current = new lib.Marker({ color: '#a63a1c' });
          if (selected) marker.current.setLngLat(selected).addTo(instance);
          instance.on('click', (event) => {
            if (callback.current)
              callback.current([
                Number(event.lngLat.lng.toFixed(6)),
                Number(event.lngLat.lat.toFixed(6)),
              ]);
          });
          instance.on('error', () => {
            if (!disposed)
              setError(
                'Some map tiles could not load. Use the coordinates or data table.',
              );
          });
          instance.on('load', () => {
            if (disposed) return;
            if (heatpoints.length) {
              instance.addSource('concentrations', {
                type: 'geojson',
                data: {
                  type: 'FeatureCollection',
                  features: heatpoints.map((p) => ({
                    type: 'Feature',
                    geometry: {
                      type: 'Point',
                      coordinates: [p.longitude, p.latitude],
                    },
                    properties: { count: p.count },
                  })),
                },
              });
              instance.addLayer({
                id: 'heat',
                type: 'heatmap',
                source: 'concentrations',
                paint: {
                  'heatmap-weight': ['get', 'count'],
                  'heatmap-intensity': 0.5,
                  'heatmap-radius': 35,
                  'heatmap-opacity': 0.7,
                },
              });
            }
            instance.addSource('issues', {
              type: 'geojson',
              data: {
                type: 'FeatureCollection',
                features: points.map((point) => ({
                  type: 'Feature',
                  geometry: point.location,
                  properties: { title: point.title, publicId: point.publicId },
                })),
              },
              cluster: true,
              clusterRadius: 40,
            });
            instance.addLayer({
              id: 'clusters',
              type: 'circle',
              source: 'issues',
              filter: ['has', 'point_count'],
              paint: {
                'circle-color': '#f3a98f',
                'circle-radius': [
                  'step',
                  ['get', 'point_count'],
                  18,
                  10,
                  25,
                  50,
                  34,
                ],
                'circle-stroke-color': '#86301a',
                'circle-stroke-width': 2,
              },
            });
            instance.addLayer({
              id: 'reports',
              type: 'circle',
              source: 'issues',
              filter: ['!', ['has', 'point_count']],
              paint: {
                'circle-color': '#86301a',
                'circle-radius': 7,
                'circle-stroke-color': '#fff',
                'circle-stroke-width': 2,
              },
            });
            instance.once('idle', () => {
              if (!disposed) setReady(true);
            });
            // Clusters zoom in to reveal their reports; pins show their
            // title on hover and a pointer so they read as clickable.
            instance.on('click', 'clusters', (event) => {
              const feature = event.features?.[0];
              const clusterId = feature?.properties?.cluster_id;
              const source = instance.getSource('issues');
              if (
                typeof clusterId !== 'number' ||
                !source ||
                !('getClusterExpansionZoom' in source)
              )
                return;
              void (source as import('maplibre-gl').GeoJSONSource)
                .getClusterExpansionZoom(clusterId)
                .then((zoom) => {
                  if (feature?.geometry.type === 'Point')
                    instance.easeTo({
                      center: feature.geometry.coordinates as [number, number],
                      zoom,
                    });
                });
            });
            const hover = new lib.Popup({
              closeButton: false,
              closeOnClick: false,
              offset: 12,
              className: 'map-tooltip',
            });
            for (const layer of ['clusters', 'reports']) {
              instance.on('mouseenter', layer, () => {
                instance.getCanvas().style.cursor = 'pointer';
              });
              instance.on('mouseleave', layer, () => {
                instance.getCanvas().style.cursor = '';
                hover.remove();
              });
            }
            instance.on('mousemove', 'reports', (event) => {
              const feature = event.features?.[0];
              const title = feature?.properties?.title;
              if (
                typeof title === 'string' &&
                feature?.geometry.type === 'Point'
              )
                hover
                  .setLngLat(feature.geometry.coordinates as [number, number])
                  .setText(title)
                  .addTo(instance);
            });
            instance.on('click', 'reports', (event) => {
              const feature = event.features?.[0];
              const id = feature?.properties?.publicId;
              if (typeof id === 'string' && /^CQ-[A-F0-9]{12}$/.test(id))
                router.push(`/issues/${id}`);
            });
          });
        } catch {
          setError(
            'The interactive map is unavailable. Use the address and coordinate fields or the report list.',
          );
        }
      })
      .catch(() =>
        setError(
          'Map could not load. The address fields and report list remain available.',
        ),
      );
    return () => {
      disposed = true;
      marker.current?.remove();
      map.current?.remove();
      map.current = null;
    };
  }, [router]);
  useEffect(() => {
    if (selected && marker.current && map.current) {
      marker.current.setLngLat(selected).addTo(map.current);
      map.current.easeTo({ center: selected, zoom: 14, duration: 0 });
    }
  }, [selected]);
  return (
    <div className="map-wrap" data-map-ready={ready}>
      <div
        className="issue-map"
        ref={container}
        role="region"
        aria-label={
          onPick
            ? 'Choose issue location on the map'
            : heatpoints.length
              ? 'Report concentrations; the same values are listed in the table'
              : 'Map of reports; the same reports are listed below'
        }
      />
      {error && <p role="status">{error}</p>}
      <p className="map-credit">
        Map tiles: OpenStreetMap. Public report pins are approximate.{' '}
        <a
          href="https://www.openstreetmap.org/fixthemap"
          target="_blank"
          rel="noreferrer"
        >
          Report a map issue
        </a>
        .
      </p>
    </div>
  );
}
