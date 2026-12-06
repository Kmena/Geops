// Chromium against the loopback API and persisted synthetic PostGIS fixtures.
async (page) => {
  const evidence = __W6_R1_OUTPUT__;
  const checks = [];
  const errors = [];
  const origin = 'http://127.0.0.1:3501';
  const observeLoad = evidence.includes('spec06-w6-r4');
  const serverErrors = [];
  const startedAt = new Date().toISOString();
  const kmz = '/v1/admin/kmz-imports';
  const screenshot = (name) =>
    page.locator('.gps-map-frame').screenshot({ path: `${evidence}/${name}.png` });
  const check = (condition, label) => {
    if (!condition) throw new Error(label);
    checks.push(label);
  };
  page.on('pageerror', (error) => errors.push(error.message));
  if (observeLoad) {
    page.on('response', (response) => {
      const url = new URL(response.url());
      if (url.origin === origin && url.pathname.startsWith('/v1/admin/') && response.status() >= 500) {
        serverErrors.push({ route: url.pathname, status: response.status(), at: new Date().toISOString() });
      }
    });
  }
  const login = async (email) => {
    await page.goto(`${origin}/login`);
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill('synthetic-password-12345678');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.getByRole('button', { name: 'Cerrar sesión' }).waitFor();
  };
  const get = (path) =>
    page.evaluate(async (url) => {
      const response = await fetch(url);
      return { status: response.status, data: await response.json() };
    }, path);
  const post = (path, body, headers = {}) =>
    page.evaluate(
      async ({ path, body, headers }) => {
        const me = await fetch('/v1/admin/auth/me').then((response) => response.json());
        const response = await fetch(path, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': me.csrf_token,
            ...headers,
          },
          body: JSON.stringify(body),
        });
        return { status: response.status, data: await response.json() };
      },
      { path, body, headers },
    );
  const apply = async (day, end = '16:00') => {
    await page.locator('.gps-custom-period input').first().fill(`${day}T15:00`);
    await page.locator('.gps-custom-period input').nth(1).fill(`${day}T${end}`);
    await page.getByRole('button', { name: 'Aplicar período' }).click();
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await login('owner@example.invalid');
  await page.goto(`${origin}/gps/devices`);
  await page.getByRole('heading', { name: 'Mapa y recorrido' }).waitFor();
  const devices = (await get('/v1/admin/gps-devices')).data.items;
  const tracked = devices.find(
    (device) => device.display_label === 'R2 synthetic device',
  ).device_id;
  const other = devices.find(
    (device) => device.display_label === 'Dispositivo Chrome E2E',
  ).device_id;
  const device = page.locator('.gps-device-selector select');
  await device.selectOption(tracked);
  await page.locator('.gps-period-options select').first().selectOption('UTC');
  await page.getByRole('button', { name: 'Personalizado' }).click();
  await apply('2026-12-04');
  const extraPin = page.locator('.gps-commercial-pin.is-off-route-verified[title*="Sede C"]');
  await extraPin.waitFor({ timeout: 30000 });
  const panel = page.locator('.gps-commercial-panel');
  const route = panel.getByLabel('Ruta de la jornada');
  check(
    await route.isDisabled(),
    'No-route period shows an additional visit without a planned route',
  );
  const candidateToggle = page.getByRole('checkbox', { name: 'Candidatos KMZ' });
  await candidateToggle.waitFor();
  check(
    !(await candidateToggle.isChecked()) && !(await page.locator('.gps-kmz-pin').count()),
    'KMZ is off by default',
  );
  const visitsUrl = `/v1/admin/commercial-extra-visits?device_id=${tracked}&from=2026-12-04T15%3A00%3A00.000Z&to=2026-12-04T16%3A00%3A00.000Z`;
  const before = await get(visitsUrl);
  const catalogUrl = '/v1/admin/catalog-map/sites?limit=500';
  const beforeCatalog = await get(catalogUrl);
  const list = await get(kmz);
  const owned = list.data.items.find((item) => item.file_name === 'candidatos-w6-r1.kmz');
  const empty = list.data.items.find((item) => item.file_name === 'sin-candidatos-w6-r1.kmz');
  check(
    Boolean(owned && empty) &&
      list.data.items.every((item) => item.file_name !== 'importacion-ajena-w6-r1.kmz'),
    'Import picker exposes owned files only',
  );
  check(
    (await get(`${kmz}/15335a31-6540-4a8f-921a-8895aa6e6725/review/map?scope=client-candidates`))
      .status === 404,
    'An authorized reviewer cannot access another owner’s import by ID',
  );
  const path = `${kmz}/${owned.import_id}/review/map?scope=client-candidates`;
  const candidates = await get(path);
  check(
    candidates.status === 200 && candidates.data.items.length === 2,
    'Real scoped API excludes matched clients and reference points',
  );
  await candidateToggle.check();
  const files = page.getByLabel('Importación de revisión');
  await files.locator(`option[value="${owned.import_id}"]`).waitFor({ state: 'attached' });
  check((await files.inputValue()) === '', 'Enabling KMZ still requires explicit file selection');
  await files.selectOption(owned.import_id);
  const cluster = page.locator('.gps-kmz-pin[title="2 candidatos KMZ"]');
  await cluster.waitFor({ timeout: 20000 });
  check(await extraPin.isVisible(), 'KMZ cluster coexists with the confirmed commercial pin');
  await cluster.click();
  await page
    .getByRole('group', { name: 'Candidatos KMZ agrupados' })
    .getByRole('button', { name: 'Candidato sintético Alfa' })
    .click();
  await page
    .locator('.gps-kmz-control')
    .getByText('Candidato sintético Alfa', { exact: true })
    .waitFor();
  check(
    JSON.stringify((await get(visitsUrl)).data) === JSON.stringify(before.data),
    'Candidate selection preserves the verified visits returned by the API',
  );
  check(
    beforeCatalog.status === 200 &&
      JSON.stringify((await get(catalogUrl)).data) === JSON.stringify(beforeCatalog.data),
    'Displaying and selecting a candidate leaves the confirmed catalog identical',
  );
  await screenshot('01-candidatos-y-visita-adicional');
  await page.setViewportSize({ width: 390, height: 844 });
  check(await page.locator('.gps-kmz-control').evaluate((node) => node.scrollWidth <= node.clientWidth + 1), 'The candidate controls fit within the mobile map at 390 px');
  await screenshot('02-candidato-movil');
  await page.setViewportSize({ width: 1440, height: 900 });
  await files.selectOption(empty.import_id);
  await page.getByText('0 candidatos KMZ', { exact: true }).waitFor();
  check(
    !(await page.locator('.gps-kmz-pin').count()),
    'Switching imports clears old candidates and selection',
  );
  await candidateToggle.uncheck();

  await apply('2026-12-05');
  await page
    .locator('.gps-commercial-indicators')
    .filter({ hasText: '1 no verificables' })
    .waitFor({ timeout: 20000 });
  check(
    !(await route.isDisabled()) && !(await extraPin.count()),
    'Changing dates replaces old pins, indicators, and route context',
  );
  await screenshot('03-contexto-ruta-sin-evidencia');
  await apply('2026-12-05', '17:00');
  await route
    .locator('option', { hasText: 'Ruta alternativa W6-R1' })
    .waitFor({ state: 'attached', timeout: 20000 });
  await route.selectOption({ label: 'Ruta alternativa W6-R1 v1 · 2026-12-05' });
  const alternatePin = page.locator('.gps-commercial-pin[title*="Sede A"]');
  await alternatePin.waitFor({ timeout: 20000 });
  check(
    !(await page.locator('.gps-commercial-pin.is-unverifiable[title*="Sede B"]').count()),
    'Selecting the second persisted route replaces the previous route status',
  );
  const obsolete = page.waitForRequest(
    (request) =>
      request.url().includes('commercial-extra-visits?') && request.url().includes(tracked),
  );
  await apply('2026-12-04');
  await obsolete;
  await device.selectOption(other);
  await panel.getByText(/Sin ruta vinculada verificable/).waitFor({ timeout: 20000 });
  check(
    (await route.isDisabled()) && !(await extraPin.count()),
    'Device without an authorized day clears old seller evidence and route',
  );
  await device.selectOption(tracked);
  await extraPin.waitFor({ timeout: 20000 });
  check(
    await route.isDisabled(),
    'Returning to the original device restores only its period context',
  );

  const originalSeller = before.data.agent_id;
  const workdays = (
    await get(`/v1/admin/commercial-workdays?agent_id=${originalSeller}&local_date=2026-12-04`)
  ).data.items;
  const authorizedWindow = workdays.find((window) =>
    window.starts_at.startsWith('2026-12-04T15:00'),
  );
  const revoked = await post(`/v1/admin/commercial-workdays/${authorizedWindow.id}/revoke`, {
    reason: 'Revocación sintética W6-R1',
  });
  check(
    revoked.status === 200 && revoked.data.state === 'REVOKED',
    'Authorized workday really revoked on the API',
  );
  await apply('2026-12-05');
  await apply('2026-12-04');
  await panel.getByText(/Sin jornada comercial autorizada/).waitFor({ timeout: 20000 });
  check(
    !(await extraPin.count()) && (await get(visitsUrl)).data.items.length === 0,
    'Revoking the day removes its former accreditation in API and UI',
  );
  await screenshot('04-contexto-sin-jornada');

  const eligible = (await get('/v1/admin/agent-devices/unassigned-agents')).data.items;
  const replacement = eligible.find((item) => item.code === 'W6R1SELLER');
  const priorLink = (await get(`/v1/admin/agents/${originalSeller}/device-link`)).data.link;
  const moved = await post(
    `/v1/admin/agent-device-links/${priorLink.id}/reassign`,
    {
      agent_id: replacement.id,
      at: '2026-12-05T14:30:00Z',
      reason: 'Reasignación sintética W6-R1',
    },
    { 'idempotency-key': crypto.randomUUID(), 'if-match': `"${priorLink.version}"` },
  );
  check(
    moved.status === 200 || moved.status === 201,
    `Device link reassigned to the second seller (${moved.status})`,
  );
  await apply('2026-12-05');
  await route
    .locator('option:checked', { hasText: 'Ruta alternativa W6-R1' })
    .waitFor({ state: 'attached', timeout: 20000 });
  const context = await get(visitsUrl.replaceAll('2026-12-04', '2026-12-05'));
  check(
    context.data.agent_id === replacement.id &&
      context.data.items.length === 0 &&
      !(await extraPin.count()) &&
      !(await route.locator('option', { hasText: 'Ruta R2' }).count()),
    'New seller receives only the new route and no accreditation from the prior seller',
  );
  await screenshot('05-vendedor-reasignado');

  const anonymous = await page.evaluate(async (url) => {
    const response = await fetch(url, { credentials: 'omit' });
    return response.status;
  }, path);
  check(anonymous === 401, 'Anonymous candidate reads are denied');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await page.locator('input[name="email"]').waitFor();
  await login('outsider@example.invalid');
  check(
    (await get(path)).status === 403,
    'Authenticated actor without import permission cannot read candidates',
  );
  check(errors.length === 0, `No browser errors (${errors.join(', ')})`);
  return {
    result: serverErrors.length ? 'FAIL' : 'PASS',
    checks,
    captures: 5,
    ...(observeLoad ? { startedAt, finishedAt: new Date().toISOString(), serverErrors } : {}),
  };
}
