import { useEffect, useMemo, useState } from 'react';
import { api, type ComplianceVisit, type CommercialExtraVisit } from '../api/client.js';
import type { Period } from './tracking-model.js';
import { visitsForDeviceAndPeriod } from './commercial-visit.js';

export type CommercialContextStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'no-route'
  | 'forbidden'
  | 'error';
export interface CommercialRouteChoice {
  assignmentId: string;
  routeName: string;
  routeRevision: number;
  localDate: string;
  startsAt: string;
  endsAt: string;
}

function civilDate(instant: string, zone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(instant));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function useCommercialContext(
  userId: string | undefined,
  deviceId: string,
  period: Period | null,
  zone: string,
) {
  const [status, setStatus] = useState<CommercialContextStatus>('idle');
  const [visits, setVisits] = useState<ComplianceVisit[]>([]);
  const [extraVisits, setExtraVisits] = useState<CommercialExtraVisit[]>([]);
  const [assignmentState, setAssignmentState] = useState<'ASSIGNED' | 'NONE' | 'UNKNOWN'>(
    'UNKNOWN',
  );
  const [workdayState, setWorkdayState] = useState<'AUTHORIZED' | 'MISSING' | 'UNKNOWN'>('UNKNOWN');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState('');
  const from = period?.from ?? '';
  const to = period?.to ?? '';
  const key = JSON.stringify([userId, deviceId, from, to, zone]);
  useEffect(() => {
    setLoadedKey(key);
    if (!userId || !deviceId || !from || !to) {
      setStatus('idle');
      setVisits([]);
      setExtraVisits([]);
      setAssignmentState('UNKNOWN');
      setWorkdayState('UNKNOWN');
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setStatus('loading');
    setVisits([]);
    setExtraVisits([]);
    setAssignmentState('UNKNOWN');
    setWorkdayState('UNKNOWN');
    setSelectedAssignmentId(null);
    const dates = {
      from: civilDate(from, zone),
      to: civilDate(new Date(Date.parse(to) - 1).toISOString(), zone),
    };
    void (async () => {
      const extras = await api.commercialExtraVisits({ device_id: deviceId, from, to }, signal);
      if (signal.aborted) return;
      setExtraVisits(extras.items);
      setAssignmentState(extras.assignment_state);
      setWorkdayState(extras.workday_state);
      const agentId = extras.agent_id;
      if (!agentId || extras.assignment_state === 'NONE') {
        setStatus(extras.items.length ? 'ready' : 'no-route');
        return;
      }
      const collected: ComplianceVisit[] = [];
      let offset = 0;
      const seen = new Set<number>();
      while (!signal.aborted) {
        if (seen.has(offset)) throw new Error('invalid_compliance_pagination');
        seen.add(offset);
        const page = await api.compliance(
          {
            ...dates,
            agent_id: agentId,
            limit: '100',
            offset: String(offset),
          },
          signal,
        );
        if (signal.aborted) return;
        collected.push(...page.items);
        if (page.next_offset === null) break;
        offset = page.next_offset;
      }
      const matched = visitsForDeviceAndPeriod(collected, deviceId, { from, to });
      setVisits(matched);
      setStatus(matched.length || extras.items.length ? 'ready' : 'no-route');
    })().catch((error: unknown) => {
      if (signal.aborted) return;
      setStatus(
        error && typeof error === 'object' && 'status' in error && error.status === 403
          ? 'forbidden'
          : 'error',
      );
    });
    return () => controller.abort();
  }, [userId, deviceId, from, to, zone, key]);

  const routes = useMemo(() => {
    const choices = new Map<string, CommercialRouteChoice>();
    for (const visit of visits)
      if (!choices.has(visit.assignment_id))
        choices.set(visit.assignment_id, {
          assignmentId: visit.assignment_id,
          routeName: visit.route_name,
          routeRevision: visit.route_revision,
          localDate: visit.local_date,
          startsAt: visit.starts_at,
          endsAt: visit.ends_at,
        });
    return [...choices.values()];
  }, [visits]);
  const activeAssignmentId =
    selectedAssignmentId && routes.some((route) => route.assignmentId === selectedAssignmentId)
      ? selectedAssignmentId
      : (routes[0]?.assignmentId ?? null);
  const selectedVisits = useMemo(
    () => visits.filter((visit) => visit.assignment_id === activeAssignmentId),
    [visits, activeAssignmentId],
  );
  if (loadedKey !== key)
    return {
      status: (userId && deviceId && from && to ? 'loading' : 'idle') as CommercialContextStatus,
      routes: [],
      selectedVisits: [],
      extraVisits: [],
      assignmentState: 'UNKNOWN' as const,
      workdayState: 'UNKNOWN' as const,
      selectedAssignmentId: null,
      setSelectedAssignmentId,
    };
  return {
    status,
    routes,
    selectedVisits,
    extraVisits,
    assignmentState,
    workdayState,
    selectedAssignmentId: activeAssignmentId,
    setSelectedAssignmentId,
  };
}
