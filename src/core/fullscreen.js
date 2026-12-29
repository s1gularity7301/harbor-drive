// Full screen, from a button or with F or F11.
// The browser only allows it straight after a key press or click, so `toggle` has to
// be called from inside that event. Every change is announced as bus 'fullscreen'
// { on }, and a refused request as { on: false, refused: true }.
export function createFullscreen(bus) {
  const page = document.documentElement;
  const api = {
    supported: !!document.fullscreenEnabled,
    get active() { return !!document.fullscreenElement; },
    async toggle() {
      try {
        if (api.active) await document.exitFullscreen();
        else await page.requestFullscreen({ navigationUI: 'hide' });
      } catch {
        bus.emit('fullscreen', { on: api.active, refused: true });
      }
    },
  };
  if (!api.supported) return api;

  document.addEventListener('fullscreenchange', () => {
    // Esc is the pause key. Without this the browser takes it to leave full screen;
    // with it, holding Esc still leaves. Browsers that lack it keep their own rule.
    if (api.active) navigator.keyboard?.lock?.(['Escape'])?.catch(() => {});
    else navigator.keyboard?.unlock?.();
    bus.emit('fullscreen', { on: api.active });
  });
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.code !== 'KeyF' && e.code !== 'F11')) return;
    e.preventDefault();
    if (!e.repeat) api.toggle();
  }, true);
  return api;
}
