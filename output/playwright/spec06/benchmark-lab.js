async (page) => {
  const results = [];
  for (const count of [1000, 10000, 50000, 100000]) {
    for (const before of [true, false]) {
      const requests = [];
      const onRequest = (request) => requests.push(request.url());
      page.on('request', onRequest);
      const start = Date.now();
      await page.goto(`http://127.0.0.1:56306/spec06-lab.html?count=${count}${before ? '&before=1' : ''}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(({ expected, old }) => {
        const paths = document.querySelectorAll('path.leaflet-interactive').length;
        return old ? paths >= expected : paths >= 1 && Boolean(document.querySelector('.gps-map-freshness'));
      }, { expected: count, old: before }, { timeout: 90000 });
      const milliseconds = Date.now() - start;
      const dom = await page.evaluate(() => ({ paths: document.querySelectorAll('path.leaflet-interactive').length, markers: document.querySelectorAll('.leaflet-marker-icon').length, heapBytes: performance.memory?.usedJSHeapSize ?? null }));
      page.off('request', onRequest);
      results.push({ count, version: before ? 'before' : 'after', milliseconds, ...dom, http: requests.length, api: requests.filter((url) => url.includes('/api/')).length });
    }
  }
  return results;
}
