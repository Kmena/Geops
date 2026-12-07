// Run only after R1 fixtures in a disposable synthetic geops_verify_* PostGIS database.
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { AdminAuthService } from '../src/admin-auth/service.ts';
import { CommercialExtraVisitService } from '../src/commercial-extra-visits.ts';
import { ClientCatalogService } from '../src/client-catalog.ts';
import { VisitEvaluationService } from '../src/visit-evaluation.ts';
import { ComplianceDashboardService } from '../src/compliance-dashboard.ts';

const url=process.env.DATABASE_URL;
if (!url || !/^geops_verify_[0-9]+$/.test(new URL(url).pathname.slice(1)) || process.env.GEOPS_DATA_MODE!=='synthetic')
  throw new Error('Disposable synthetic PostGIS database required');
const pool=new pg.Pool({connectionString:url,max:5});
const compactFixture=process.env.GEOPS_W4_R1_COMPACT_FIXTURE==='1';
const origin='https://geops.example.invalid';
let checks=0;
const check=(value,label)=>{assert.ok(value,label);checks++;};
let app;
try {
  const owner=(await pool.query("SELECT id FROM admin_user WHERE email_normalized='owner@example.invalid'")).rows[0].id;
  const tenant='synthetic';
  const agent=randomUUID(),device=randomUUID(),binding=randomUUID(),installation=randomUUID();
  const policy=randomUUID(),schedule=randomUUID(),session=randomUUID(),anchor=randomUUID(),boot=randomUUID(),link=randomUUID();
  const client=randomUUID(),site=randomUUID();
  const start=new Date('2026-12-02T14:00:00.000Z');
  const end=new Date('2026-12-02T16:00:00.000Z');
  const at=(minute)=>new Date(start.getTime()+minute*60000).toISOString();
  for (const permission of ['visit.schedule.write','visit.schedule.read','visit.evaluation.recompute','visit.result.read','visit.device.read','visit.catalog.read','gps.session.read','gps.location.read'])
    await pool.query(`INSERT INTO admin_permission(admin_id,permission,granted_by,reason)
      VALUES($1,$2,$1,'Synthetic R2 authorized test') ON CONFLICT DO NOTHING`,[owner,permission]);
  await pool.query("INSERT INTO agent(id,tenant_id,code,name,created_by,updated_by) VALUES($1,$2,'R2EXTRA','Vendedor R2',$3,$3)",[agent,tenant,owner]);
  await pool.query("INSERT INTO geops_device(id,status,display_label) VALUES($1,'ACTIVE','R2 synthetic device')",[device]);
  await pool.query("INSERT INTO device_key(id,geops_device_id,public_key_spki_der,public_key_fingerprint,status) VALUES($1,$2,$3,$4,'ACTIVE')",
    [randomUUID(),device,randomBytes(64),randomBytes(32)]);
  await pool.query("INSERT INTO geops_device_tenant(device_id,tenant_id,established_by,source) VALUES($1,$2,$3,'GEOPS_ENROLLMENT')",[device,tenant,owner]);
  await pool.query("INSERT INTO mdm_binding(id,geops_device_id,provider,customer_id,mdm_device_id,state) VALUES($1,$2,'fake',$3,$4,'ACTIVE')",[binding,device,tenant,`r2-${device}`]);
  await pool.query('INSERT INTO gps_device_installation(installation_id,device_id,activated_at,activation_binding_id,activation_tenant_id) VALUES($1,$2,$3,$4,$5)',[installation,device,new Date(start.getTime()-60000),binding,tenant]);
  await pool.query("INSERT INTO gps_policy(id,name,state,current_revision,draft_config,created_by) VALUES($1,'R2 synthetic','ACTIVE',1,'{}',$2)",[policy,owner]);
  await pool.query(`INSERT INTO gps_policy_revision(policy_id,revision,days_iso,start_local,end_local,time_zone,capture_interval_s,sync_interval_s,heartbeat_missing_after_s,valid_from,valid_until,created_by,reason)
    VALUES($1,1,ARRAY[1,2,3,4,5,6,7],'00:00','23:59','UTC',60,300,900,$2,$3,$4,'Synthetic R2 GPS policy')`,[policy,new Date(start.getTime()-86400000),new Date(end.getTime()+86400000),owner]);
  await pool.query(`INSERT INTO gps_policy_delivery(capture_anchor_id,device_id,installation_id,assignment_version,server_time,offline_not_after,health_mdm_binding_id,health_tenant_id)
    VALUES($1,$2,$3,1,$4,$5,$6,$7)`,[anchor,device,installation,start,new Date(end.getTime()+3600000),binding,tenant]);
  await pool.query("INSERT INTO gps_scheduled_session(id,device_id,policy_id,revision,assignment_version,local_date,start_at,end_at,state) VALUES($1,$2,$3,1,1,'2026-12-02',$4,$5,'SCHEDULED')",[schedule,device,policy,start,end]);
  await pool.query(`INSERT INTO gps_effective_session(id,device_id,installation_id,client_session_id,scheduled_session_id,assignment_version,started_at,start_event_id,state,evidence_state,tenant_id,mdm_binding_id,start_boot_id,start_anchor_id)
    VALUES($1,$2,$3,$4,$5,1,$6,$7,'OPEN','DEVICE_REPORTED',$8,$9,$10,$11)`,[session,device,installation,randomUUID(),schedule,start,randomUUID(),tenant,binding,boot,anchor]);
  await pool.query("INSERT INTO agent_device_link(id,tenant_id,agent_id,device_id,valid_from,state,created_by,create_reason) VALUES($1,$2,$3,$4,$5,'ACTIVE',$6,'Synthetic R2 identity')",[link,tenant,agent,device,new Date(start.getTime()-60000),owner]);
  await pool.query("INSERT INTO client(id,tenant_id,code,name,address,created_by,updated_by) VALUES($1,$2,'R2_CLIENT','Cliente R2','Dirección sintética',$3,$3)",[client,tenant,owner]);
  await pool.query(`INSERT INTO client_site(id,tenant_id,client_id,code,name,address,center,created_by,updated_by)
    VALUES($1,$2,$3,'SC','Sede C','Dirección sintética',ST_SetSRID(ST_MakePoint(-90.1,15.2),4326)::geography,$4,$4)`,[site,tenant,client,owner]);
  await pool.query(`INSERT INTO client_geofence_revision(tenant_id,client_id,site_id,revision,center,radius_m,min_dwell_s,state,created_by,reason)
    VALUES($1,$2,$3,1,ST_SetSRID(ST_MakePoint(-90.1,15.2),4326)::geography,300,600,'ACTIVE',$4,'Synthetic R2 zone')`,[tenant,client,site,owner]);
  const service=new CommercialExtraVisitService(pool,()=>new Date('2026-12-04T12:00:00.000Z'));
  const routeClock=()=>new Date('2026-12-02T14:55:00.000Z');
  const scheduledEvaluation=new VisitEvaluationService(pool,routeClock);
  const auth=new AdminAuthService(pool,{sessionKey:Buffer.alloc(32,11),csrfKey:Buffer.alloc(32,12),allowedOrigins:[origin]});
  app=createApp({readinessProbe:async()=>true,logLevel:'silent',adminAuth:auth,
    commercialExtraVisits:service,clientCatalog:new ClientCatalogService(pool),
    visitEvaluation:scheduledEvaluation,complianceDashboard:new ComplianceDashboardService(pool,routeClock),
    secureCookie:false});
  const login=async(email)=>{
    const res=await app.inject({method:'POST',url:'/v1/admin/auth/sessions',headers:{origin},payload:{email,password:'synthetic-password-12345678'}});
    check(res.statusCode===200,`login ${email}`);
    return {cookie:res.headers['set-cookie'].split(';')[0],csrf:res.json().csrf_token};
  };
  const unprivileged=randomUUID();
  await pool.query(`INSERT INTO admin_user(id,email_normalized,password_hash,state)
    SELECT $1,'r2-unprivileged@example.invalid',password_hash,'ACTIVE'
    FROM admin_user WHERE id=$2`,[unprivileged,owner]);
  const admin=await login('owner@example.invalid'),outsider=await login('r2-unprivileged@example.invalid');
  const call=(session,method,path,payload)=>app.inject({method,url:path,headers:{origin,cookie:session.cookie,'x-csrf-token':session.csrf},...(payload===undefined?{}:{payload})});
  const recompute={agent_id:agent,local_date:'2026-12-02',reason:'Synthetic R2 evaluation'};
  check((await call(outsider,'POST','/v1/admin/commercial-extra-visits/recompute',recompute)).statusCode===403,'RBAC denies recompute');
  const missing=await call(admin,'POST','/v1/admin/commercial-extra-visits/recompute',recompute);
  check(missing.statusCode===200 && missing.json().workday_source==='MISSING',
    `missing authorized workday does not accredit: ${missing.statusCode} ${missing.body}`);
  const window={agent_id:agent,local_date:'2026-12-02',time_zone:'UTC',starts_at:at(0),ends_at:at(30),reason:'Synthetic authorized workday'};
  const workday=await call(admin,'POST','/v1/admin/commercial-workdays',window);
  check(workday.statusCode===200,`workday created: ${workday.body}`);
  check((await call(admin,'GET',`/v1/admin/commercial-workdays?agent_id=${agent}&local_date=2026-12-02`)).json().items.length===1,'workday readable');
  const addPosition=async(minute)=>{
    const event=randomUUID();
    if(compactFixture && minute>0) {
      await pool.query(`INSERT INTO gps_compact_commercial_evidence(device_id,event_id,session_id,assignment_version,
        captured_at,received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,
        elapsed_realtime_ms,latitude,longitude,accuracy_m,payload_digest,quality_state,
        tenant_id,mdm_binding_id,installation_id,time_evidence)
        VALUES($1,$2,$3,1,$4,$5,$6,$7,0,$8,15.2,-90.1,5,$9,'DEVICE_REPORTED',$10,$11,$12,'SERVER_ANCHORED_V1')`,
        [device,event,session,at(minute),new Date('2026-12-04T11:00:00Z'),anchor,boot,
          minute*60000,randomBytes(32),tenant,binding,installation]);
      return event;
    }
    await pool.query(`INSERT INTO position_event(device_id,event_id,session_id,assignment_version,captured_at,received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,elapsed_realtime_ms,geom,accuracy_m,payload_digest,quality_state,tenant_id,mdm_binding_id,installation_id)
      VALUES($1,$2,$3,1,$4,$5,$6,$7,0,$8,ST_SetSRID(ST_MakePoint(-90.1,15.2),4326)::geography,5,$9,'DEVICE_REPORTED',$10,$11,$12)`,
      [device,event,session,at(minute),new Date('2026-12-04T11:00:00Z'),anchor,boot,minute*60000,randomBytes(32),tenant,binding,installation]);
    return event;
  };
  for(let minute=0;minute<=9;minute++) await addPosition(minute);
  let run=await call(admin,'POST','/v1/admin/commercial-extra-visits/recompute',recompute);
  check(run.statusCode===200 && run.json().created===1,`9-minute evaluation: ${run.body}`);
  let current=(await pool.query('SELECT status,credited_s,evaluation_no FROM commercial_extra_visit_evaluation WHERE site_id=$1 ORDER BY evaluation_no DESC LIMIT 1',[site])).rows[0];
  check(current.status==='INCOMPLETE' && current.credited_s===540,'nine minutes not verified');
  check((await call(admin,'GET',`/v1/admin/commercial-extra-visits?device_id=${device}&from=${encodeURIComponent(at(0))}&to=${encodeURIComponent(at(30))}`)).json().items.length===0,'unverified site not projected');
  await addPosition(10);
  run=await call(admin,'POST','/v1/admin/commercial-extra-visits/recompute',recompute);
  check(run.statusCode===200 && run.json().created===1,'late tenth minute reconciled');
  const projection=(await call(admin,'GET',`/v1/admin/commercial-extra-visits?device_id=${device}&from=${encodeURIComponent(at(0))}&to=${encodeURIComponent(at(30))}`)).json();
  check(projection.items.length===1 && projection.items[0].site_id===site && projection.items[0].visit_type==='ADDITIONAL','verified extra site projected by real API');
  check(projection.items[0].credited_s===600 && projection.items[0].assignment_state==='NOT_ASSIGNED','600 seconds independent of route');
  run=await call(admin,'POST','/v1/admin/commercial-extra-visits/recompute',recompute);
  check(run.json().unchanged===1 && run.json().created===0,'replay does not duplicate visit');
  current=(await pool.query('SELECT count(*)::int AS n FROM commercial_extra_visit_evaluation WHERE site_id=$1',[site])).rows[0];
  check(current.n===2,'immutable revision history retained');
  check((await call(outsider,'GET',`/v1/admin/commercial-extra-visits?device_id=${device}&from=${encodeURIComponent(at(0))}&to=${encodeURIComponent(at(30))}`)).statusCode===403,'RBAC denies extra visits');

  // Same confirmed client, three persistent sites: A and B are planned; C remains additional.
  const siteA=randomUUID(),siteB=randomUUID(),route=randomUUID(),assignment=randomUUID();
  const stops=[randomUUID(),randomUUID()];
  for (const [id,code,name,latitude] of [[siteA,'SA','Sede A',15.204],[siteB,'SB','Sede B',15.208]]) {
    await pool.query(`INSERT INTO client_site(id,tenant_id,client_id,code,name,address,center,created_by,updated_by)
      VALUES($1,$2,$3,$4,$5,'Dirección sintética',ST_SetSRID(ST_MakePoint(-90.1,$6),4326)::geography,$7,$7)`,
      [id,tenant,client,code,name,latitude,owner]);
    await pool.query(`INSERT INTO client_geofence_revision(tenant_id,client_id,site_id,revision,center,radius_m,min_dwell_s,state,created_by,reason)
      VALUES($1,$2,$3,1,ST_SetSRID(ST_MakePoint(-90.1,$4),4326)::geography,300,600,'ACTIVE',$5,'Synthetic R2 zone')`,
      [tenant,client,id,latitude,owner]);
  }
  const hash=createHash('sha256').update('synthetic R2 route').digest('hex');
  await pool.query(`INSERT INTO route_template(id,tenant_id,code,name,published_revision,has_draft,created_by,updated_by)
    VALUES($1,$2,'R2_ROUTE','Ruta R2',1,false,$3,$3)`,[route,tenant,owner]);
  await pool.query(`INSERT INTO route_revision(tenant_id,route_id,revision,code,name,description,content_hash,published_by)
    VALUES($1,$2,1,'R2_ROUTE','Ruta R2','Synthetic route',$3,$4)`,[tenant,route,hash,owner]);
  for (const [index,siteId,code,name,latitude] of [[0,siteA,'SA','Sede A',15.204],[1,siteB,'SB','Sede B',15.208]])
    await pool.query(`INSERT INTO route_stop_revision(tenant_id,route_id,revision,stop_id,client_id,site_id,geofence_revision,required,suggested_order,min_dwell_effective_s,client_code,client_name,site_code,site_name,latitude,longitude,radius_m)
      VALUES($1,$2,1,$3,$4,$5,1,true,$6,600,'R2_CLIENT','Cliente R2',$7,$8,$9,-90.1,300)`,
      [tenant,route,stops[index],client,siteId,index+1,code,name,latitude]);
  await pool.query('UPDATE route_revision SET sealed=true WHERE route_id=$1 AND revision=1',[route]);
  await pool.query(`INSERT INTO route_assignment(id,tenant_id,agent_id,agent_code,agent_name,route_id,route_revision,route_code,route_name,local_date,time_zone,starts_at,ends_at,origin,snapshot_hash,reason,created_by)
    VALUES($1,$2,$3,'R2EXTRA','Vendedor R2',$4,1,'R2_ROUTE','Ruta R2','2026-12-02','UTC',$5,$6,'MANUAL',$7,'Synthetic R2 route assignment',$8)`,
    [assignment,tenant,agent,route,start,end,hash,owner]);
  for (const [index,siteId,code,name,latitude] of [[0,siteA,'SA','Sede A',15.204],[1,siteB,'SB','Sede B',15.208]])
    await pool.query(`INSERT INTO assignment_visit(tenant_id,assignment_id,stop_id,client_id,site_id,geofence_revision,required,suggested_order,min_dwell_effective_s,client_code,client_name,site_code,site_name,latitude,longitude,radius_m)
      VALUES($1,$2,$3,$4,$5,1,true,$6,600,'R2_CLIENT','Cliente R2',$7,$8,$9,-90.1,300)`,
      [tenant,assignment,stops[index],client,siteId,index+1,code,name,latitude]);
  for(let minute=40;minute<=50;minute++) {
    const event=randomUUID();
    if(compactFixture && minute>40) {
      await pool.query(`INSERT INTO gps_compact_commercial_evidence(device_id,event_id,session_id,assignment_version,
        captured_at,received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,
        elapsed_realtime_ms,latitude,longitude,accuracy_m,payload_digest,quality_state,
        tenant_id,mdm_binding_id,installation_id,time_evidence)
        VALUES($1,$2,$3,1,$4,$5,$6,$7,0,$8,15.204,-90.1,5,$9,'DEVICE_REPORTED',$10,$11,$12,'SERVER_ANCHORED_V1')`,
        [device,event,session,at(minute),new Date('2026-12-04T11:00:00Z'),anchor,boot,
          minute*60000,randomBytes(32),tenant,binding,installation]);
      continue;
    }
    await pool.query(`INSERT INTO position_event(device_id,event_id,session_id,assignment_version,captured_at,received_at,capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,elapsed_realtime_ms,geom,accuracy_m,payload_digest,quality_state,tenant_id,mdm_binding_id,installation_id)
      VALUES($1,$2,$3,1,$4,$5,$6,$7,0,$8,ST_SetSRID(ST_MakePoint(-90.1,15.204),4326)::geography,5,$9,'DEVICE_REPORTED',$10,$11,$12)`,
      [device,event,session,at(minute),new Date('2026-12-04T11:00:00Z'),anchor,boot,minute*60000,randomBytes(32),tenant,binding,installation]);
  }
  await scheduledEvaluation.enqueueAssignment({actorId:owner,requestId:randomUUID(),key:randomUUID(),
    method:'POST',path:`/v1/admin/assignments/${assignment}/evaluations`},assignment,
    {reason:'Synthetic R2 planned visits'});
  check((await scheduledEvaluation.drain()).some((item)=>item.assignment_id===assignment),'planned stops evaluated by backend');
  const page=await call(admin,'GET',`/v1/admin/compliance?from=2026-12-02&to=2026-12-02&assignment_id=${assignment}`);
  check(page.statusCode===200,`real compliance API: ${page.body}`);
  const visits=page.json().items;
  check(visits.length===2 && visits.find((item)=>item.site_id===siteA)?.status==='COMPLETED' &&
    visits.find((item)=>item.site_id===siteB)?.status==='IN_PROGRESS','A verified and B pending independently');
  check(page.json().indicators.accredited_compliance_percent===50,'route compliance remains 1 of 2 planned stops');
  const extraAfterRoute=await call(admin,'GET',`/v1/admin/commercial-extra-visits?device_id=${device}&from=${encodeURIComponent(at(0))}&to=${encodeURIComponent(at(60))}`);
  check(extraAfterRoute.json().items.length===1 && extraAfterRoute.json().items[0].site_id===site,'C remains additional and not a planned stop');
  const catalog=await call(admin,'GET','/v1/admin/catalog-map/sites?limit=500');
  check(catalog.statusCode===200 && catalog.json().items.filter((item)=>item.client_id===client).length===3,'three persisted sites coexist in real catalog API');
  const outsideClient=randomUUID(),outsideSite=randomUUID();
  await pool.query("INSERT INTO client(id,tenant_id,code,name,address,created_by,updated_by) VALUES($1,$2,'R2_OUTSIDE','Cliente fuera de ruta','Dirección sintética',$3,$3)",[outsideClient,tenant,owner]);
  await pool.query(`INSERT INTO client_site(id,tenant_id,client_id,code,name,address,center,created_by,updated_by)
    VALUES($1,$2,$3,'SD','Sede D','Dirección sintética',ST_SetSRID(ST_MakePoint(-90.1,15.212),4326)::geography,$4,$4)`,[outsideSite,tenant,outsideClient,owner]);
  await pool.query(`INSERT INTO client_geofence_revision(tenant_id,client_id,site_id,revision,center,radius_m,min_dwell_s,state,created_by,reason)
    VALUES($1,$2,$3,1,ST_SetSRID(ST_MakePoint(-90.1,15.212),4326)::geography,300,600,'ACTIVE',$4,'Synthetic outside route')`,[tenant,outsideClient,outsideSite,owner]);
  check((await call(admin,'GET','/v1/admin/catalog-map/sites?limit=500')).json().items.some((item)=>item.site_id===outsideSite),'unvisited outside-route site remains catalogued');
  const overnight=await call(admin,'POST','/v1/admin/commercial-workdays',{
    agent_id:agent,local_date:'2026-12-04',time_zone:'UTC',starts_at:'2026-12-04T23:00:00Z',
    ends_at:'2026-12-05T01:00:00Z',reason:'Synthetic overnight interval'});
  check(overnight.statusCode===200,'authorized workday crosses midnight');
  const second=await call(admin,'POST','/v1/admin/commercial-workdays',{
    agent_id:agent,local_date:'2026-12-04',time_zone:'UTC',starts_at:'2026-12-04T15:00:00Z',
    ends_at:'2026-12-04T17:00:00Z',reason:'Synthetic split workday'});
  check(second.statusCode===200,'multiple nonoverlapping intervals on commercial date');
  const wrongDate=await call(admin,'POST','/v1/admin/commercial-workdays',{
    agent_id:agent,local_date:'2026-12-05',time_zone:'UTC',starts_at:'2026-12-04T14:00:00Z',
    ends_at:'2026-12-04T15:00:00Z',reason:'Synthetic invalid local date'});
  check(wrongDate.statusCode===422,'civil date must match workday start in IANA zone');
  const overlapping=await call(admin,'POST','/v1/admin/commercial-workdays',{
    agent_id:agent,local_date:'2026-12-04',time_zone:'UTC',starts_at:'2026-12-04T16:00:00Z',
    ends_at:'2026-12-04T18:00:00Z',reason:'Synthetic overlapping interval'});
  check(overlapping.statusCode===409,'overlapping authorized windows rejected as conflict');
  const exact=(await pool.query(`SELECT
    tstzrange(starts_at,ends_at,'[)') @> '2026-12-04T23:00:00Z'::timestamptz AS at_start,
    tstzrange(starts_at,ends_at,'[)') @> '2026-12-05T01:00:00Z'::timestamptz AS at_end
    FROM commercial_workday_window WHERE id=$1`,[overnight.json().id])).rows[0];
  check(exact.at_start===true && exact.at_end===false,'start inclusive and end exclusive');
  console.log(`SPEC-06 R2 extra visit integration: ${checks} checks passed (synthetic PostGIS, ${compactFixture?'compact':'legacy'})`);
} finally {if(app) await app.close();await pool.end();}
