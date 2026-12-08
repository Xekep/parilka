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
    const tiles = L.tileLayer(config.map.tileUrl, {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'
    }).addTo(map);
    L.marker(center, { title: config.name, alt: config.name }).addTo(map);
    const resize = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    resize.observe(element);
    let loaded = false;
    tiles.on('tileload', () => { loaded = true; });
    tiles.on('tileerror', () => {
      if (!loaded) element.classList.add('map-unavailable');
    });
    tiles.on('tileload', () => element.classList.remove('map-unavailable'));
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
