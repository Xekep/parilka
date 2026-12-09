export function initMap(element, config) {
  if (!element) return;
  if (element instanceof HTMLIFrameElement) {
    element.src = config.map.embedUrl;
    return;
  }
  const start = () => {
    const L = window.L, center = config.map.center;
    if (!L || !Array.isArray(center) || center.length !== 2) {
      element.textContent = 'Откройте карту по ссылке ниже.';
      return;
    }
    const map = L.map(element, {
      center,
      zoom: config.map.zoom || 17,
      scrollWheelZoom: false,
      attributionControl: false,
      zoomControl: false
    });
    L.control.zoom({ position: 'topright', zoomInTitle: 'Приблизить', zoomOutTitle: 'Отдалить' }).addTo(map);
    L.control.attribution({ position: 'bottomright', prefix: false }).addTo(map);
    const osmTiles = L.tileLayer(config.map.tileUrl, {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'
    });
    let tiles = osmTiles, logo;
    const key = config.map.yandexTilesApiKey?.trim();
    if(key||config.map.yandexTilesSigned){
      const url=config.map.yandexTilesSigned?'/api/yandex-tile?x={x}&y={y}&z={z}':'https://tiles.api-maps.yandex.ru/v1/tiles/?apikey='+encodeURIComponent(key)+'&lang=ru_RU&x={x}&y={y}&z={z}&l=map&projection=web_mercator&maptype=map';
      tiles=L.tileLayer(url,{maxZoom:19,referrerPolicy:'strict-origin-when-cross-origin'});
      logo=L.control({position:'bottomleft'});
      logo.onAdd=()=>{
        const link=L.DomUtil.create('a','yandex-map-logo');
        link.href='https://yandex.ru/maps/';link.target='_blank';link.rel='noopener noreferrer';
        const image=document.createElement('img');image.src='/images/yandex-maps-logo.svg';image.alt='Яндекс Карты';image.width=88;image.height=48;link.append(image);
        L.DomEvent.disableClickPropagation(link);
        return link;
      };
      logo.addTo(map);
    }
    L.marker(center, { title: config.name, alt: config.name }).addTo(map);
    const resize = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    resize.observe(element);
    const watch = layer => {
      let loaded=false;
      layer.on('tileload',()=>{loaded=true;element.classList.remove('map-unavailable')});
      layer.on('tileerror',()=>{
        if(loaded)return;
        if(layer!==osmTiles&&map.hasLayer(layer)){
          map.removeLayer(layer);logo?.remove();
          watch(osmTiles);osmTiles.addTo(map);
        }else if(layer===osmTiles)element.classList.add('map-unavailable');
      });
    };
    watch(tiles);tiles.addTo(map);
  };
  // Request only tiles needed for the map actually being viewed.
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        start();
      }
    }, { rootMargin: '100px' });
    observer.observe(element);
  } else start();
}
