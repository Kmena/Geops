async (page) => {
  const results = [];
  for (const [clients, positions] of [[650, 10000], [5000, 100000]]) {
    await page.goto(`http://127.0.0.1:56306/spec06-lab.html?commercial=1&clients=${clients}&count=${positions}`);
    await page.locator('.gps-commercial-pin.is-cluster').first().waitFor({ state: 'attached', timeout: 60000 });
    for (let step = 0; step < 5; step += 1) {
      const cluster = page.locator('.gps-commercial-pin.is-cluster').first();
      if (!(await cluster.count())) break;
      await cluster.dispatchEvent('click');
      await page.getByRole('button', { name: 'Acercar agrupación' }).click();
      await page.waitForTimeout(250);
    }
    const before = await page.evaluate(() => ({
      pins: document.querySelectorAll('.gps-commercial-pin').length,
      clusters: document.querySelectorAll('.gps-commercial-pin.is-cluster').length,
    }));
    const zoomStart = Date.now();
    await page.getByRole('button', { name: 'Acercar mapa' }).click();
    await page.waitForTimeout(400);
    const zoomMs = Date.now() - zoomStart;
    const afterZoom = await page.evaluate(() => ({
      pins: document.querySelectorAll('.gps-commercial-pin').length,
      clusters: document.querySelectorAll('.gps-commercial-pin.is-cluster').length,
    }));
    const box = await page.locator('.leaflet-container').boundingBox();
    if (!box) throw new Error('No map bounds');
    const panStart = Date.now();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 70, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    const panMs = Date.now() - panStart;
    const afterPan = await page.evaluate(() => ({
      pins: document.querySelectorAll('.gps-commercial-pin').length,
      clusters: document.querySelectorAll('.gps-commercial-pin.is-cluster').length,
      hosts: document.querySelectorAll('.leaflet-container').length,
    }));
    results.push({ clients, positions, before, zoomMs, afterZoom, panMs, afterPan });
  }
  return results;
}
