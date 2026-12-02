if (!window.crossOriginIsolated && 'serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('coi-sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {});
    if (reg.active && !navigator.serviceWorker.controller) location.reload();
    else navigator.serviceWorker.addEventListener('controllerchange', () => location.reload());
  });
}
