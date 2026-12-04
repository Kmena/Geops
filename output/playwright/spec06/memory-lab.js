async (page) => {
  const results = [];
  for (const count of [1000, 10000, 50000, 100000]) {
    for (const before of [true, false]) {
      await page.goto(`http://127.0.0.1:56306/spec06-lab.html?count=${count}${before ? '&before=1' : ''}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(({ expected, old }) => old ? document.querySelectorAll('path.leaflet-interactive').length >= expected : Boolean(document.querySelector('.gps-map-freshness')) && document.querySelectorAll('path.leaflet-interactive').length >= 1, { expected: count, old: before }, { timeout: 90000 });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('HeapProfiler.collectGarbage');
      const heap = await cdp.send('Runtime.getHeapUsage');
      await cdp.detach();
      results.push({ count, version: before ? 'before' : 'after', heapMiB: +(heap.usedSize / 1048576).toFixed(1), embedderMiB: +(heap.embedderHeapUsedSize / 1048576).toFixed(1) });
    }
  }
  return results;
}
