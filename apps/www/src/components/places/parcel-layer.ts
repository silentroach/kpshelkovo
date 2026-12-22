import type {
  DrawingStyle,
  LngLatBounds,
  Margin,
  MultiPolygonGeometry,
  PolygonGeometry,
  YMap,
  YMapFeature
} from '@yandex/ymaps3-types';

import type { ParcelPart } from '@/lib/parcels/schema';

import {
  formatParcelLabel,
  getParcelLabelCodes,
  PARCEL_LABEL_MIN_ZOOM,
  PARCEL_LABEL_NORMAL_ZOOM
} from './parcel-label';
import type {
  ParcelLabel,
  ParcelLayer,
  ParcelMapItem,
  ParcelSelectionChange
} from './parcel-layer-types';
import { getFullMapBounds } from './parcel-viewport';

const DETAILS_MIN_ZOOM = 18;
const priceFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 0
});
const areaFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 2
});

const updateLabel = (label: ParcelLabel, item: ParcelMapItem, zoom: number): void => {
  const expanded =
    zoom >= DETAILS_MIN_ZOOM &&
    !item.listing &&
    (item.status === 'available' || item.status === 'reserved');
  if (label.expanded === expanded) {
    return;
  }
  label.expanded = expanded;
  for (const row of label.button.querySelectorAll('.parcel-map-label__detail')) {
    row.remove();
  }
  const details: string[] = [];
  if (item.house) {
    details.push('с домом');
  }
  if (item.listing) {
    details.push('частная продажа');
  }
  if (expanded) {
    for (const [value, className] of [
      [
        item.price === undefined ? undefined : `${priceFormatter.format(item.price)}\u00a0₽`,
        'parcel-map-label__price'
      ],
      [
        item.area === undefined ? undefined : `${areaFormatter.format(item.area / 100)}\u00a0сот.`,
        'parcel-map-label__area'
      ]
    ] as const) {
      if (!value) {
        continue;
      }
      const row = document.createElement('span');
      row.className = `parcel-map-label__detail ${className}`;
      row.textContent = value;
      label.button.append(row);
      details.push(value);
    }
  }
  label.button.setAttribute(
    'aria-label',
    [`Выбрать участок ${getParcelLabelCodes(item).join(' / ')}`, ...details].join(', ')
  );
};

const toMapGeometry = (
  geometry: ParcelMapItem['geometry']
): PolygonGeometry | MultiPolygonGeometry =>
  geometry.type === 'Polygon'
    ? {
        type: 'Polygon',
        coordinates: geometry.coordinates.map((ring) => ring.map(([lng, lat]) => [lng, lat]))
      }
    : {
        type: 'MultiPolygon',
        coordinates: geometry.coordinates.map((polygon) =>
          polygon.map((ring) => ring.map(([lng, lat]) => [lng, lat]))
        )
      };

export const createParcelLayer = (
  map: YMap,
  sdk: typeof ymaps3,
  container: HTMLElement,
  onSelectionChange: ParcelSelectionChange,
  getDuration: () => number,
  getCameraMargin: () => Margin,
  onOutlineError?: (failed: boolean) => void
): ParcelLayer => {
  const itemsByPart = new Map<ParcelPart, readonly ParcelMapItem[]>();
  const features = new Map<string, YMapFeature>();
  const labels = new Map<string, ParcelLabel>();
  let selected: ParcelMapItem | undefined;
  let membership = new Set<string>();
  let outlineEnabled = false;
  let outline: YMapFeature | undefined;
  let outlineRevision = 0;
  let destroyed = false;
  let viewportZoom = map.zoom;
  let viewportBounds = map.bounds;

  const token = (name: string): string => {
    const value =
      getComputedStyle(container).getPropertyValue(name).trim() ||
      document.documentElement.style.getPropertyValue(name).trim();
    if (!value) {
      throw new Error(`Не найден цвет карты ${name}`);
    }
    return value;
  };
  const normalStyle = (item: ParcelMapItem): DrawingStyle => {
    const opacityFactor = membership.size > 0 ? 0.5 : 1;
    const fill =
      item.status === 'available' || item.status === 'reserved'
        ? token('--color-accent')
        : item.status === 'unavailable'
          ? 'oklch(88% 0 0)'
          : undefined;
    return {
      zIndex: -1,
      interactive: true,
      simplificationRate: 0,
      fill,
      fillOpacity: fill ? (item.status === 'unavailable' ? 0.25 : 0.22) * opacityFactor : 0,
      stroke: [
        {
          color: token('--parcel-map-boundary'),
          width: 1,
          opacity: (item.status === 'unavailable' ? 0.2 : 0.5) * opacityFactor
        }
      ]
    };
  };
  const selectedStyle = (): DrawingStyle => ({
    zIndex: -1,
    interactive: true,
    simplificationRate: 0,
    fill: token('--parcel-map-selection'),
    fillOpacity: 0.16,
    stroke: [{ color: token('--parcel-map-selection'), width: 3 }]
  });

  const memberStyle = (): DrawingStyle => ({
    zIndex: -1,
    interactive: true,
    simplificationRate: 0,
    fill: token('--parcel-map-set'),
    fillOpacity: 0.22,
    stroke: [{ color: token('--parcel-map-set'), width: 2, opacity: 0.9 }]
  });
  const baseStyle = (item: ParcelMapItem): DrawingStyle =>
    membership.has(item.code) ? memberStyle() : normalStyle(item);

  const refreshOutline = (): void => {
    const revision = ++outlineRevision;
    if (outline) {
      map.removeChild(outline);
    }
    outline = undefined;
    if (destroyed || !outlineEnabled) {
      return;
    }
    const geometries = [...itemsByPart.values()].flatMap((items) =>
      items.filter((item) => membership.has(item.code)).map((item) => item.geometry)
    );
    if (!geometries.length) {
      return;
    }
    void import('./parcel-set-outline').then(
      ({ createParcelSetOutline }) => {
        if (destroyed || outlineRevision !== revision) {
          return;
        }
        try {
          const feature = createParcelSetOutline(sdk, geometries, token('--parcel-map-set'));
          map.addChild(feature);
          outline = feature;
          onOutlineError?.(false);
        } catch {
          onOutlineError?.(true);
        }
      },
      () => {
        if (!destroyed && outlineRevision === revision) {
          onOutlineError?.(true);
        }
      }
    );
  };

  const clearSelection = (notify = true): void => {
    if (!selected) {
      return;
    }
    features.get(selected.code)?.update({ style: baseStyle(selected) });
    selected = undefined;
    if (notify) {
      onSelectionChange();
    }
  };

  const select = (item: ParcelMapItem, source?: HTMLButtonElement): void => {
    if (selected?.code !== item.code) {
      clearSelection(false);
    }
    selected = item;
    features.get(item.code)?.update({ style: selectedStyle() });
    onSelectionChange(item, source);
  };

  const updateViewport = (zoom: number, bounds: LngLatBounds): void => {
    viewportZoom = zoom;
    viewportBounds = bounds;
    if (!itemsByPart.size || destroyed) {
      return;
    }

    container.classList.toggle('parcel-labels--compact', zoom < PARCEL_LABEL_NORMAL_ZOOM);
    const visible = new Set<string>();
    if (zoom >= PARCEL_LABEL_MIN_ZOOM) {
      const [[west, north], [east, south]] = getFullMapBounds(
        bounds,
        map.size,
        getCameraMargin(),
        map.projection
      );
      for (const items of itemsByPart.values()) {
        for (const item of items) {
          const [lng, lat] = item.labelCoordinates;
          if (lng < west || lng > east || lat < south || lat > north) {
            continue;
          }
          visible.add(item.code);
          const existing = labels.get(item.code);
          if (existing) {
            updateLabel(existing, item, zoom);
            continue;
          }
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'parcel-map-label';
          if (item.status === 'unavailable') {
            button.classList.add('parcel-map-label--unavailable');
          }
          const text = document.createElement('span');
          text.className = 'parcel-map-label__number';
          if (item.multipleCadastralParcels) {
            text.classList.add('parcel-map-label__number--group');
          }
          text.textContent = formatParcelLabel(item);
          for (const kind of ['house', 'listing'] as const) {
            if (!item[kind]) {
              continue;
            }
            const icon = document.createElement('span');
            icon.className = `parcel-map-icon--${kind}`;
            icon.setAttribute('aria-hidden', 'true');
            text.append(icon);
          }
          button.append(text);
          button.addEventListener('click', (event) => {
            event.stopPropagation();
            select(item, event.detail === 0 ? button : undefined);
          });
          const marker = new sdk.YMapMarker({ coordinates: [lng, lat], zIndex: -1 }, button);
          const label: ParcelLabel = { marker, button };
          labels.set(item.code, label);
          updateLabel(label, item, zoom);
          map.addChild(marker);
        }
      }
    }

    for (const [code, label] of labels) {
      if (visible.has(code)) {
        continue;
      }
      map.removeChild(label.marker);
      labels.delete(code);
    }
  };

  const disable = (part: ParcelPart, finishSelection = true): void => {
    const items = itemsByPart.get(part);
    if (!items) {
      return;
    }
    if (selected?.part === part) {
      clearSelection(finishSelection);
    }
    itemsByPart.delete(part);
    for (const item of items) {
      const feature = features.get(item.code);
      if (feature) {
        map.removeChild(feature);
      }
      features.delete(item.code);
      const label = labels.get(item.code);
      if (label) {
        map.removeChild(label.marker);
      }
      labels.delete(item.code);
    }
    refreshOutline();
  };

  return {
    enable(part, parcels) {
      if (destroyed || itemsByPart.has(part)) {
        return;
      }
      itemsByPart.set(part, parcels);
      try {
        for (const item of parcels) {
          const feature = new sdk.YMapFeature({
            id: `parcel-${item.code}`,
            geometry: toMapGeometry(item.geometry),
            style: baseStyle(item),
            onClick: () => select(item)
          });
          features.set(item.code, feature);
          map.addChild(feature);
        }
        updateViewport(viewportZoom, viewportBounds);
        refreshOutline();
      } catch (reason) {
        disable(part, false);
        throw reason;
      }
    },
    disable,
    clearSelection: () => {
      if (!destroyed) {
        clearSelection();
      }
    },
    setMembership(codes, enabled = false) {
      if (destroyed) {
        return;
      }
      membership = new Set(codes);
      outlineEnabled = enabled;
      for (const items of itemsByPart.values()) {
        for (const item of items) {
          features.get(item.code)?.update({
            style: selected?.code === item.code ? selectedStyle() : baseStyle(item)
          });
        }
      }
      refreshOutline();
    },
    focus(code) {
      if (destroyed) {
        return false;
      }
      const part = code.slice(0, 3).toLowerCase() as ParcelPart;
      const item = itemsByPart
        .get(part)
        ?.find((parcel) => parcel.code === code || parcel.aliases?.includes(code));
      if (!item) {
        return false;
      }
      map.update({
        location: {
          center: item.labelCoordinates,
          zoom: PARCEL_LABEL_NORMAL_ZOOM,
          duration: getDuration(),
          easing: 'ease-in-out'
        }
      });
      select(item);
      return true;
    },
    updateViewport,
    destroy() {
      destroyed = true;
      for (const part of itemsByPart.keys()) {
        disable(part, false);
      }
    }
  };
};
