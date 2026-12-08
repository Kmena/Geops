import type { Action, Candidate, MapPoint, ReviewRow } from './api.js';

export type BulkAction = 'CREATE' | 'EXCLUDE' | 'ASSIGN_GROUP';

export function mapPointKind(point: Pick<MapPoint, 'source_kind' | 'record_type'>): string {
  if (point.source_kind === 'WEEKLY_STOP') return 'Parada semanal';
  if (point.record_type === 'CLIENT_CANDIDATE') return 'Cliente candidato';
  if (point.record_type === 'REFERENCE_POINT') return 'Punto de referencia';
  return 'Punto KMZ';
}

export function mapPointState(point: Pick<MapPoint, 'review_state'>): string {
  switch (point.review_state) {
    case 'NEW':
      return 'Nuevo';
    case 'EXISTING_MATCH':
      return 'Coincidencia candidata';
    case 'POSSIBLE_DUPLICATE':
      return 'Posible duplicado';
    case 'CONFLICT':
      return 'Conflicto';
    case 'INVALID':
      return 'Inválido';
    default:
      return point.review_state;
  }
}

export function mapPointVisibleForType(
  point: MapPoint,
  type: string,
  readyPageIds?: ReadonlySet<string>,
): boolean {
  if (!type) return true;
  if (type === 'READY_POINT') return readyPageIds?.has(point.record_id) ?? false;
  if (type === 'WEEKLY_STOP') return point.source_kind === 'WEEKLY_STOP';
  return point.record_type === type;
}

export function canBulkSelect(row: ReviewRow, action: BulkAction): boolean {
  if (row.review_state === 'CONFLICT' || row.review_state === 'INVALID') return false;
  if (row.action && row.action !== 'PENDING') return false;
  if (action !== 'CREATE') return true;
  const name = row.normalized.name?.trim() ?? '';
  const point = row.normalized.point;
  return (
    row.review_state === 'NEW' &&
    ['CLIENT_CANDIDATE', 'REFERENCE_POINT'].includes(row.record_type) &&
    name.length > 0 &&
    name.length <= 200 &&
    typeof point?.latitude === 'number' &&
    Number.isFinite(point.latitude) &&
    point.latitude >= -90 &&
    point.latitude <= 90 &&
    typeof point.longitude === 'number' &&
    Number.isFinite(point.longitude) &&
    point.longitude >= -180 &&
    point.longitude <= 180
  );
}

export function canBulkSelectMapPoint(point: MapPoint, action: BulkAction): boolean {
  if (point.review_state === 'CONFLICT' || point.review_state === 'INVALID') return false;
  if (point.action && point.action !== 'PENDING') return false;
  if (action !== 'CREATE') return true;
  return (
    point.review_state === 'NEW' &&
    ['CLIENT_CANDIDATE', 'REFERENCE_POINT'].includes(point.record_type) &&
    typeof point.name === 'string' &&
    point.name.trim().length > 0 &&
    point.name.trim().length <= 200 &&
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    point.latitude >= -90 &&
    point.latitude <= 90 &&
    point.longitude >= -180 &&
    point.longitude <= 180
  );
}

export function decisionOptions(
  record: Pick<ReviewRow, 'record_type' | 'source_kind' | 'review_state'>,
): Array<[Action, string]> {
  const customerPoint = ['CLIENT_CANDIDATE', 'REFERENCE_POINT', 'WEEKLY_STOP'].includes(
    record.record_type,
  );
  if (!customerPoint || record.review_state === 'INVALID')
    return [
      ['EXCLUDE', customerPoint ? 'Rechazar punto' : 'Excluir elemento'],
      ['PENDING', 'Decidir después'],
    ];
  return [
    ...(record.source_kind === 'WEEKLY_STOP'
      ? []
      : [['CREATE', 'Cliente nuevo'] as [Action, string]]),
    ['LINK', 'Vincular cliente'],
    ['UPDATE', 'Actualizar cliente'],
    ['EXCLUDE', 'Rechazar punto'],
    ['PENDING', 'Decidir después'],
  ];
}

const findings: Record<string, { title: string; next: string }> = {
  duplicate_name_or_code_in_plan: {
    title: 'Otro cliente de esta revisión tiene el mismo nombre o código',
    next: 'Compara ambos registros y decide si corresponden al mismo cliente.',
  },
  possible_duplicate_customer: {
    title: 'Ya existe un cliente con el mismo nombre o código',
    next: 'Compara el cliente existente antes de aprobar otra creación.',
  },
  CODE_NAME_LOCATION_CONFLICT: {
    title: 'El código coincide, pero el nombre o la ubicación difieren',
    next: 'Compara los registros indicados abajo y confirma manualmente si pertenecen al mismo cliente.',
  },
  IDENTITY_NAME_CONFLICT: {
    title: 'El identificador GEOPS apunta a un nombre distinto',
    next: 'Verifica el cliente existente antes de vincular o actualizar.',
  },
  IDENTITY_LOCATION_CONFLICT: {
    title: 'El identificador GEOPS apunta a otra ubicación',
    next: 'Revisa la sede y sus coordenadas antes de decidir.',
  },
  INCONSISTENT_GEOPS_REFERENCE: {
    title: 'La referencia GEOPS del KMZ no coincide con el catálogo',
    next: 'Corrige el archivo de origen y crea otra revisión, o excluye este registro.',
  },
  MULTIPLE_CUSTOMER_CANDIDATES: {
    title: 'Hay más de un cliente existente que podría coincidir',
    next: 'Compara las opciones y selecciona explícitamente el cliente correcto.',
  },
  DUPLICATE_CODE: {
    title: 'Código repetido dentro del KMZ',
    next: 'El código coincide con otro registro. Comprueba si pertenece al mismo cliente antes de decidir.',
  },
  COORDINATE_COLLISION: {
    title: 'Dos puntos comparten exactamente las coordenadas',
    next: 'Comprueba si representan la misma sede antes de aprobarlos.',
  },
  HEREDIA_COPY_SUSPECT: {
    title: 'Posible copia de un punto de Heredia',
    next: 'Compara nombre, código y ubicación con el otro registro del KMZ.',
  },
  CANDIDATE_LIMIT: {
    title: 'Hay más coincidencias que las mostradas',
    next: 'Busca también en el catálogo antes de tomar una decisión.',
  },
  INVALID_TOPOLOGY: {
    title: 'La geometría del polígono no es válida',
    next: 'Corrige el polígono en el KMZ y carga una nueva revisión, o excluye este registro.',
  },
  INVALID_POLYGON: {
    title: 'El polígono está incompleto o no cierra',
    next: 'Corrige la geometría en el KMZ y carga una nueva revisión, o excluye este registro.',
  },
  INVALID_GEOMETRY: {
    title: 'Falta geometría válida',
    next: 'Corrige el elemento en el KMZ y carga una nueva revisión, o exclúyelo.',
  },
  INVALID_POINT: {
    title: 'El punto contiene más de una posición',
    next: 'Corrige el punto en el KMZ y carga una nueva revisión, o exclúyelo.',
  },
  INVALID_COORDINATE: {
    title: 'Las coordenadas no son válidas',
    next: 'Corrige el punto en el KMZ y carga una nueva revisión, o exclúyelo.',
  },
  INVALID_LINE: {
    title: 'La línea necesita al menos dos posiciones',
    next: 'Corrige el trazado en el KMZ y carga una nueva revisión, o exclúyelo.',
  },
  OUT_OF_AREA: {
    title: 'El punto está fuera del área esperada',
    next: 'Comprueba las coordenadas antes de aprobar el registro.',
  },
  NO_GEOMETRY: {
    title: 'El elemento no tiene geometría',
    next: 'Añade la ubicación al KMZ o excluye el registro si no corresponde.',
  },
  NO_LOCATION: {
    title: 'No se pudo identificar una ubicación',
    next: 'Revisa el elemento de origen antes de decidir.',
  },
  UNLINKED_STOP: {
    title: 'Parada semanal sin cliente vinculado',
    next: 'Identifica el cliente existente antes de vincular esta parada.',
  },
  MULTI_GEOMETRY: {
    title: 'El elemento contiene varias geometrías',
    next: 'Revisa todas las formas antes de decidir si lo conservarás.',
  },
};

export function finding(code: string): { title: string; next: string } {
  return (
    findings[code] ?? {
      title: `Hallazgo del análisis: ${code.replaceAll('_', ' ').toLowerCase()}`,
      next: 'Revisa el registro de origen y sus coincidencias antes de decidir.',
    }
  );
}

export function firstFinding(row: ReviewRow): string | null {
  const code = row.parse_errors?.[0] ?? row.conflicts[0] ?? row.warnings[0];
  if (code) return finding(code).title;
  if (row.review_state === 'INVALID') return 'Elemento sin tipo o geometría reconocible';
  if (row.review_state === 'POSSIBLE_DUPLICATE') {
    const count = row.evidence?.candidate_count;
    return count
      ? `${count} coincidencia(s) para comparar`
      : 'Abre las coincidencias para comparar';
  }
  return null;
}

const signals: Record<string, string> = {
  IN_FILE_CODE: 'Mismo código en este KMZ',
  IN_FILE_NAME: 'Mismo nombre en este KMZ',
  IN_FILE_SIMILAR_NAME: 'Nombre parecido en este KMZ',
  IN_FILE_PROXIMITY: 'Puntos cercanos en este KMZ',
  SAME_PARENT_GROUP: 'Misma ruta o agrupación',
  SAME_WEEK: 'Misma semana',
  PROXIMITY_HIGH: 'A menos de 50 m',
  PROXIMITY_EXTENDED: 'A menos de 250 m',
  NAME_NORMALIZED_EXACT: 'Nombre igual al normalizarlo',
  NAME_SIMILAR: 'Nombre parecido',
  SOURCE_KEY_EXACT_NON_AUTHORITATIVE: 'Mismo código de referencia',
  LINKED_CUSTOMER: 'Cliente asociado a la sede',
  CUSTOMER_NAME: 'Nombre igual al de un cliente',
  CUSTOMER_CODE: 'Mismo código de un cliente',
  ESTABLISHMENT_NAME: 'Nombre igual al de una sede',
  ESTABLISHMENT_SPATIAL: 'Cerca de una sede',
  ESTABLISHMENT_SOURCE_KEY: 'Mismo código de referencia de una sede',
  PIN_SPATIAL: 'Cerca de una geozona',
  EXPLICIT_GEOPS_CUSTOMER_ID: 'Identificador GEOPS de cliente en el archivo',
  EXPLICIT_GEOPS_ESTABLISHMENT_ID: 'Identificador GEOPS de sede en el archivo',
  EXPLICIT_GEOPS_PIN_ID: 'Identificador GEOPS de geozona en el archivo',
};

export function signalName(code: string): string {
  if (code.startsWith('SOURCE_NAMESPACE:')) return 'Fuente de referencia del catálogo';
  return signals[code] ?? 'Otra señal de coincidencia';
}

export function candidateKind(candidate: Candidate): string {
  switch (candidate.target_type) {
    case 'CUSTOMER':
      return 'Cliente existente';
    case 'ESTABLISHMENT':
      return 'Sede existente';
    case 'PIN':
      return 'Geozona existente';
    case 'STAGING_RECORD':
      return 'Otro registro del KMZ';
    default:
      return 'Coincidencia';
  }
}

export function groupCandidates(candidates: Candidate[]): {
  geops: Candidate[];
  codeOnly: Candidate[];
  otherKmz: Candidate[];
} {
  const geops: Candidate[] = [];
  const codeOnly: Candidate[] = [];
  const otherKmz: Candidate[] = [];
  for (const candidate of candidates) {
    if (candidate.target_type !== 'STAGING_RECORD') geops.push(candidate);
    else if (
      candidate.signals.includes('IN_FILE_CODE') &&
      !candidate.signals.includes('IN_FILE_NAME')
    )
      codeOnly.push(candidate);
    else otherKmz.push(candidate);
  }
  return { geops, codeOnly, otherKmz };
}

export function suggestedDistinctCodes(
  sourceCode: string | undefined,
  candidates: Candidate[],
): string[] {
  if (
    !candidates.some(
      (candidate) =>
        candidate.target_type === 'STAGING_RECORD' &&
        candidate.signals.includes('IN_FILE_CODE') &&
        !candidate.signals.includes('IN_FILE_NAME'),
    )
  )
    return [];
  const base = sourceCode?.trim().toUpperCase() ?? '';
  if (!/^[A-Z0-9][A-Z0-9_-]{0,37}$/.test(base)) return [];
  const occupied = new Set(
    candidates.map((candidate) => candidate.target_code?.trim().toUpperCase()),
  );
  const suggestions: string[] = [];
  for (const suffix of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const code = `${base}-${suffix}`;
    if (!occupied.has(code)) suggestions.push(code);
    if (suggestions.length === 2) break;
  }
  return suggestions;
}

export function candidateDistance(distanceMeters: number | null): string {
  if (distanceMeters === null) return 'distancia desconocida';
  if (distanceMeters >= 1_000)
    return `${(distanceMeters / 1_000).toLocaleString('es-CR', { maximumFractionDigits: 1 })} km`;
  return `${Math.round(distanceMeters)} m`;
}

export function confidenceName(value: string): string {
  switch (value) {
    case 'IDENTIFIER':
      return 'Identificador explícito';
    case 'CORROBORATED':
      return 'Nombre y ubicación coinciden';
    case 'POSSIBLE':
      return 'Posible coincidencia';
    default:
      return 'Indicio débil';
  }
}
