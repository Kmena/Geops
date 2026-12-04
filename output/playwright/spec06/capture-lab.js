async (page) => {
  const base = 'http://127.0.0.1:56306/spec06-lab.html';
  await page.goto(base);
  await page.evaluate(() => localStorage.clear());
  const results = [];
  for (const scenario of ['gap', 'stale', 'empty', 'historical', 'long']) {
    await page.goto(`${base}?scenario=${scenario}`);
    await page.locator('.leaflet-container').waitFor({ timeout: 15000 });
    if (scenario === 'empty') await page.getByText('No hay posiciones observadas para este período').waitFor();
    else await page.locator('.gps-map-freshness').waitFor();
    if (scenario === 'long') await page.waitForFunction(() => {
      const tiles = document.querySelectorAll('.leaflet-tile').length;
      return tiles > 0 && document.querySelectorAll('.leaflet-tile-loaded').length === tiles;
    }, null, { timeout: 20000 });
    else await page.waitForTimeout(700);
    await page.screenshot({ path: `output/playwright/spec06/w2-${scenario}.png`, fullPage: true });
    results.push({ scenario, freshness: await page.locator('.gps-map-freshness').allTextContents(), gaps: await page.locator('.gps-legend-gap').count(), paths: await page.locator('path.leaflet-interactive').count(), markers: await page.locator('.leaflet-marker-icon').count() });
  }
  await page.goto(`${base}?scenario=normal`);
  await page.locator('.leaflet-container').waitFor();
  await page.locator('summary').filter({ hasText: 'Capas del mapa' }).click();
  await page.screenshot({ path: 'output/playwright/spec06/w2-controls.png', fullPage: true });
  return results;
}
