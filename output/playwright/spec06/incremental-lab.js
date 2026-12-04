async (page) => {
  const results = [];
  for (const count of [1000, 10000, 50000, 100000]) {
    for (const before of [true, false]) {
      await page.goto(`http://127.0.0.1:56306/spec06-lab.html?count=${count}${before ? '&before=1' : ''}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(({ expected, old }) => {
        const paths = document.querySelectorAll('path.leaflet-interactive').length;
        return old ? paths >= expected : paths >= 1 && Boolean(document.querySelector('.gps-map-freshness'));
      }, { expected: count, old: before }, { timeout: 90000 });
      const priorHost = await page.locator('.leaflet-container').elementHandle();
      if (!before) await page.evaluate(() => { window.__spec06OldEndpoint = document.querySelector('.gps-endpoint-latest'); });
      const start = Date.now();
      await page.getByRole('button', { name: 'Añadir posición sintética' }).click();
      await page.waitForFunction(({ expected, old }) => old ? document.querySelectorAll('path.leaflet-interactive').length >= expected + 2 : Boolean(document.querySelector('.gps-endpoint-latest')) && document.querySelector('.gps-endpoint-latest') !== window.__spec06OldEndpoint, { expected: count, old: before }, { timeout: 90000 });
      const milliseconds = Date.now() - start;
      const sameHost = await priorHost.evaluate((element) => element.isConnected);
      const dom = await page.evaluate(() => ({ paths: document.querySelectorAll('path.leaflet-interactive').length, markers: document.querySelectorAll('.leaflet-marker-icon').length }));
      results.push({ count, version: before ? 'before' : 'after', milliseconds, sameHost, ...dom });
    }
  }
  return results;
}
