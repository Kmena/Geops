async (page) => {
  const cases = [
    [50, 1000],
    [650, 10000],
    [650, 100000],
    [2000, 50000],
    [5000, 100000],
  ];
  const results = [];
  for (const [clients, positions] of cases) {
    const samples = [];
    for (let repetition = 0; repetition < 3; repetition += 1) {
      const requests = [];
      const record = (request) => requests.push(request.url());
      page.on('request', record);
      const started = Date.now();
      await page.goto(
        `http://127.0.0.1:56306/spec06-lab.html?commercial=1&clients=${clients}&count=${positions}`,
        { waitUntil: 'domcontentloaded', timeout: 90000 },
      );
      await page.locator('.gps-commercial-panel').waitFor({ timeout: 90000 });
      await page.locator('.leaflet-container').waitFor({ timeout: 90000 });
      await page.locator('.gps-planned-route').waitFor({ state: 'attached', timeout: 90000 });
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const initialWallMs = Date.now() - started;
      const measurement = await page.evaluate(async ({ clients, positions }) => {
        const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const waitUntil = async (predicate) => {
          const deadline = performance.now() + 30000;
          while (!predicate() && performance.now() < deadline)
            await new Promise((resolve) => requestAnimationFrame(resolve));
          if (!predicate()) throw new Error('State did not settle');
          await frames();
        };
        const text = () => document.querySelector('main > p:last-child')?.textContent ?? '';
        const indicators = () => document.querySelector('.gps-commercial-indicators')?.textContent ?? '';
        const beforePins = document.querySelectorAll('.gps-commercial-pin').length;
        let start = performance.now();
        [...document.querySelectorAll('button')]
          .find((button) => button.textContent?.includes('Añadir posición sintética'))?.click();
        await waitUntil(() => text().includes('posiciones') && text().includes(String(positions + 1)));
        const gpsUpdateMs = performance.now() - start;

        start = performance.now();
        [...document.querySelectorAll('button')]
          .find((button) => button.textContent?.includes('Actualizar estados sintéticos'))?.click();
        await waitUntil(() => indicators().includes('6 verificadas'));
        const statusUpdateMs = performance.now() - start;

        start = performance.now();
        const filter = document.querySelector('.gps-commercial-panel select:nth-of-type(2)')
          ?? [...document.querySelectorAll('.gps-commercial-panel select')][1];
        filter.value = 'pending';
        filter.dispatchEvent(new Event('change', { bubbles: true }));
        await waitUntil(() => document.querySelector('.gps-commercial-visible')?.textContent?.includes('6 sedes'));
        const filterMs = performance.now() - start;
        const filteredPins = document.querySelectorAll('.gps-commercial-pin').length;

        start = performance.now();
        filter.value = 'all';
        filter.dispatchEvent(new Event('change', { bubbles: true }));
        await waitUntil(() => document.querySelector('.gps-commercial-visible')?.textContent?.includes(`${clients} sedes`));
        const zoomBefore = document.querySelectorAll('.gps-commercial-pin.is-cluster').length;
        document.querySelector('.leaflet-control-zoom-in')?.click();
        await new Promise((resolve) => setTimeout(resolve, 450));
        await frames();
        const zoomMs = performance.now() - start;
        const zoomAfter = document.querySelectorAll('.gps-commercial-pin.is-cluster').length;
        return {
          gpsUpdateMs,
          statusUpdateMs,
          filterMs,
          zoomMs,
          beforePins,
          filteredPins,
          zoomBefore,
          zoomAfter,
          mapHosts: document.querySelectorAll('.leaflet-container').length,
        };
      }, { clients, positions });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('HeapProfiler.collectGarbage');
      measurement.heapMiB = await page.evaluate(() =>
        performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null,
      );
      await cdp.detach();
      page.off('request', record);
      samples.push({
        initialWallMs,
        ...measurement,
        httpRequests: requests.length,
        apiRequests: requests.filter((url) => url.includes('/api/')).length,
      });
    }
    results.push({ clients, positions, samples });
  }
  const q = (values, fraction) => {
    const sorted = [...values].sort((a, b) => a - b);
    const index = (sorted.length - 1) * fraction;
    const left = Math.floor(index);
    const right = Math.ceil(index);
    return Math.round((sorted[left] + (sorted[right] - sorted[left]) * (index - left)) * 10) / 10;
  };
  return results.map(({ clients, positions, samples }) => ({
    clients,
    positions,
    n: samples.length,
    metrics: Object.fromEntries(
      ['initialWallMs', 'gpsUpdateMs', 'statusUpdateMs', 'filterMs', 'zoomMs', 'heapMiB', 'httpRequests', 'apiRequests']
        .map((key) => [key, { median: q(samples.map((sample) => sample[key]), 0.5), p95: q(samples.map((sample) => sample[key]), 0.95) }]),
    ),
    pinsBefore: samples.map((sample) => sample.beforePins),
    pinsFiltered: samples.map((sample) => sample.filteredPins),
    clustersAfterZoom: samples.map((sample) => sample.zoomAfter),
    mapHosts: samples.map((sample) => sample.mapHosts),
  }));
}
