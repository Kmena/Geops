import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth.js';
import { ApiClientError } from '../api/client.js';
import {
  importsApi,
  type Action,
  type Change,
  type ConfirmationPlan,
  type ConfirmationResult,
  type Detail,
  type Facets,
  type Filters,
  type MapPoint,
  type ReviewRow,
  type Session,
  type Summary,
  type Target,
} from './api.js';
import { KmzMap } from './KmzMap.js';
import {
  canBulkSelect,
  canBulkSelectMapPoint,
  candidateDistance,
  candidateKind,
  confidenceName,
  decisionOptions,
  finding,
  firstFinding,
  groupCandidates,
  mapPointKind,
  mapPointState,
  mapPointVisibleForType,
  signalName,
  suggestedDistinctCodes,
} from './review-guidance.js';
import './imports.css';

const initial: Filters = {
  page: 1,
  limit: 50,
  state: '',
  group: '',
  week: '',
  type: '',
  sort: 'priority',
  search: '',
  record_id: '',
};
const stateName: Record<string, string> = {
  NEW: 'Nuevo',
  EXISTING_MATCH: 'Coincidencia candidata',
  POSSIBLE_DUPLICATE: 'Posible duplicado',
  CONFLICT: 'Conflicto',
  INVALID: 'Inválido',
};
const actionName: Record<Action, string> = {
  CREATE: 'Proponer cliente nuevo',
  LINK: 'Vincular a cliente',
  UPDATE: 'Actualizar campos',
  EXCLUDE: 'Excluir',
  PENDING: 'Pendiente',
};
const friendly = (error: unknown) =>
  error instanceof ApiClientError && error.status === 409
    ? 'Los datos cambiaron. Actualiza la revisión antes de guardar.'
    : error instanceof ApiClientError && error.status === 410
      ? 'El KMZ guardado ya venció. Carga el archivo original para crear otra revisión.'
      : error instanceof ApiClientError && error.status === 403
        ? 'No tienes permiso para realizar esta acción.'
        : 'No se pudo completar la operación. Inténtalo de nuevo.';
const number = (value: number | undefined) => new Intl.NumberFormat('es-GT').format(value ?? 0);
const field = (value: unknown) =>
  value === null || value === undefined || value === '' ? 'Sin dato' : String(value);
const recordLabel = (row: ReviewRow) =>
  row.proposed?.name ?? row.normalized.name ?? 'Elemento sin nombre';
const fieldName: Record<string, string> = {
  name: 'Nombre',
  code: 'Código de referencia',
  latitude: 'Latitud',
  longitude: 'Longitud',
  customer: 'Cliente asociado',
  group: 'Ruta o agrupación',
  week: 'Ruta semanal',
};
const typeName: Record<string, string> = {
  CLIENT_CANDIDATE: 'Cliente candidato',
  REFERENCE_POINT: 'Punto de referencia',
  WEEKLY_STOP: 'Parada semanal',
  GEOGRAPHIC_GROUP: 'Agrupación geográfica',
  ROUTE_CANDIDATE: 'Ruta candidata',
  READY_POINT: 'Puntos nuevos sin conflicto',
  POLYGON: 'Polígono',
  LINE: 'Línea',
  INVALID_OR_OTHER: 'Inválido u otro',
};
const mapTypeOptions = [
  ['', 'Todos'],
  ['READY_POINT', 'Listos para crear'],
  ['CLIENT_CANDIDATE', 'Clientes candidatos'],
  ['WEEKLY_STOP', 'Paradas semanales'],
  ['ROUTE_CANDIDATE', 'Rutas'],
  ['REFERENCE_POINT', 'Otros puntos'],
] as const;
const recordTypeName = (row: ReviewRow) => {
  if (row.route_candidate) return typeName.ROUTE_CANDIDATE;
  if (row.source_kind === 'GEO_FEATURE') return 'Polígono de referencia';
  if (row.source_kind === 'ROUTE_LINE') return 'Trazado de ruta';
  return typeName[row.record_type] ?? 'Elemento KMZ';
};

export function KmzWorkspace() {
  const { id } = useParams();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [capabilities, setCapabilities] = useState<string[] | null>(null);
  const [capabilityError, setCapabilityError] = useState(false);
  const [newReview, setNewReview] = useState(false);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [historySessions, setHistorySessions] = useState<Session[]>([]);
  const [activeCursor, setActiveCursor] = useState<string | null>(null);
  const [historyCursor, setHistoryCursor] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [total, setTotal] = useState(0);
  const [facets, setFacets] = useState<Facets>({
    groups: [],
    weeks: [],
    group_choices: [],
  });
  const [points, setPoints] = useState<MapPoint[]>([]);
  const [filters, setFilters] = useState<Filters>(initial);
  const [searchInput, setSearchInput] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [reviewSelectionOpen, setReviewSelectionOpen] = useState(false);
  const selectionEpoch = useRef(0);
  const bulkHeadingRef = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<'review' | 'preview'>('review');
  const [previewPage, setPreviewPage] = useState(1);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof importsApi.preview>> | null>(
    null,
  );
  const [plan, setPlan] = useState<ConfirmationPlan | null>(null);
  const [applied, setApplied] = useState<ConfirmationResult | null>(null);
  const [confirmationReason, setConfirmationReason] = useState('');
  const [confirmationChecked, setConfirmationChecked] = useState(false);
  const [confirmationKey, setConfirmationKey] = useState<string | null>(null);
  const [bulkAction, setBulkAction] = useState<'CREATE' | 'EXCLUDE' | 'ASSIGN_GROUP'>('EXCLUDE');
  const [bulkReason, setBulkReason] = useState('');
  const [bulkGroup, setBulkGroup] = useState('');
  const [bulkSavedCount, setBulkSavedCount] = useState<number | null>(null);
  const [bulkPreview, setBulkPreview] = useState<Awaited<
    ReturnType<typeof importsApi.bulkPreview>
  > | null>(null);
  const hasWriteCapability = capabilities?.includes('catalog.import.write') ?? false;
  const canWrite = hasWriteCapability && !applied;
  const canConfirm = capabilities?.includes('catalog.import.confirm') ?? false;
  const creationUnavailableReason = applied
    ? 'Esta revisión ya fue aplicada. Para procesar otros puntos, crea una revisión nueva del KMZ guardado.'
    : !hasWriteCapability
      ? 'Tu cuenta puede revisar el KMZ, pero no tiene permiso para preparar clientes nuevos. Se requiere «catalog.import.write».'
      : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: Changing the import id must clear the previous selection.
  useEffect(() => {
    selectionEpoch.current++;
    setChecked([]);
    setSelected(null);
    setReviewSelectionOpen(false);
    setBulkPreview(null);
  }, [id]);
  const refresh = useCallback(async () => {
    if (!id) return;
    const [nextSummary, nextRows, nextFacets, nextPoints] = await Promise.all([
      importsApi.summary(id),
      importsApi.records(id, filters),
      importsApi.facets(id),
      importsApi.map(id),
    ]);
    setSummary(nextSummary);
    setRows(nextRows.items);
    setTotal(nextRows.total);
    setFacets(nextFacets);
    setPoints(nextPoints.items);
  }, [id, filters]);
  useEffect(() => {
    let live = true;
    void importsApi
      .capabilities()
      .then((value) => {
        if (live) setCapabilities(value.capabilities);
      })
      .catch(() => {
        if (live) setCapabilityError(true);
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    let live = true;
    if (id) return;
    setLoading(true);
    void Promise.all([
      importsApi.sessions(undefined, undefined, 'active'),
      importsApi.sessions(undefined, undefined, 'history'),
    ])
      .then(([active, history]) => {
        if (live) {
          setSessions(active.items);
          setHistorySessions(history.items);
          setActiveCursor(active.next_cursor);
          setHistoryCursor(history.next_cursor);
          setLoading(false);
        }
      })
      .catch((failure) => {
        if (live) {
          setError(friendly(failure));
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [id]);
  useEffect(() => {
    let live = true;
    if (!id) return;
    setLoading(true);
    setError('');
    void Promise.all([
      importsApi.summary(id),
      importsApi.records(id, filters),
      importsApi.facets(id),
      importsApi.map(id),
    ])
      .then(([a, b, c, d]) => {
        if (live) {
          setSummary(a);
          setRows(b.items);
          setTotal(b.total);
          setFacets(c);
          setPoints(d.items);
          setLoading(false);
        }
      })
      .catch((failure) => {
        if (live) {
          setError(friendly(failure));
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [id, filters]);
  useEffect(() => {
    let live = true;
    if (!id || !selected) {
      setDetail(null);
      return;
    }
    void importsApi
      .detail(id, selected)
      .then((value) => {
        if (live) setDetail(value);
      })
      .catch(() => {
        if (live) setDetail(null);
      });
    return () => {
      live = false;
    };
  }, [id, selected]);
  useEffect(() => {
    let live = true;
    if (!id || tab !== 'preview' || summary?.reviewed === undefined) return;
    void importsApi
      .preview(id, previewPage)
      .then((value) => {
        if (live) setPreview(value);
      })
      .catch((failure) => {
        if (live) setError(friendly(failure));
      });
    return () => {
      live = false;
    };
  }, [id, tab, previewPage, summary?.reviewed]);
  useEffect(() => {
    let live = true;
    if (!id) return;
    setApplied(null);
    void importsApi
      .result(id)
      .then((value) => {
        if (live && value.state === 'APPLIED') setApplied(value as ConfirmationResult);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [id]);
  const pointById = useMemo(() => new Map(points.map((item) => [item.record_id, item])), [points]);
  const visiblePoints = useMemo(() => {
    const readyPageIds = new Set(rows.map((row) => row.record_id));
    return points.filter((point) => mapPointVisibleForType(point, filters.type, readyPageIds));
  }, [points, rows, filters.type]);
  const visiblePointIds = useMemo(
    () => new Set(visiblePoints.map((point) => point.record_id)),
    [visiblePoints],
  );
  const rowById = useMemo(() => new Map(rows.map((item) => [item.record_id, item])), [rows]);
  const selectedPoint = selected ? pointById.get(selected) : undefined;
  const pageEligible = useMemo(
    () => rows.filter((row) => canBulkSelect(row, bulkAction)).map((row) => row.record_id),
    [rows, bulkAction],
  );
  const wholePageSelected =
    pageEligible.length > 0 && pageEligible.every((id) => checked.includes(id));
  const hiddenSelected = checked.filter((recordId) => !rowById.has(recordId)).length;
  const selectedOutsideMap = checked.filter((recordId) => !visiblePointIds.has(recordId)).length;
  const readyToCreate = checked.filter((recordId) => {
    const point = pointById.get(recordId);
    if (point) return canBulkSelectMapPoint(point, 'CREATE');
    const row = rowById.get(recordId);
    return Boolean(row && canBulkSelect(row, 'CREATE'));
  }).length;
  const weeklyStopsSelected = checked.filter(
    (recordId) =>
      pointById.get(recordId)?.source_kind === 'WEEKLY_STOP' ||
      rowById.get(recordId)?.source_kind === 'WEEKLY_STOP',
  ).length;
  const otherSelected = checked.length - readyToCreate - weeklyStopsSelected;
  const ineligibleSelectedIds = checked.filter((recordId) => {
    const point = pointById.get(recordId);
    if (point) return !canBulkSelectMapPoint(point, bulkAction);
    const row = rowById.get(recordId);
    return !row || !canBulkSelect(row, bulkAction);
  });
  const ineligibleSelected = ineligibleSelectedIds.length;
  const eligibleSelectedIds = checked.filter(
    (recordId) => !ineligibleSelectedIds.includes(recordId),
  );
  function showFilters(next: Filters) {
    selectionEpoch.current++;
    setFilters(next);
    setSelected(null);
    setBulkPreview(null);
    setTab('review');
  }
  function updateFilter(key: keyof Filters, value: string | number) {
    selectionEpoch.current++;
    setFilters((previous) => ({ ...previous, [key]: value, record_id: '', page: 1 }));
    if (key === 'type' && value === 'READY_POINT') setBulkAction('CREATE');
    setSelected(null);
    setBulkPreview(null);
  }
  function focusRecord(recordId: string) {
    selectionEpoch.current++;
    setSelected(recordId);
    setSearchInput('');
    setFilters({ ...initial, record_id: recordId });
    setBulkPreview(null);
    setTab('review');
  }
  function selectMapRecord(recordId: string) {
    setSelected(recordId);
    if (!canWrite) return;
    const point = pointById.get(recordId);
    if (!point) return;
    if (!checked.includes(recordId) && checked.length >= 100) {
      setError('El máximo es 100 registros por lote. Limpia la selección o procesa este lote.');
      return;
    }
    setChecked((current) =>
      current.includes(recordId)
        ? current.filter((item) => item !== recordId)
        : [...current, recordId],
    );
    setBulkPreview(null);
    setNotice('');
  }
  function startSelectedCreation() {
    setBulkAction('CREATE');
    setBulkPreview(null);
    setBulkSavedCount(null);
    requestAnimationFrame(() => bulkHeadingRef.current?.focus());
  }
  function togglePageSelection() {
    const next = wholePageSelected
      ? checked.filter((recordId) => !pageEligible.includes(recordId))
      : [...new Set([...checked, ...pageEligible])];
    if (next.length > 100) {
      setError('El máximo es 100 registros por lote. Limpia la selección o procesa este lote.');
      return;
    }
    setChecked(next);
    setBulkPreview(null);
  }
  async function selectAllReady() {
    if (!id || filters.type !== 'READY_POINT' || total < 1 || total > 100 || busy) return;
    const epoch = selectionEpoch.current;
    setBusy(true);
    setError('');
    try {
      const result = await importsApi.records(id, { ...filters, page: 1, limit: 100 });
      if (epoch !== selectionEpoch.current) return;
      if (
        result.total !== total ||
        result.items.length !== total ||
        result.items.some((row) => !canBulkSelect(row, bulkAction))
      ) {
        setError('Los resultados cambiaron. Actualiza la revisión antes de seleccionarlos.');
        await refresh();
        return;
      }
      setChecked(result.items.map((row) => row.record_id));
      setBulkPreview(null);
    } catch (failure) {
      setError(friendly(failure));
    } finally {
      setBusy(false);
    }
  }
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || !canWrite) return;
    const file = new FormData(event.currentTarget).get('file') as File | null;
    if (!file?.name.toLowerCase().endsWith('.kmz')) {
      setError('Selecciona un archivo KMZ válido.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const session = await importsApi.upload(file, profile.csrf_token, newReview);
      if (session.state === 'READY')
        await importsApi.analyze(session.import_id, profile.csrf_token);
      navigate(`/imports/${session.import_id}`);
    } catch (failure) {
      setError(friendly(failure));
    } finally {
      setBusy(false);
    }
  }
  async function createStoredReview(sourceId: string) {
    if (!profile || !hasWriteCapability || busy) return;
    setBusy(true);
    setError('');
    try {
      const session = await importsApi.newReviewFromStored(sourceId, profile.csrf_token);
      if (session.state === 'READY')
        await importsApi.analyze(session.import_id, profile.csrf_token);
      navigate(`/imports/${session.import_id}`);
    } catch (failure) {
      setError(friendly(failure));
    } finally {
      setBusy(false);
    }
  }
  async function loadMoreSessions(view: 'active' | 'history', cursor: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const page = await importsApi.sessions(undefined, cursor, view);
      if (view === 'active') {
        setSessions((current) => [...current, ...page.items]);
        setActiveCursor(page.next_cursor);
      } else {
        setHistorySessions((current) => [...current, ...page.items]);
        setHistoryCursor(page.next_cursor);
      }
    } catch (failure) {
      setError(friendly(failure));
    } finally {
      setBusy(false);
    }
  }
  async function save(change: Change) {
    if (!id || !detail || !profile || !canWrite) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await importsApi.save(id, detail.record_id, detail.revision, change, profile.csrf_token);
      setPlan(null);
      setConfirmationChecked(false);
      await refresh();
      setDetail(await importsApi.detail(id, detail.record_id));
      setNotice('Revisión guardada en precarga. No se modificó el catálogo.');
    } catch (failure) {
      setError(friendly(failure));
      if (failure instanceof ApiClientError && failure.status === 409) {
        await refresh().catch(() => {});
        setDetail(await importsApi.detail(id, detail.record_id).catch(() => null));
      }
    } finally {
      setBusy(false);
    }
  }
  const bulkInput = {
    record_ids: bulkAction === 'CREATE' ? eligibleSelectedIds : checked,
    action: bulkAction,
    ...(bulkAction === 'EXCLUDE' ? { reason: bulkReason } : {}),
    ...(bulkAction === 'ASSIGN_GROUP' ? { group_id: bulkGroup } : {}),
  };
  async function prepareBulk() {
    if (!id || !profile) return;
    setBulkSavedCount(null);
    setBusy(true);
    setError('');
    try {
      setBulkPreview(await importsApi.bulkPreview(id, bulkInput, profile.csrf_token));
    } catch (failure) {
      setError(friendly(failure));
    } finally {
      setBusy(false);
    }
  }
  async function applyBulk() {
    if (!id || !profile || !bulkPreview) return;
    setBusy(true);
    setError('');
    try {
      const result = await importsApi.bulkApply(
        id,
        bulkInput,
        bulkPreview.digest,
        profile.csrf_token,
      );
      setNotice(`${result.count} decisiones guardadas en precarga.`);
      setBulkSavedCount(bulkAction === 'CREATE' ? result.count : null);
      setPlan(null);
      setConfirmationChecked(false);
      setChecked((current) =>
        current.filter((recordId) => !bulkInput.record_ids.includes(recordId)),
      );
      setBulkPreview(null);
      await refresh();
    } catch (failure) {
      setError(friendly(failure));
      setBulkPreview(null);
    } finally {
      setBusy(false);
    }
  }
  async function validateFinal() {
    if (!id || !profile || !canConfirm) return;
    setBusy(true);
    setError('');
    setPlan(null);
    setConfirmationChecked(false);
    setConfirmationKey(null);
    try {
      setPlan(await importsApi.validate(id, profile.csrf_token));
    } catch (failure) {
      setError(friendly(failure));
    } finally {
      setBusy(false);
    }
  }
  async function confirmFinal() {
    if (
      !id ||
      !profile ||
      !plan ||
      !canConfirm ||
      !confirmationChecked ||
      confirmationReason.trim().length < 8
    )
      return;
    const key = confirmationKey ?? crypto.randomUUID();
    setConfirmationKey(key);
    setBusy(true);
    setError('');
    try {
      const result = await importsApi.confirm(
        id,
        plan,
        confirmationReason.trim(),
        key,
        profile.csrf_token,
      );
      setApplied(result);
      setNotice('Importación aplicada. Se guardó el resultado y la auditoría.');
    } catch (failure) {
      setError(friendly(failure));
    } finally {
      setBusy(false);
    }
  }
  if (capabilities === null)
    return capabilityError ? (
      <div role="alert" className="notice error">
        No se pudo comprobar el acceso a importaciones KMZ. Actualiza la página e inténtalo de
        nuevo.
      </div>
    ) : (
      <p role="status" className="kmz-status">
        Comprobando permisos de importación…
      </p>
    );
  if (!capabilities.includes('catalog.import.read'))
    return (
      <div role="alert" className="notice error">
        No tienes permiso para revisar importaciones KMZ.
      </div>
    );
  if (!id)
    return (
      <div className="kmz-workspace">
        <div className="kmz-heading">
          <div>
            <p className="eyebrow">SPEC-03 · W4</p>
            <h1>Importaciones KMZ</h1>
            <p>Prepara clientes y rutas candidatas para revisión administrativa.</p>
          </div>
        </div>
        {error && (
          <p role="alert" className="notice error">
            {error}
          </p>
        )}
        {canWrite && (
          <section className="panel kmz-upload">
            <h2>Cargar un KMZ</h2>
            <p>
              El archivo se analiza en precarga. Ningún cliente ni visita operativa cambia durante
              esta etapa.
            </p>
            <form onSubmit={(event) => void upload(event)}>
              <label>
                Archivo KMZ
                <input
                  type="file"
                  name="file"
                  accept=".kmz,application/vnd.google-earth.kmz"
                  required
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={newReview}
                  onChange={(event) => setNewReview(event.target.checked)}
                />
                Crear una nueva revisión si este archivo ya se cargó
              </label>
              <button type="submit" disabled={busy}>
                {busy ? 'Analizando archivo…' : 'Cargar y analizar'}
              </button>
            </form>
          </section>
        )}
        <section className="panel">
          <h2>Revisiones en curso</h2>
          {loading ? (
            <p role="status">Cargando importaciones…</p>
          ) : sessions.length === 0 ? (
            <p className="empty">No hay revisiones en curso.</p>
          ) : (
            <ul className="kmz-session-list">
              {sessions.map((session) => (
                <li key={session.import_id}>
                  <div>
                    <strong>{session.file_name ?? 'Importación KMZ'}</strong>
                    <small>
                      {new Date(session.created_at).toLocaleString('es-GT')} ·{' '}
                      {number(session.record_count)} registros ·{' '}
                      {session.state === 'PROCESSING' ? 'En análisis' : 'Lista para revisar'}
                    </small>
                  </div>
                  <Link to={`/imports/${session.import_id}`}>Continuar revisión</Link>
                </li>
              ))}
            </ul>
          )}
          {activeCursor && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void loadMoreSessions('active', activeCursor)}
            >
              Mostrar más revisiones
            </button>
          )}
        </section>
        {historySessions.length > 0 && (
          <details className="panel kmz-history">
            <summary>Historial de revisiones aplicadas</summary>
            <p>
              Estas decisiones ya se confirmaron. Puedes consultar el resultado o iniciar otra
              revisión si el archivo sigue disponible.
            </p>
            <ul className="kmz-session-list">
              {historySessions.map((session) => (
                <li key={session.import_id}>
                  <div>
                    <strong>{session.file_name ?? 'Importación KMZ'}</strong>
                    <small>
                      Aplicada el{' '}
                      {new Date(session.applied_at ?? session.created_at).toLocaleString('es-GT')} ·{' '}
                      {number(session.record_count)} registros
                    </small>
                  </div>
                  <div className="kmz-session-actions">
                    <Link to={`/imports/${session.import_id}`}>Ver resultado</Link>
                    {hasWriteCapability &&
                      session.state === 'READY' &&
                      new Date(session.expires_at).getTime() > Date.now() && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void createStoredReview(session.import_id)}
                        >
                          Crear otra revisión
                        </button>
                      )}
                  </div>
                </li>
              ))}
            </ul>
            {historyCursor && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void loadMoreSessions('history', historyCursor)}
              >
                Mostrar más historial
              </button>
            )}
          </details>
        )}
      </div>
    );
  return (
    <div className="kmz-workspace">
      <div className="kmz-heading">
        <div>
          <Link to="/imports" className="kmz-back">
            ← Importaciones
          </Link>
          <p className="eyebrow">SPEC-03 · Revisión administrativa</p>
          <h1>Revisión KMZ</h1>
          <p>
            Comprueba cada propuesta antes de incorporarla. Las decisiones se guardan solo en
            precarga.
          </p>
        </div>
        <div className="kmz-heading-actions">
          <button
            type="button"
            className={tab === 'review' ? 'active' : ''}
            onClick={() => setTab('review')}
          >
            Revisar registros
          </button>
          <button
            type="button"
            className={tab === 'preview' ? 'active' : ''}
            onClick={() => setTab('preview')}
          >
            Resumen previo
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="notice error">
          {error}{' '}
          <button type="button" onClick={() => void refresh()}>
            Reintentar
          </button>
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {creationUnavailableReason && checked.length === 0 && (
        <p role="status" className="notice">
          {creationUnavailableReason}
        </p>
      )}
      {applied && hasWriteCapability && (
        <div className="notice">
          <button type="button" disabled={busy} onClick={() => void createStoredReview(id)}>
            {busy ? 'Preparando revisión…' : 'Crear nueva revisión de este KMZ'}
          </button>
          <p>
            El archivo guardado se vuelve a analizar con el catálogo actual. Podrás elegir los
            puntos pendientes en la nueva revisión. El archivo se conserva 30 días.
          </p>
        </div>
      )}
      {loading && <p role="status">Cargando revisión…</p>}
      {summary && (
        <>
          <section className="kmz-metrics" aria-label="Resumen de revisión">
            {[
              ['Registros', summary.total],
              ['Clientes candidatos', summary.client_candidates],
              ['Rutas candidatas', summary.route_candidates],
              ['Coincidencias', summary.existing_matches],
              ['Posibles duplicados', summary.possible_duplicates],
              ['Conflictos', summary.conflicts],
              ['Inválidos', summary.invalid],
              ['Revisados', summary.reviewed],
              ['Pendientes', summary.pending],
              ['Excluidos', summary.excluded],
            ].map(([label, value]) => (
              <div className="kmz-metric" key={String(label)}>
                <strong>{number(Number(value))}</strong>
                <span>{label}</span>
              </div>
            ))}
          </section>
          <p className="kmz-count-note">
            {number(summary.candidate_relations)} relaciones candidatas entre registros y catálogo;
            pueden existir varias por registro. Ninguna confirma identidad.
          </p>
          <nav className="kmz-review-shortcuts" aria-label="Revisar por tarea">
            <button
              type="button"
              aria-pressed={filters.type === 'READY_POINT'}
              onClick={() => {
                setBulkAction('CREATE');
                showFilters({ ...initial, type: 'READY_POINT' });
              }}
            >
              Puntos nuevos sin conflicto
            </button>
            <button
              type="button"
              aria-pressed={filters.state === 'EXISTING_MATCH'}
              onClick={() => {
                showFilters({ ...initial, state: 'EXISTING_MATCH' });
              }}
            >
              Coincidencias con cliente ({number(summary.existing_matches)})
            </button>
            <button
              type="button"
              onClick={() => {
                showFilters({ ...initial, type: 'ROUTE_CANDIDATE' });
              }}
            >
              Definir rutas ({number(summary.route_candidates)})
            </button>
            <button
              type="button"
              onClick={() => {
                showFilters({ ...initial, type: 'WEEKLY_STOP' });
              }}
            >
              Revisar paradas
            </button>
            <button
              type="button"
              onClick={() => {
                showFilters({ ...initial, state: 'POSSIBLE_DUPLICATE' });
              }}
            >
              Comparar duplicados ({number(summary.possible_duplicates)})
            </button>
            <button
              type="button"
              onClick={() => {
                showFilters({ ...initial, state: 'INVALID' });
              }}
            >
              Corregir inválidos ({number(summary.invalid)})
            </button>
          </nav>
        </>
      )}
      {tab === 'preview' ? (
        <section className="panel kmz-preview">
          <h2>Operaciones propuestas</h2>
          <p>
            Valida las decisiones y confirma únicamente las operaciones aprobadas. Las rutas del KMZ
            quedan como candidatas; no se generan visitas.
          </p>
          <p className="kmz-source-note">
            Los registros pendientes, incluso los que tienen conflictos o son inválidos, quedan
            fuera de esta confirmación. Tras aplicarla, esta revisión se cierra; para procesarlos
            después, crea una nueva revisión desde el KMZ guardado.
          </p>
          {summary && (
            <div className="kmz-preview-totals">
              <span>
                Crear <strong>{number(summary.create_count)}</strong>
              </span>
              <span>
                Actualizar <strong>{number(summary.update_count)}</strong>
              </span>
              <span>
                Vincular <strong>{number(summary.link_count)}</strong>
              </span>
              <span>
                Excluir <strong>{number(summary.excluded)}</strong>
              </span>
              <span>
                Pendientes <strong>{number(summary.pending)}</strong>
              </span>
              <span>
                Conflictos <strong>{number(summary.conflicts)}</strong>
              </span>
              <span>
                Inválidos <strong>{number(summary.invalid)}</strong>
              </span>
              <span>
                Advertencias <strong>{number(summary.warnings)}</strong>
              </span>
            </div>
          )}
          {applied ? (
            <div className="notice" role="status">
              <strong>Importación aplicada</strong> · {number(applied.operations.length)}{' '}
              operaciones · {new Date(applied.applied_at).toLocaleString('es-GT')}. Rutas activadas:
              0. Visitas creadas: 0.
            </div>
          ) : canConfirm ? (
            <div className="kmz-confirmation">
              <button type="button" disabled={busy} onClick={() => void validateFinal()}>
                Validar decisiones para confirmar
              </button>
              {plan && (
                <div>
                  <h3>Resumen final validado</h3>
                  <p>
                    Crear {number(plan.counts.create)} · Actualizar {number(plan.counts.update)} ·
                    Vincular {number(plan.counts.link)} · Excluir {number(plan.counts.exclude)} ·
                    Agrupaciones candidatas {number(plan.counts.groups_candidate)} · Rutas
                    candidatas {number(plan.counts.routes_candidate)}.
                  </p>
                  <p>
                    Advertencias: {number(plan.warnings.length)}. Conflictos bloqueantes:{' '}
                    {number(plan.blocking_issues.length)}.
                  </p>
                  {plan.blocking_issues.length > 0 && (
                    <ul aria-label="Conflictos bloqueantes">
                      {plan.blocking_issues.map((issue) => (
                        <li key={`${issue.record_id}:${issue.code}`}>
                          <button type="button" onClick={() => focusRecord(issue.record_id)}>
                            {finding(issue.code).title} · Revisar registro
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {plan.operational_confirmation_available && (
                    <div>
                      <label>
                        Motivo de confirmación
                        <textarea
                          value={confirmationReason}
                          maxLength={240}
                          onChange={(event) => {
                            setConfirmationReason(event.target.value);
                            setConfirmationKey(null);
                          }}
                        />
                      </label>
                      <label>
                        <input
                          type="checkbox"
                          checked={confirmationChecked}
                          onChange={(event) => setConfirmationChecked(event.target.checked)}
                        />
                        He revisado el resumen y autorizo estas operaciones.
                      </label>
                      <button
                        type="button"
                        disabled={
                          busy || !confirmationChecked || confirmationReason.trim().length < 8
                        }
                        onClick={() => void confirmFinal()}
                      >
                        Confirmar y aplicar importación
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <p>Se requiere el permiso de confirmación para aplicar las decisiones revisadas.</p>
          )}
          {preview?.items.length ? (
            <>
              <div className="kmz-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Registro</th>
                      <th>Propuesta</th>
                      <th>Cambios</th>
                      <th>Atención</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.items.map((item) => (
                      <tr key={item.record_id}>
                        <td>{field(item.source_name)}</td>
                        <td>{item.action ? field(actionName[item.action]) : 'Pendiente'}</td>
                        <td>
                          {item.proposed
                            ? Object.entries(item.proposed)
                                .map(([key, value]) => `${fieldName[key] ?? key}: ${field(value)}`)
                                .join(' · ')
                            : 'Sin correcciones'}
                        </td>
                        <td>
                          {[...item.conflicts, ...item.warnings]
                            .map((flag) => finding(flag).title)
                            .join(', ') || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="kmz-pager">
                <button
                  type="button"
                  disabled={previewPage === 1}
                  onClick={() => setPreviewPage(previewPage - 1)}
                >
                  Anterior
                </button>
                <span>Página {previewPage}</span>
                <button
                  type="button"
                  disabled={preview.items.length < 100}
                  onClick={() => setPreviewPage(previewPage + 1)}
                >
                  Siguiente
                </button>
              </div>
            </>
          ) : (
            <p className="empty">No hay operaciones en esta página.</p>
          )}
        </section>
      ) : (
        <>
          <section className="panel kmz-filters" aria-label="Filtros de revisión">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                updateFilter('search', searchInput.trim());
              }}
            >
              <label>
                Buscar por nombre o código
                <input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  maxLength={120}
                  placeholder="Nombre o código KMZ"
                />
              </label>
              <button type="submit">Buscar</button>
            </form>
            <div className="kmz-filter-grid">
              <label>
                Estado
                <select
                  value={filters.state}
                  onChange={(event) => updateFilter('state', event.target.value)}
                >
                  <option value="">Todos</option>
                  {Object.entries(stateName).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Ruta o agrupación
                <select
                  value={filters.group}
                  onChange={(event) => updateFilter('group', event.target.value)}
                >
                  <option value="">Todas</option>
                  {facets.groups.map((group) => (
                    <option key={group.path} value={group.path}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Ruta semanal
                <select
                  value={filters.week}
                  onChange={(event) => updateFilter('week', event.target.value)}
                >
                  <option value="">Todas</option>
                  {facets.weeks.map((week) => (
                    <option key={week} value={week}>
                      {week}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Tipo (tabla y mapa)
                <select
                  value={filters.type}
                  onChange={(event) => updateFilter('type', event.target.value)}
                >
                  <option value="">Todos</option>
                  {[
                    'READY_POINT',
                    'CLIENT_CANDIDATE',
                    'REFERENCE_POINT',
                    'WEEKLY_STOP',
                    'GEOGRAPHIC_GROUP',
                    'ROUTE_CANDIDATE',
                    'POLYGON',
                    'LINE',
                    'INVALID_OR_OTHER',
                  ].map((type) => (
                    <option key={type} value={type}>
                      {typeName[type] ?? type}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Orden
                <select
                  value={filters.sort}
                  onChange={(event) => updateFilter('sort', event.target.value)}
                >
                  <option value="priority">Atención primero</option>
                  <option value="source">Orden del archivo</option>
                  <option value="name">Nombre</option>
                </select>
              </label>
            </div>
          </section>
          <div className="kmz-review-grid">
            <section className="panel kmz-records">
              <div className="panel-head">
                <div>
                  <h2>Registros</h2>
                  <p>
                    {number(total)} con estos filtros · página {filters.page}
                  </p>
                </div>
                {filters.record_id && (
                  <button type="button" onClick={() => showFilters(initial)}>
                    Mostrar todos
                  </button>
                )}
              </div>
              {filters.type === 'READY_POINT' && (
                <p className="kmz-source-note">
                  Aquí aparecen puntos nuevos con nombre y coordenadas válidos, sin coincidencias,
                  conflictos ni advertencias, y aún sin decisión. No incluye rutas ni paradas
                  semanales. Guardar una propuesta no crea clientes hasta la confirmación final.
                </p>
              )}
              {checked.length > 0 && (
                <div className="kmz-selection-summary">
                  <span role="status">
                    {number(checked.length)} seleccionados
                    {hiddenSelected > 0 ? ` · ${number(hiddenSelected)} fuera de esta página` : ''}
                    {' · máximo 100 por lote'}
                  </span>
                  <span className="kmz-selection-breakdown">
                    {number(readyToCreate)} listos para crear · {number(weeklyStopsSelected)}{' '}
                    paradas semanales · {number(otherSelected)} por revisar
                  </span>
                  {creationUnavailableReason && (
                    <p className="kmz-selection-unavailable" role="status">
                      {creationUnavailableReason}
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={!canWrite || busy || loading}
                    onClick={startSelectedCreation}
                  >
                    Crear clientes seleccionados
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    aria-expanded={reviewSelectionOpen}
                    onClick={() => setReviewSelectionOpen((open) => !open)}
                  >
                    Revisar seleccionados
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setChecked([]);
                      setBulkPreview(null);
                      setReviewSelectionOpen(false);
                    }}
                  >
                    Limpiar selección
                  </button>
                  {reviewSelectionOpen && (
                    <ul className="kmz-selection-list">
                      {checked.map((recordId) => {
                        const point = pointById.get(recordId);
                        const row = rowById.get(recordId);
                        const name = point?.name ?? row?.normalized.name ?? 'Registro';
                        return (
                          <li key={recordId}>
                            <button type="button" onClick={() => focusRecord(recordId)}>
                              <strong>{name}</strong>
                              <small>
                                {point
                                  ? `${mapPointKind(point)} · ${mapPointState(point)}`
                                  : row
                                    ? `${recordTypeName(row)} · ${stateName[row.review_state] ?? row.review_state}`
                                    : 'Tipo desconocido'}{' '}
                                · {recordId.slice(0, 8)}
                              </small>
                            </button>
                            <button
                              type="button"
                              className="kmz-selection-remove"
                              aria-label={`Quitar de la selección ${name} ${recordId.slice(0, 8)}`}
                              onClick={() => {
                                setChecked((current) =>
                                  current.filter((item) => item !== recordId),
                                );
                                setBulkPreview(null);
                              }}
                            >
                              Quitar
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
              {rows.length === 0 ? (
                <p className="empty">No hay registros con estos filtros. Ajusta la búsqueda.</p>
              ) : (
                <>
                  {canWrite && (
                    <div className="kmz-selection-tools">
                      <button
                        type="button"
                        className="secondary"
                        disabled={loading || busy || pageEligible.length === 0}
                        onClick={togglePageSelection}
                      >
                        {wholePageSelected
                          ? 'Quitar selección de esta página'
                          : filters.type === 'READY_POINT' && total <= rows.length
                            ? `Seleccionar todos los resultados (${number(total)})`
                            : `Seleccionar esta página (${pageEligible.length})`}
                      </button>
                      {filters.type === 'READY_POINT' && total <= 100 && total > rows.length && (
                        <button
                          type="button"
                          className="secondary"
                          disabled={loading || busy}
                          onClick={() => void selectAllReady()}
                        >
                          Seleccionar todos los resultados ({number(total)})
                        </button>
                      )}
                    </div>
                  )}
                  {filters.type === 'READY_POINT' && total > 100 && (
                    <p className="kmz-source-note">
                      Hay {number(total)} puntos listos. Procesa una página por vez: el servidor
                      limita cada lote a 100 registros.
                    </p>
                  )}
                  <div className="kmz-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>
                            <span className="sr-only">Seleccionar</span>
                          </th>
                          <th>Registro KMZ</th>
                          <th>Estado</th>
                          <th>Propuesta</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row) => (
                          <tr
                            key={row.record_id}
                            className={selected === row.record_id ? 'selected' : ''}
                          >
                            <td>
                              <input
                                type="checkbox"
                                aria-label={`Seleccionar ${recordLabel(row)}`}
                                checked={checked.includes(row.record_id)}
                                disabled={!canWrite}
                                onChange={(event) => {
                                  if (event.target.checked && checked.length >= 100) {
                                    setError(
                                      'El máximo es 100 registros por lote. Procesa este lote antes de seleccionar más.',
                                    );
                                    return;
                                  }
                                  setChecked((current) =>
                                    event.target.checked
                                      ? [...current, row.record_id]
                                      : current.filter((value) => value !== row.record_id),
                                  );
                                  setBulkPreview(null);
                                }}
                              />
                            </td>
                            <td>
                              <button
                                className="kmz-row-select"
                                type="button"
                                onClick={() => setSelected(row.record_id)}
                                aria-pressed={selected === row.record_id}
                              >
                                <strong>{recordLabel(row)}</strong>
                                <small>
                                  {row.proposed?.code ?? row.normalized.code ?? 'Sin código'} ·{' '}
                                  {row.source_kind === 'DOCUMENT'
                                    ? 'Documento'
                                    : recordTypeName(row)}
                                </small>
                              </button>
                            </td>
                            <td>
                              <span className={`kmz-state ${row.review_state.toLowerCase()}`}>
                                {stateName[row.review_state] ?? row.review_state}
                              </span>
                              {firstFinding(row) && (
                                <small className="kmz-row-reason">{firstFinding(row)}</small>
                              )}
                            </td>
                            <td>{row.action ? actionName[row.action] : 'Pendiente'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="kmz-pager">
                    <button
                      type="button"
                      disabled={filters.page === 1}
                      onClick={() => showFilters({ ...filters, page: filters.page - 1 })}
                    >
                      Anterior
                    </button>
                    <span>
                      {(filters.page - 1) * filters.limit + 1}–
                      {Math.min(filters.page * filters.limit, total)} de {number(total)}
                    </span>
                    <button
                      type="button"
                      disabled={filters.page * filters.limit >= total}
                      onClick={() => showFilters({ ...filters, page: filters.page + 1 })}
                    >
                      Siguiente
                    </button>
                  </div>
                </>
              )}
              {canWrite && (
                <div className="kmz-bulk">
                  <h3 ref={bulkHeadingRef} tabIndex={-1}>
                    Acción masiva segura
                  </h3>
                  <p>
                    {checked.length} registros seleccionados. Los conflictos e inválidos requieren
                    revisión individual y no se pueden procesar en conjunto.
                  </p>
                  <p className="kmz-source-note">
                    Para crear clientes: selecciona los puntos, prepara la propuesta, guarda las
                    decisiones y confirma la importación en «Resumen previo». Elegir una acción aquí
                    no crea clientes.
                  </p>
                  <label>
                    Acción
                    <select
                      value={bulkAction}
                      onChange={(event) => {
                        selectionEpoch.current++;
                        const nextAction = event.target.value as typeof bulkAction;
                        setBulkAction(nextAction);
                        setBulkPreview(null);
                        setBulkSavedCount(null);
                      }}
                    >
                      <option value="EXCLUDE">Excluir</option>
                      <option value="CREATE">Proponer clientes nuevos</option>
                      <option value="ASSIGN_GROUP">Asignar agrupación</option>
                    </select>
                  </label>
                  {eligibleSelectedIds.length > 0 && bulkAction === 'CREATE' && (
                    <p className="kmz-source-note">
                      {number(eligibleSelectedIds.length)} de {number(checked.length)} puntos
                      seleccionados se pueden proponer como clientes. Pulsa «Vista previa» para
                      revisar el lote. Los demás seguirán seleccionados.
                    </p>
                  )}
                  {ineligibleSelected > 0 && (
                    <div className="kmz-bulk-blocked">
                      <p role="status">
                        {number(ineligibleSelected)} seleccionados no admiten esta acción en lote.
                        La selección se conserva; revisa cada caso a continuación.
                      </p>
                      <ul>
                        {ineligibleSelectedIds.map((recordId) => {
                          const point = pointById.get(recordId);
                          const row = rowById.get(recordId);
                          return (
                            <li key={recordId}>
                              <span>
                                {point?.name ?? row?.normalized.name ?? 'Registro'} ·{' '}
                                {recordId.slice(0, 8)} ·{' '}
                                {point?.source_kind === 'WEEKLY_STOP'
                                  ? 'parada semanal: solo se puede vincular a un cliente existente'
                                  : point?.review_state === 'POSSIBLE_DUPLICATE'
                                    ? 'posible duplicado'
                                    : point?.review_state === 'CONFLICT'
                                      ? 'conflicto'
                                      : point?.review_state === 'INVALID'
                                        ? 'inválido'
                                        : 'no apto para creación masiva'}
                              </span>
                              <button
                                type="button"
                                className="secondary"
                                onClick={() => focusRecord(recordId)}
                              >
                                Revisar
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                  {bulkAction === 'EXCLUDE' && (
                    <label>
                      Motivo
                      <input
                        value={bulkReason}
                        onChange={(event) => {
                          setBulkReason(event.target.value);
                          setBulkPreview(null);
                        }}
                        maxLength={500}
                      />
                    </label>
                  )}
                  {bulkAction === 'ASSIGN_GROUP' && (
                    <label>
                      Ruta o agrupación
                      <select
                        value={bulkGroup}
                        onChange={(event) => {
                          setBulkGroup(event.target.value);
                          setBulkPreview(null);
                        }}
                      >
                        <option value="">Seleccionar</option>
                        {facets.group_choices.map((group) => (
                          <option key={group.id} value={group.id}>
                            {group.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button
                    type="button"
                    disabled={
                      busy ||
                      eligibleSelectedIds.length === 0 ||
                      (bulkAction !== 'CREATE' && ineligibleSelected > 0)
                    }
                    onClick={() => void prepareBulk()}
                  >
                    Vista previa
                  </button>
                  {bulkPreview && (
                    <div className="kmz-bulk-confirm">
                      <p>
                        Se propondrán {bulkPreview.count}{' '}
                        {bulkAction === 'CREATE'
                          ? 'clientes nuevos'
                          : bulkAction === 'EXCLUDE'
                            ? 'exclusiones'
                            : 'asignaciones de agrupación'}
                        . Revisa los registros antes de guardar:
                      </p>
                      <ul>
                        {bulkPreview.items.map((item) => (
                          <li key={item.record_id}>{field(item.name)}</li>
                        ))}
                      </ul>
                      <button type="button" disabled={busy} onClick={() => void applyBulk()}>
                        Guardar propuestas en precarga
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setBulkPreview(null)}
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                  {bulkSavedCount !== null && (
                    <div className="kmz-bulk-confirm" role="status">
                      <p>
                        {number(bulkSavedCount)} decisiones guardadas. Los clientes todavía no se
                        han creado.
                      </p>
                      <button type="button" onClick={() => setTab('preview')}>
                        Ir a Resumen previo para validar y confirmar
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
            <div className="kmz-right">
              <section className="panel kmz-map-panel">
                <div className="panel-head">
                  <h2>Mapa de precarga</h2>
                  <small>
                    {number(visiblePoints.length)} de {number(points.length)} puntos visibles
                  </small>
                </div>
                <nav className="kmz-map-type-filter" aria-label="Filtrar tipo en tabla y mapa">
                  {mapTypeOptions.map(([type, label]) => (
                    <button
                      key={type}
                      type="button"
                      aria-pressed={filters.type === type}
                      onClick={() => updateFilter('type', type)}
                    >
                      {label}
                    </button>
                  ))}
                </nav>
                {selectedOutsideMap > 0 && (
                  <p className="kmz-source-note" role="status">
                    {number(selectedOutsideMap)} seleccionados no se ven con este filtro; siguen
                    seleccionados.
                  </p>
                )}
                {filters.type === 'ROUTE_CANDIDATE' && (
                  <p className="kmz-source-note">
                    Las rutas se revisan en la tabla. Abre una ruta para ver su geometría cuando
                    exista.
                  </p>
                )}
                {filters.type === 'READY_POINT' && (
                  <p className="kmz-source-note">
                    El mapa muestra los puntos listos de esta página. Usa «Siguiente» para ver más.
                  </p>
                )}
                <KmzMap
                  points={visiblePoints}
                  selectedId={selected}
                  selectedIds={checked}
                  candidates={detail?.candidates ?? []}
                  geometry={detail?.geometry ?? null}
                  onSelect={selectMapRecord}
                />
                <p className="kmz-source-note">
                  {canWrite
                    ? 'Pulsa un punto para seleccionarlo o quitarlo. Si hay varios en la misma zona, elige el registro en la lista o acerca el mapa. La tabla ofrece la misma selección con teclado.'
                    : 'Pulsa un punto para revisar sus datos. La selección para crear clientes no está disponible en esta revisión.'}
                </p>
                {selectedPoint && (
                  <p className="kmz-map-selected">
                    {checked.includes(selectedPoint.record_id) ? 'Seleccionado' : 'En revisión'}:{' '}
                    {field(selectedPoint.name)}.{' '}
                    <button type="button" onClick={() => focusRecord(selectedPoint.record_id)}>
                      Localizar en tabla
                    </button>
                  </p>
                )}
              </section>
              <ReviewDetail
                importId={id}
                detail={detail}
                groups={facets.group_choices}
                canWrite={canWrite}
                busy={busy}
                save={save}
                onFocusRecord={focusRecord}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ReviewDetail({
  importId,
  detail,
  groups,
  canWrite,
  busy,
  save,
  onFocusRecord,
}: {
  importId: string;
  detail: Detail | null;
  groups: Facets['group_choices'];
  canWrite: boolean;
  busy: boolean;
  save: (change: Change) => Promise<void>;
  onFocusRecord: (recordId: string) => void;
}) {
  const [draft, setDraft] = useState<Change>({ action: 'PENDING' });
  const [targetSearch, setTargetSearch] = useState('');
  const [searchedCustomers, setSearchedCustomers] = useState<Target[]>([]);
  const [searchedEstablishments, setSearchedEstablishments] = useState<Target[]>([]);
  const [targetError, setTargetError] = useState('');
  const [targetKind, setTargetKind] = useState<'CUSTOMER' | 'ESTABLISHMENT'>('CUSTOMER');
  async function findTarget() {
    setTargetError('');
    try {
      const found = await importsApi.targets(importId, targetKind, targetSearch);
      if (targetKind === 'CUSTOMER') setSearchedCustomers(found.items);
      else setSearchedEstablishments(found.items);
    } catch {
      setTargetError('No se pudo buscar en el catálogo.');
    }
  }
  useEffect(() => {
    if (!detail) return;
    setDraft({
      action: detail.action ?? 'PENDING',
      proposed: {
        name: detail.proposed?.name ?? detail.normalized.name ?? '',
        code: detail.proposed?.code ?? '',
        address: detail.proposed?.address ?? '',
        latitude: detail.proposed?.latitude ?? detail.normalized.point?.latitude,
        longitude: detail.proposed?.longitude ?? detail.normalized.point?.longitude,
        group_id: detail.proposed?.group_id ?? null,
        week_label: detail.proposed?.week_label ?? detail.week_label ?? '',
      },
      target_customer_id: detail.target_customer_id,
      target_customer_version: detail.target_customer_version,
      target_establishment_id: detail.target_establishment_id,
      target_establishment_version: detail.target_establishment_version,
      selected_fields: detail.selected_fields ?? [],
      reason: detail.reason ?? '',
      acknowledged_conflict: detail.acknowledged_conflict ?? false,
    });
  }, [detail]);
  if (!detail)
    return (
      <section className="panel kmz-detail">
        <h2>Comparación</h2>
        <p className="empty">
          Selecciona un registro de la tabla o del mapa para revisar sus datos y candidatos.
        </p>
      </section>
    );
  const candidateCustomers = detail.candidates.filter((item) => item.target_type === 'CUSTOMER');
  const groupedCandidates = groupCandidates(detail.candidates);
  const candidateSections = [
    {
      key: 'geops',
      title: 'Ya existen en GEOPS',
      description: 'Compara estos registros de la base antes de vincular o crear un cliente.',
      items: groupedCandidates.geops,
    },
    {
      key: 'code',
      title: 'Solo código repetido en este KMZ',
      description:
        'El código coincide, pero el nombre no. Revisa el otro punto; puedes cambiar el código propuesto antes de crear.',
      items: groupedCandidates.codeOnly,
    },
    {
      key: 'other',
      title: 'Otros indicios del KMZ',
      description: 'Estos puntos se muestran para comparar nombres o ubicaciones.',
      items: groupedCandidates.otherKmz,
    },
  ].filter((section) => section.items.length > 0);
  const codeSuggestions = suggestedDistinctCodes(detail.normalized.code, detail.candidates);
  const candidateEstablishments = detail.candidates.filter(
    (item) => item.target_type === 'ESTABLISHMENT',
  );
  const customerChoices = [
    ...candidateCustomers.map((item) => ({
      id: item.target_id,
      name: item.target_name ?? 'Cliente sin nombre',
      version: item.target_version ?? 0,
    })),
    ...searchedCustomers,
  ].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index);
  const establishmentChoices = [
    ...candidateEstablishments.map((item) => ({
      id: item.target_id,
      name: item.target_name ?? 'Establecimiento',
      version: item.target_version ?? 0,
    })),
    ...searchedEstablishments,
  ].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index);
  const chosen = customerChoices.find((item) => item.id === draft.target_customer_id);
  const currentCustomer = chosen;
  const currentEstablishment = candidateEstablishments.find(
    (item) => item.target_id === draft.target_establishment_id,
  );
  const groupLabel = (path: string | null | undefined) =>
    path
      ? (groups.find((group) => group.path === path)?.name ?? 'Raíz del archivo')
      : 'Sin agrupación';
  const source = {
    name: currentEstablishment?.target_name ?? currentCustomer?.name,
    code:
      currentEstablishment?.target_code ??
      candidateCustomers.find((item) => item.target_id === chosen?.id)?.target_code,
    latitude: currentEstablishment?.latitude,
    longitude: currentEstablishment?.longitude,
    customer: currentCustomer?.name,
    group: null,
    week: null,
  };
  const proposed = {
    name: draft.proposed?.name,
    code: draft.proposed?.code,
    latitude: draft.proposed?.latitude,
    longitude: draft.proposed?.longitude,
    customer: chosen?.name,
    group:
      groups.find((group) => group.id === draft.proposed?.group_id)?.name ??
      groupLabel(detail.parent_path),
    week: draft.proposed?.week_label,
  };
  const update = (key: keyof NonNullable<Change['proposed']>, value: string | number | null) =>
    setDraft((current) => ({ ...current, proposed: { ...current.proposed, [key]: value } }));
  const customerPoint = ['CLIENT_CANDIDATE', 'REFERENCE_POINT', 'WEEKLY_STOP'].includes(
    detail.record_type,
  );
  const canChooseCustomerAction = customerPoint && detail.review_state !== 'INVALID';
  const pointActions = decisionOptions(detail);
  const selectedAction = pointActions.some(([action]) => action === draft.action)
    ? draft.action
    : 'PENDING';
  const routeCode = detail.normalized.code?.toUpperCase();
  const suggestedRouteCode =
    routeCode && /^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(routeCode) ? routeCode : '';
  const routeLink = `/routes?${new URLSearchParams({ kmz_name: detail.normalized.name ?? '', kmz_code: suggestedRouteCode, kmz_import: importId }).toString()}`;
  return (
    <section className="panel kmz-detail" aria-labelledby="kmz-detail-title">
      <div className="panel-head">
        <div>
          <h2 id="kmz-detail-title">
            {detail.route_candidate
              ? 'Ruta candidata'
              : detail.record_type === 'GEOGRAPHIC_GROUP'
                ? 'Agrupación'
                : 'Comparación'}
          </h2>
          <p>{detail.normalized.name ?? 'Elemento sin nombre'}</p>
        </div>
        <span className={`kmz-state ${detail.review_state.toLowerCase()}`}>
          {stateName[detail.review_state] ?? detail.review_state}
        </span>
      </div>
      {customerPoint && (
        <p className="kmz-caution">
          Las coincidencias son indicios. Selecciona el cliente explícitamente antes de vincular o
          actualizar.
        </p>
      )}
      <p className="kmz-source-note">
        Origen KMZ: {field(detail.normalized.name)} · código {field(detail.normalized.code)} ·{' '}
        {groupLabel(detail.parent_path)}. El código es una referencia, no una identidad comercial.
      </p>
      {detail.route_candidate && (
        <div className="kmz-route-next">
          <h3>Definir esta ruta</h3>
          <p>Esta carpeta propone una ruta; una parada semanal individual no es una ruta.</p>
          {detail.route_progress && (
            <dl className="kmz-route-progress">
              <div>
                <dt>Puntos dentro</dt>
                <dd>{number(detail.route_progress.points)}</dd>
              </div>
              <div>
                <dt>Paradas semanales</dt>
                <dd>{number(detail.route_progress.weekly_stops)}</dd>
              </div>
              <div>
                <dt>Pendientes de decidir</dt>
                <dd>{number(detail.route_progress.pending)}</dd>
              </div>
              <div>
                <dt>Con geometría inválida</dt>
                <dd>{number(detail.route_progress.invalid)}</dd>
              </div>
            </dl>
          )}
          <p>
            El KMZ no permite verificar por sí solo que la ruta operativa esté completa. Al crearla
            quedará como borrador; agrega después las sedes y paradas aprobadas.
          </p>
          <Link to={routeLink} className="kmz-route-link">
            Preparar creación de ruta
          </Link>
        </div>
      )}
      {detail.source_kind === 'WEEKLY_STOP' && (
        <p className="kmz-source-note">
          Este punto es una parada semanal dentro de una ruta del KMZ. No crea una ruta ni un
          cliente por sí solo; puedes vincularlo con un cliente existente si la ubicación es válida.
        </p>
      )}
      {customerPoint && (
        <div className="kmz-compare">
          <div>
            <h3>
              {currentCustomer || currentEstablishment
                ? 'Catálogo actual (candidato)'
                : 'Ningún cliente de GEOPS seleccionado'}
            </h3>
            <dl>
              {Object.entries(source).map(([key, value]) => (
                <div key={key}>
                  <dt>{fieldName[key] ?? key}</dt>
                  <dd>{field(value)}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <h3>Datos propuestos</h3>
            <dl>
              {Object.entries(proposed).map(([key, value]) => (
                <div
                  key={key}
                  className={
                    String(value) !== String(source[key as keyof typeof source]) ? 'changed' : ''
                  }
                >
                  <dt>{fieldName[key] ?? key}</dt>
                  <dd>{field(value)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
      {detail.candidates.length > 0 && (
        <div className="kmz-candidates">
          <h3>Comparar coincidencias</h3>
          <div className="kmz-match-counts">
            <span>En GEOPS: {groupedCandidates.geops.length}</span>
            <span>Solo código en KMZ: {groupedCandidates.codeOnly.length}</span>
            <span>Otros indicios del KMZ: {groupedCandidates.otherKmz.length}</span>
          </div>
          {candidateSections.map((section) => (
            <section
              key={section.key}
              className={`kmz-candidate-group kmz-candidate-group--${section.key}`}
            >
              <h4>
                {section.title} ({section.items.length})
              </h4>
              <p>{section.description}</p>
              <ul>
                {section.items.map((item) => (
                  <li key={`${item.target_type}:${item.target_id}`}>
                    <strong>{item.target_name ?? 'Registro sin nombre'}</strong>
                    <span>
                      {candidateKind(item)} · código {field(item.target_code)} ·{' '}
                      {candidateDistance(item.distance_m)} · {confidenceName(item.confidence)}
                    </span>
                    {item.target_parent_path && (
                      <small>
                        Carpeta de origen:{' '}
                        {item.target_parent_name ?? groupLabel(item.target_parent_path)}
                      </small>
                    )}
                    <small>
                      {item.signals.map(signalName).join(', ') || 'Sin señales adicionales'}
                    </small>
                    {item.target_type === 'STAGING_RECORD' && (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => onFocusRecord(item.target_id)}
                      >
                        Abrir el otro registro
                      </button>
                    )}
                    {canWrite && canChooseCustomerAction && item.target_type === 'CUSTOMER' && (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() =>
                          setDraft((current) => ({
                            ...current,
                            action: 'LINK',
                            target_customer_id: item.target_id,
                            target_customer_version: item.target_version,
                            acknowledged_conflict: false,
                          }))
                        }
                      >
                        Preparar vínculo con este cliente
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {(detail.conflicts.length > 0 ||
        detail.warnings.length > 0 ||
        detail.parse_errors.length > 0) && (
        <div className="kmz-flags">
          <h3>Qué requiere atención</h3>
          <ul>
            {[...new Set([...detail.conflicts, ...detail.warnings, ...detail.parse_errors])].map(
              (item) => (
                <li key={item}>
                  <strong>{finding(item).title}</strong>
                  <span>{finding(item).next}</span>
                </li>
              ),
            )}
          </ul>
        </div>
      )}
      {detail.review_state === 'POSSIBLE_DUPLICATE' && detail.candidates.length === 0 && (
        <p className="kmz-caution">
          No se conservó una coincidencia concreta. Busca el cliente en el catálogo antes de crear
          uno nuevo.
        </p>
      )}
      {detail.review_state === 'CONFLICT' && (
        <p className="kmz-caution">
          Compara las coincidencias y el hallazgo antes de decidir. Si eliges vincular o actualizar,
          selecciona un cliente concreto y deja constancia de que resolviste el conflicto.
        </p>
      )}
      {detail.review_state === 'INVALID' && (
        <p className="kmz-caution">
          Este elemento no puede confirmarse como cliente en esta revisión. Consulta el motivo
          arriba; corrige el KMZ y carga una revisión nueva, o exclúyelo con un motivo.
        </p>
      )}
      {canWrite && detail.record_type !== 'GEOGRAPHIC_GROUP' && (
        <form
          className="kmz-edit"
          onSubmit={(event) => {
            event.preventDefault();
            const proposed = { ...draft.proposed };
            if (!proposed.code) delete proposed.code;
            if (!proposed.address) delete proposed.address;
            void save({ ...draft, action: selectedAction, proposed });
          }}
        >
          <h3>Corregir y decidir</h3>
          <p>
            Elige qué hacer con este punto. La decisión queda en precarga hasta la confirmación
            administrativa final.
          </p>
          <fieldset className="kmz-decision-choices">
            <legend>Decisión</legend>
            {pointActions.map(([action, label]) => (
              <button
                key={action}
                type="button"
                className={selectedAction === action ? 'active' : 'secondary'}
                aria-pressed={selectedAction === action}
                onClick={() =>
                  setDraft((current) => ({ ...current, action, acknowledged_conflict: false }))
                }
              >
                {label}
              </button>
            ))}
          </fieldset>
          {!canChooseCustomerAction && (
            <p>Puedes dejar este elemento pendiente o excluirlo con un motivo.</p>
          )}
          {canChooseCustomerAction && (
            <div className="kmz-edit-grid">
              <label>
                Nombre propuesto
                <input
                  value={draft.proposed?.name ?? ''}
                  onChange={(event) => update('name', event.target.value)}
                  maxLength={160}
                />
              </label>
              <div className="kmz-code-field">
                <label htmlFor="kmz-proposed-client-code">
                  Código GEOPS del cliente (opcional)
                </label>
                <input
                  id="kmz-proposed-client-code"
                  value={draft.proposed?.code ?? ''}
                  onChange={(event) => update('code', event.target.value.toUpperCase())}
                  maxLength={40}
                  pattern="[A-Z0-9][A-Z0-9_-]{1,39}"
                  aria-describedby="kmz-proposed-code-help"
                />
                {codeSuggestions.length > 0 && (
                  <div className="kmz-code-suggestions">
                    <p>
                      Si son clientes distintos, usa códigos diferentes. Elige una sugerencia o
                      escribe otro:
                    </p>
                    <div>
                      {codeSuggestions.map((code) => (
                        <button
                          key={code}
                          type="button"
                          className="secondary"
                          aria-pressed={draft.proposed?.code === code}
                          onClick={() => update('code', code)}
                        >
                          Usar {code}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <small id="kmz-proposed-code-help">
                  Si lo dejas vacío, GEOPS asigna un código interno al confirmar. Las sugerencias se
                  comprueban al validar la revisión.
                </small>
              </div>
              <label>
                Dirección aprobada (opcional)
                <input
                  value={draft.proposed?.address ?? ''}
                  onChange={(event) => update('address', event.target.value)}
                  maxLength={300}
                />
              </label>
              <label>
                Latitud
                <input
                  type="number"
                  step="any"
                  min="-90"
                  max="90"
                  value={draft.proposed?.latitude ?? ''}
                  onChange={(event) => update('latitude', Number(event.target.value))}
                />
              </label>
              <label>
                Longitud
                <input
                  type="number"
                  step="any"
                  min="-180"
                  max="180"
                  value={draft.proposed?.longitude ?? ''}
                  onChange={(event) => update('longitude', Number(event.target.value))}
                />
              </label>
              <label>
                Ruta semanal candidata
                <input
                  value={draft.proposed?.week_label ?? ''}
                  onChange={(event) => update('week_label', event.target.value)}
                  maxLength={120}
                />
              </label>
              <label>
                Ruta o agrupación propuesta
                <select
                  value={draft.proposed?.group_id ?? ''}
                  onChange={(event) => update('group_id', event.target.value || null)}
                >
                  <option value="">Conservar agrupación de origen</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {canChooseCustomerAction &&
            (selectedAction === 'LINK' || selectedAction === 'UPDATE') && (
              <div className="kmz-target-search">
                <label>
                  Buscar en catálogo
                  <select
                    value={targetKind}
                    onChange={(event) => setTargetKind(event.target.value as typeof targetKind)}
                  >
                    <option value="CUSTOMER">Clientes</option>
                    <option value="ESTABLISHMENT">Establecimientos</option>
                  </select>
                </label>
                <label>
                  Nombre
                  <input
                    value={targetSearch}
                    minLength={2}
                    maxLength={120}
                    onChange={(event) => setTargetSearch(event.target.value)}
                    placeholder="Escribe al menos dos letras"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void findTarget()}
                  disabled={targetSearch.trim().length < 2}
                >
                  Buscar
                </button>
                {targetError && <p role="alert">{targetError}</p>}
              </div>
            )}
          {canChooseCustomerAction &&
            (selectedAction === 'LINK' || selectedAction === 'UPDATE') && (
              <>
                <label>
                  Cliente existente
                  <select
                    value={draft.target_customer_id ?? ''}
                    onChange={(event) => {
                      const match = customerChoices.find((item) => item.id === event.target.value);
                      setDraft((current) => ({
                        ...current,
                        target_customer_id: match?.id ?? null,
                        target_customer_version: match?.version ?? null,
                        acknowledged_conflict: false,
                      }));
                    }}
                    required
                  >
                    <option value="">Seleccionar cliente explícitamente</option>
                    {customerChoices.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} · versión {item.version}
                      </option>
                    ))}
                  </select>
                </label>
                {chosen && (
                  <p>Seleccionado: {chosen.name}. La distancia por sí sola no valida identidad.</p>
                )}
              </>
            )}
          {canChooseCustomerAction && establishmentChoices.length > 0 && (
            <label>
              Establecimiento existente (opcional)
              <select
                value={draft.target_establishment_id ?? ''}
                onChange={(event) => {
                  const match = establishmentChoices.find((item) => item.id === event.target.value);
                  setDraft((current) => ({
                    ...current,
                    target_establishment_id: match?.id ?? null,
                    target_establishment_version: match?.version ?? null,
                  }));
                }}
              >
                <option value="">Sin establecimiento asociado</option>
                {establishmentChoices.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · versión {item.version}
                  </option>
                ))}
              </select>
            </label>
          )}
          {canChooseCustomerAction && selectedAction === 'UPDATE' && (
            <fieldset>
              <legend>Campos a actualizar</legend>
              {[
                ['name', 'Nombre'],
                ['code', 'Código GEOPS del cliente'],
                ['address', 'Dirección'],
                ['coordinates', 'Coordenadas'],
                ['group', 'Agrupación'],
                ['week', 'Ruta semanal'],
              ].map(([key, label]) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={draft.selected_fields?.includes(key) ?? false}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        selected_fields: event.target.checked
                          ? [...(current.selected_fields ?? []), key]
                          : (current.selected_fields ?? []).filter((item) => item !== key),
                      }))
                    }
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          )}
          {(selectedAction === 'UPDATE' || selectedAction === 'EXCLUDE') && (
            <label>
              Motivo
              <textarea
                value={draft.reason ?? ''}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, reason: event.target.value }))
                }
                maxLength={500}
                required
              />
            </label>
          )}
          {(detail.review_state === 'CONFLICT' ||
            (detail.review_state === 'POSSIBLE_DUPLICATE' && selectedAction === 'CREATE')) &&
            selectedAction !== 'EXCLUDE' &&
            selectedAction !== 'PENDING' && (
              <label className="kmz-check">
                <input
                  type="checkbox"
                  checked={draft.acknowledged_conflict ?? false}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      acknowledged_conflict: event.target.checked,
                    }))
                  }
                />
                Comparé las coincidencias mostradas y resolví manualmente el conflicto o duplicado.
              </label>
            )}
          <button type="submit" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar en precarga'}
          </button>
          <p className="kmz-caution">Guardar aquí no crea clientes ni genera visitas.</p>
        </form>
      )}
    </section>
  );
}
