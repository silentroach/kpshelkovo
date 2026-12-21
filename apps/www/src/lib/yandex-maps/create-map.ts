import type { YMapDefaultSchemeLayerProps, YMapProps } from '@yandex/ymaps3-types';

export function createYandexMap(
  maps: typeof ymaps3,
  container: HTMLElement,
  props: Omit<YMapProps, 'mode'>,
  schemeProps: YMapDefaultSchemeLayerProps = {}
) {
  const schemeLayer = new maps.YMapDefaultSchemeLayer(schemeProps);
  const map = new maps.YMap(
    container,
    {
      ...props,
      mode: 'auto',
      copyrightsPosition: props.copyrightsPosition ?? 'bottom left',
      distributionPosition: props.distributionPosition ?? 'bottom right'
    },
    [schemeLayer, new maps.YMapDefaultFeaturesLayer({})]
  );
  return { map, schemeLayer };
}
