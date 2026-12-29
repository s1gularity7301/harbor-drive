// Elapsed-time queries. Results arrive a few frames late; nothing ever waits.
export function createGpuTimer(renderer) {
  const gl = renderer.getContext();
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) return { supported: false, ms: {}, begin() {}, end() {}, poll() {} };
  const free = [];
  const waiting = [];
  let open = null;
  const timer = {
    supported: true,
    // Smoothed milliseconds per label, and the latest raw reading.
    ms: {}, raw: {},
    begin(label) {
      if (open || waiting.length > 60) return;
      open = free.pop() ?? { query: gl.createQuery(), label: '' };
      open.label = label;
      gl.beginQuery(ext.TIME_ELAPSED_EXT, open.query);
    },
    end() {
      if (!open) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      waiting.push(open);
      open = null;
    },
    // Calls back once per finished query.
    poll(done) {
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      while (waiting.length && gl.getQueryParameter(waiting[0].query, gl.QUERY_RESULT_AVAILABLE)) {
        const item = waiting.shift();
        if (!disjoint) {
          const ms = gl.getQueryParameter(item.query, gl.QUERY_RESULT) / 1e6;
          timer.raw[item.label] = ms;
          timer.ms[item.label] = timer.ms[item.label] === undefined ? ms : timer.ms[item.label] * 0.9 + ms * 0.1;
          done?.(item.label, ms);
        }
        free.push(item);
      }
    },
  };
  return timer;
}
