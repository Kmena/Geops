import type { Writable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import fastify, { LogController, type FastifyInstance } from 'fastify';
import { registerAdminRoutes } from './admin-auth/routes.js';
import type { AdminAuthService } from './admin-auth/service.js';
import { registerUserAdministrationRoutes } from './admin-auth/user-routes.js';
import type { AdminUserAdministrationService } from './admin-auth/user-administration.js';
import type { DeviceRepository } from './device-identity/repository.js';
import type { EnrollmentService } from './device-identity/enrollment.js';
import type { DeviceSessionService } from './device-identity/session.js';
import type { DeviceLifecycleService } from './device-identity/lifecycle.js';
import { registerDeviceBodyCapture } from './device-identity/raw-body.js';
import { registerIdentityRoutes } from './device-identity/routes.js';
import { ApiError, handleError, sanitizedError } from './errors.js';
import { registerHealth, type ReadinessProbe } from './health.js';
import { registerSanitizedLogging } from './logging.js';
import { registerInventoryRoutes } from './mdm/routes.js';
import { ManageEngineReadOnly, type MdmProvider } from './mdm/provider.js';
import type { MdmInventoryService } from './mdm/inventory.js';
import type { MdmOAuthRuntime } from './mdm/oauth-runtime.js';
import type { MdmConnectionControl } from './mdm/connection-control.js';
import type { MdmWebOAuth } from './mdm/web-oauth.js';
import type { MdmOAuthClientStore } from './mdm/oauth-client-store.js';
import type { MdmTenantRuntime } from './mdm/tenant-runtime.js';
import { registerMdmPolicyRoutes } from './mdm/policy-routes.js';
import type { MdmPolicyService } from './mdm/policy-service.js';
import type { GpsPolicyService } from './gps-policy-service.js';
import { registerGpsPolicyRoutes } from './gps-policy-routes.js';
import type { GpsHealthService } from './gps-health-service.js';
import { registerGpsHealthRoutes } from './gps-health-routes.js';
import { registerGpsDeviceConfigRoute, type GpsDeviceConfigService } from './gps-device-config.js';
import { registerGpsEventRoutes } from './gps-event-routes.js';
import { registerDeviceDiagnosticsRoutes } from './device-diagnostics-routes.js';
import type { DeviceDiagnosticsService } from './device-diagnostics-service.js';
import type { GpsEventService } from './gps-event-service.js';
import {
  registerGpsAdministrationRoutes,
  type GpsAdministrationService,
} from './gps-administration.js';
import { registerGpsContinuityRoutes } from './gps-continuity-routes.js';
import type { GpsContinuityMonitor } from './gps-continuity-monitor.js';
import { registerKmzRoutes } from './kmz/routes.js';
import type { KmzService } from './kmz/service.js';
import { registerKmzAnalysisRoutes } from './kmz/analysis-routes.js';
import type { KmzAnalysisService } from './kmz/analysis.js';
import { registerKmzReviewRoutes } from './kmz/review-routes.js';
import type { KmzReviewService } from './kmz/review.js';
import { registerKmzConfirmationRoutes } from './kmz/confirmation-routes.js';
import type { KmzConfirmationService } from './kmz/confirmation.js';
import { registerClientCatalogRoutes } from './client-catalog-routes.js';
import type { ClientCatalogService } from './client-catalog.js';
import type { CommercialExtraVisitService } from './commercial-extra-visits.js';
import { registerCommercialExtraVisitRoutes } from './commercial-extra-visit-routes.js';
import { registerGeocodingRoutes } from './geocoding-routes.js';
import type { GeocodingSearchService } from './geocoding-search.js';
import { registerRouteCatalogRoutes } from './route-catalog-routes.js';
import type { RouteCatalogService } from './route-catalog.js';
import { registerVisitScheduleRoutes } from './visit-schedule-routes.js';
import type { VisitScheduleService } from './visit-schedule.js';
import { registerVisitEvaluationRoutes } from './visit-evaluation-routes.js';
import type { VisitEvaluationService } from './visit-evaluation.js';
import { registerAgentDeviceLinkRoutes } from './agent-device-link-routes.js';
import type { AgentDeviceLinkService } from './agent-device-links.js';
import { registerComplianceDashboardRoutes } from './compliance-dashboard-routes.js';
import type { ComplianceDashboardService } from './compliance-dashboard.js';

export interface AppOptions {
  readinessProbe: ReadinessProbe;
  restoreGate?: () => Promise<boolean>;
  logLevel?: 'silent' | 'info';
  logStream?: Writable;
  adminAuth?: AdminAuthService;
  adminUsers?: AdminUserAdministrationService;
  devices?: DeviceRepository;
  mdm?: MdmProvider;
  mdmInventory?: MdmInventoryService;
  mdmOAuth?: MdmOAuthRuntime;
  mdmControl?: MdmConnectionControl;
  mdmWebOAuth?: MdmWebOAuth | (() => Promise<MdmWebOAuth | undefined>);
  mdmOAuthClientStore?: MdmOAuthClientStore;
  mdmTenant?: MdmTenantRuntime;
  mdmPolicies?: MdmPolicyService;
  enrollment?: EnrollmentService;
  deviceSessions?: DeviceSessionService;
  deviceLifecycle?: DeviceLifecycleService;
  secureCookie?: boolean;
  adminCookiePath?: '/';
  gpsPolicies?: GpsPolicyService;
  gpsHealth?: GpsHealthService;
  gpsDeviceConfig?: GpsDeviceConfigService;
  gpsEvents?: GpsEventService;
  gpsMixedIngest?: { events: GpsEventService; sessions: DeviceSessionService };
  deviceDiagnostics?: DeviceDiagnosticsService;
  gpsAdministration?: GpsAdministrationService;
  gpsContinuity?: GpsContinuityMonitor;
  clientCatalog?: ClientCatalogService;
  commercialExtraVisits?: CommercialExtraVisitService;
  geocoding?: GeocodingSearchService;
  routeCatalog?: RouteCatalogService;
  visitSchedule?: VisitScheduleService;
  visitEvaluation?: VisitEvaluationService;
  agentDeviceLinks?: AgentDeviceLinkService;
  complianceDashboard?: ComplianceDashboardService;
  kmz?: KmzService;
  kmzAnalysis?: KmzAnalysisService;
  kmzReview?: KmzReviewService;
  kmzConfirmation?: KmzConfirmationService;
}

export function createApp(options: AppOptions): FastifyInstance {
  if (
    options.mdm &&
    (options.mdmOAuth || options.mdm instanceof ManageEngineReadOnly) &&
    !options.mdmControl
  )
    throw new Error('Real MDM requires persistent connection control');
  const app = fastify({
    logger:
      options.logLevel === 'silent'
        ? false
        : { level: 'info', ...(options.logStream ? { stream: options.logStream } : {}) },
    logController: new LogController({ disableRequestLogging: true }),
    genReqId: () => randomUUID(),
    bodyLimit: 64 * 1024,
  });
  registerSanitizedLogging(app);
  if (options.restoreGate) {
    app.addHook('onRequest', async (request) => {
      if (request.url === '/health/live') return;
      if (!(await options.restoreGate?.()))
        throw new ApiError(503, 'restore_maintenance', 'Service unavailable');
    });
  }
  registerDeviceBodyCapture(app);
  registerHealth(app, options.readinessProbe);
  if (options.adminAuth) {
    registerAdminRoutes(
      app,
      options.adminAuth,
      options.secureCookie ?? true,
      options.adminCookiePath,
    );
    if (options.adminUsers)
      registerUserAdministrationRoutes(app, options.adminAuth, options.adminUsers);
    if (options.gpsPolicies) registerGpsPolicyRoutes(app, options.adminAuth, options.gpsPolicies);
    if (options.gpsHealth && options.deviceSessions)
      registerGpsHealthRoutes(app, options.adminAuth, options.deviceSessions, options.gpsHealth);
    if (options.gpsDeviceConfig && options.deviceSessions)
      registerGpsDeviceConfigRoute(app, options.deviceSessions, options.gpsDeviceConfig);
    if (options.gpsEvents && options.deviceSessions)
      registerGpsEventRoutes(
        app,
        options.adminAuth,
        options.deviceSessions,
        options.gpsEvents,
        options.gpsMixedIngest,
        options.deviceDiagnostics,
      );
    if (options.deviceDiagnostics && options.deviceSessions)
      registerDeviceDiagnosticsRoutes(
        app,
        options.adminAuth,
        options.deviceSessions,
        options.deviceDiagnostics,
      );
    if (options.mdmPolicies) registerMdmPolicyRoutes(app, options.adminAuth, options.mdmPolicies);
    if (options.gpsAdministration)
      registerGpsAdministrationRoutes(app, options.adminAuth, options.gpsAdministration);
    if (options.gpsContinuity)
      registerGpsContinuityRoutes(app, options.adminAuth, options.gpsContinuity);
    if (options.clientCatalog)
      registerClientCatalogRoutes(app, options.adminAuth, options.clientCatalog);
    if (options.commercialExtraVisits)
      registerCommercialExtraVisitRoutes(app, options.adminAuth, options.commercialExtraVisits);
    if (options.geocoding) registerGeocodingRoutes(app, options.adminAuth, options.geocoding);
    if (options.routeCatalog)
      registerRouteCatalogRoutes(app, options.adminAuth, options.routeCatalog);
    if (options.visitSchedule)
      registerVisitScheduleRoutes(app, options.adminAuth, options.visitSchedule);
    if (options.visitEvaluation)
      registerVisitEvaluationRoutes(app, options.adminAuth, options.visitEvaluation);
    if (options.agentDeviceLinks)
      registerAgentDeviceLinkRoutes(app, options.adminAuth, options.agentDeviceLinks);
    if (options.complianceDashboard)
      registerComplianceDashboardRoutes(app, options.adminAuth, options.complianceDashboard);
    if (options.kmz) registerKmzRoutes(app, options.adminAuth, options.kmz);
    if (options.kmz && options.kmzAnalysis)
      registerKmzAnalysisRoutes(app, options.adminAuth, options.kmz, options.kmzAnalysis);
    if (options.kmz && options.kmzReview)
      registerKmzReviewRoutes(app, options.adminAuth, options.kmz, options.kmzReview);
    if (options.kmz && options.kmzConfirmation)
      registerKmzConfirmationRoutes(app, options.adminAuth, options.kmz, options.kmzConfirmation);
    if (options.devices) {
      registerInventoryRoutes(
        app,
        options.adminAuth,
        options.devices,
        options.mdm,
        options.mdmInventory,
        options.mdmOAuth,
        options.mdmControl,
        options.mdmWebOAuth,
        options.mdmTenant,
        options.mdmOAuthClientStore,
      );
      if (options.enrollment && options.deviceSessions && options.deviceLifecycle) {
        registerIdentityRoutes(
          app,
          options.adminAuth,
          options.enrollment,
          options.deviceSessions,
          options.deviceLifecycle,
        );
      }
    }
  }
  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send(sanitizedError('not_found', 'Not found', request.id));
  });
  app.setErrorHandler(handleError);
  return app;
}
