#!/usr/bin/env python3
"""Three disposable PG18/PostGIS3.6 restores using the AWS operator restore path.

Synthetic data only. Every container has --network none; no ports or real
backup volume are mounted. Candidate API runs by the approved immutable digest.
"""

import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import secrets
import subprocess
import sys
import time
import uuid

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
SPEC = importlib.util.spec_from_file_location("operator_restore", HERE / "spec05_w6r2_operator_rehearsal.py")
assert SPEC and SPEC.loader
operator = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(operator)
IMAGE = "postgis/postgis:18-3.6"


def run(*args, input_text=None, timeout=600):
    result = subprocess.run(
        list(args), input=input_text, capture_output=True, text=True,
        timeout=timeout, check=False,
    )
    if result.returncode:
        raise RuntimeError(f"Synthetic lab command failed ({result.returncode}): {result.stderr[-700:]}")
    return result.stdout.strip()


def query(container, database, sql):
    return run(
        "docker", "exec", "-i", container, "psql", "-h", operator.PG_SOCKET_DIR,
        "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-U", "postgres",
        "-d", database, "-c", sql,
    )


def seed_0040(container, database):
    migrations = sorted((ROOT / "apps/api/src/db/migrations").glob("*.sql"))
    if len(migrations) != 42:
        raise RuntimeError("Expected exactly 42 repository migrations")
    query(container, database, "CREATE TABLE geops_schema_migrations(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())")
    for migration in migrations[:40]:
        sql = migration.read_text(encoding="utf-8")
        run(
            "docker", "exec", "-i", container, "psql", "-h", operator.PG_SOCKET_DIR,
            "-X", "-q", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", database,
            input_text=sql,
        )
        checksum = hashlib.sha256(migration.read_bytes()).hexdigest()
        query(container, database,
              f"INSERT INTO geops_schema_migrations(version,checksum) VALUES('{migration.name}','{checksum}')")
    query(container, database, """
        INSERT INTO geops_device(id,status,display_label)
        VALUES('11111111-1111-4111-8111-111111111111','ACTIVE','Synthetic lab device');
        INSERT INTO mdm_binding(id,geops_device_id,provider,customer_id,mdm_device_id,state)
        VALUES('22222222-2222-4222-8222-222222222222',
               '11111111-1111-4111-8111-111111111111','fake','synthetic-tenant',
               'synthetic-device','ACTIVE');
        INSERT INTO gps_device_installation(installation_id,device_id,activated_at,
                                            activation_binding_id,activation_tenant_id)
        VALUES('33333333-3333-4333-8333-333333333333',
               '11111111-1111-4111-8111-111111111111',now(),
               '22222222-2222-4222-8222-222222222222','synthetic-tenant');
        INSERT INTO admin_user(id,email_normalized,password_hash,state)
        VALUES('44444444-4444-4444-8444-444444444444','lab@example.invalid','synthetic-hash','ACTIVE');
        INSERT INTO admin_session(id,admin_id,token_hash,csrf_hash,issued_at,last_seen_at,
                                  idle_expires_at,absolute_expires_at)
        VALUES('55555555-5555-4555-8555-555555555555',
               '44444444-4444-4444-8444-444444444444',decode('a1','hex'),decode('b2','hex'),
               now(),now(),now()+interval '1 hour',now()+interval '2 hours');
        INSERT INTO device_key(id,geops_device_id,public_key_spki_der,public_key_fingerprint,status)
        VALUES('66666666-6666-4666-8666-666666666666',
               '11111111-1111-4111-8111-111111111111',decode('c3','hex'),decode('d4','hex'),'ACTIVE');
        INSERT INTO device_session(id,geops_device_id,key_id,token_hash,issued_at,expires_at)
        VALUES('77777777-7777-4777-8777-777777777777',
               '11111111-1111-4111-8111-111111111111',
               '66666666-6666-4666-8666-666666666666',decode('e5','hex'),
               now(),now()+interval '1 hour');
        INSERT INTO mdm_integration(id,provider,region,customer_id,status,encrypted_refresh_token)
        VALUES('88888888-8888-4888-8888-888888888888',
               'manageengine','com','synthetic-tenant','CONNECTED',decode('f6','hex'));
    """)


def probe_old_readiness_race():
    run_id = time.strftime("%Y%m%d%H%M%S", time.gmtime()) + uuid.uuid4().hex[:6]
    name = f"geops-spec05-lab-{run_id}-slow-init"
    volume = f"geops_spec05_lab_{run_id}_slow"
    init_sql = ROOT / "output/spec05-wave6-r2/.slow-init-probe.sql"
    init_sql.parent.mkdir(parents=True, exist_ok=True)
    init_sql.write_bytes(b"SELECT pg_sleep(8);\n")
    created_volume = False
    created_container = False
    observed_temporary_ready = False
    try:
        run("docker", "volume", "create", "--label", f"org.geops.spec05.run={run_id}", volume)
        created_volume = True
        run("docker", "run", "-d", "--name", name,
            "--label", f"org.geops.spec05.run={run_id}", "--network", "none",
            "-e", "POSTGRES_HOST_AUTH_METHOD=trust",
            "-v", f"{volume}:/var/lib/postgresql",
            "--mount", f"type=bind,source={init_sql},target=/docker-entrypoint-initdb.d/99-delay.sql,readonly",
            IMAGE)
        created_container = True
        for _ in range(50):
            try:
                pid1 = operator.docker(["exec", name, "cat", "/proc/1/comm"], "LAB_PID1", timeout=5)
                old_ready = subprocess.run(
                    ["docker", "exec", name, "pg_isready", "-U", "postgres"],
                    capture_output=True, text=True, timeout=5, check=False,
                ).returncode == 0
                if old_ready and pid1 != "postgres":
                    observed_temporary_ready = True
                    break
            except (operator.GateError, subprocess.TimeoutExpired):
                pass
            time.sleep(0.2)
        operator.wait_db(name, "postgres")
        evidence = {
            "kind": "SYNTHETIC_SLOW_INIT_PROBE", "network": "none",
            "old_pg_isready_accepted_temporary_server": observed_temporary_ready,
            "corrected_wait_reached_final_postmaster": True,
            "init_delay_seconds": 8,
        }
        target = ROOT / "output/spec05-wave6-r2/readiness-race.json"
        target.write_text(json.dumps(evidence, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"Temporary-server readiness race: {observed_temporary_ready}; evidence: {target}")
        if not observed_temporary_ready:
            raise RuntimeError("Did not observe the old readiness race")
    finally:
        if created_container:
            operator.remove_created_container(name, run_id)
        if created_volume:
            operator.remove_created_volume(volume, run_id)
        init_sql.unlink(missing_ok=True)


def gate_and_images(name, database, run_id, trial, containers):
    gate_dir = ROOT / f"output/spec05-wave6-r2/.lab-gate-{run_id}-{trial}"
    gate_dir.mkdir(parents=True, exist_ok=False)
    gate_epoch = str(uuid.uuid4())
    (gate_dir / "security-gate.json").write_text(
        json.dumps({"version": 1, "phase": "closed", "epoch": gate_epoch}), encoding="utf-8",
    )
    database_url = f"postgres://postgres@127.0.0.1:5432/{database}"
    gate_path = "/geops-security/security-gate.json"
    api_name = f"{name}-api"
    web_name = f"{name}-web"
    try:
        run("docker", "run", "--rm", "--network", f"container:{name}", "--memory", "512m",
            "-v", f"{gate_dir}:/geops-security:rw",
            "-e", "GEOPS_DATA_MODE=synthetic", "-e", f"DATABASE_URL={database_url}",
            "-e", f"GEOPS_TEST_DB={database}",
            "-e", "GEOPS_CONFIRM_RESTORE_QUARANTINE=YES",
            "-e", f"GEOPS_SECURITY_GATE_PATH={gate_path}",
            "--entrypoint", "node", operator.API_REF,
            "apps/api/dist/db/quarantine-restored-db.js")
        print(f"Trial {trial}: quarantine complete", flush=True)
        historical = operator.reopen_preconditions(name, database, gate_dir, gate_epoch)
        if historical["context"] != {
            "historical_maintenance_marker_present": True,
            "historical_maintenance_marker_current_binding": False,
        }:
            raise RuntimeError("Historical maintenance marker fixture was not preserved")
        candidate = operator.candidate_reopen_probe(name, database, gate_dir)
        if candidate["failed"] or not candidate["safe"]:
            raise RuntimeError("Candidate rejected quarantined historical-marker restore")
        isolation_guard = "NOT_RUN"
        if trial == 1:
            blocker = subprocess.Popen(
                ["docker", "exec", "-i", name, "psql", "-X", "-q",
                 "-h", operator.PG_SOCKET_DIR, "-U", "postgres", "-d", database],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                stderr=subprocess.PIPE, text=True,
            )
            try:
                for _ in range(30):
                    count = operator.sql(
                        name, database,
                        "SELECT json_build_object('count',(SELECT count(*) FROM pg_stat_activity "
                        "WHERE datname=current_database() AND pid<>pg_backend_pid()))",
                        "LAB_CONNECTION_COUNT",
                    )["count"]
                    if count > 0:
                        break
                    time.sleep(0.1)
                else:
                    raise RuntimeError("Could not create deliberate isolated client connection")
                if operator.candidate_verify_for_reopen(name, database, gate_dir):
                    raise RuntimeError("Candidate incorrectly reopened with another client connected")
                blocked = operator.reopen_preconditions(name, database, gate_dir, gate_epoch)
                if "other_connections_zero" not in blocked["failed"]:
                    raise RuntimeError("Diagnostic did not identify the concurrent connection")
                negative = operator.candidate_reopen_probe(name, database, gate_dir)
                if negative["safe"] or "other_connections_zero" not in negative["failed"]:
                    raise RuntimeError("Candidate predicate probe missed concurrent connection")
                isolation_guard = "PASS"
            finally:
                assert blocker.stdin is not None
                blocker.stdin.close()
                blocker.stdin = None
                blocker.communicate(timeout=15)
        preconditions = operator.reopen_preconditions(name, database, gate_dir, gate_epoch)
        if preconditions["failed"]:
            raise RuntimeError(f"Reopen preconditions failed: {preconditions['failed']}")
        if not operator.candidate_verify_for_reopen(name, database, gate_dir):
            raise RuntimeError("Candidate verifyForReopen rejected synthetic quarantined restore")
        print(f"Trial {trial}: reopen predicates passed", flush=True)
        open_js = (
            "import {Pool} from 'pg';"
            "import {openGateAfterQuarantine} from './apps/api/dist/db/restore-gate.js';"
            "const p=new Pool({connectionString:process.env.DATABASE_URL});"
            "try {await openGateAfterQuarantine(p,process.env.GEOPS_SECURITY_GATE_PATH,"
            "{databaseName:process.env.GEOPS_TEST_DB,epoch:process.env.GEOPS_ISOLATED_GATE_EPOCH});}"
            " finally {await p.end();}"
        )
        run("docker", "run", "--rm", "--network", f"container:{name}", "--memory", "512m",
            "-v", f"{gate_dir}:/geops-security:rw", "-e", f"DATABASE_URL={database_url}",
            "-e", f"GEOPS_TEST_DB={database}", "-e", f"GEOPS_ISOLATED_GATE_EPOCH={gate_epoch}",
            "-e", f"GEOPS_SECURITY_GATE_PATH={gate_path}", "--entrypoint", "node",
            operator.API_REF, "--input-type=module", "-e", open_js)
        state = json.loads((gate_dir / "security-gate.json").read_text())
        if state != {"version": 1, "phase": "open", "epoch": gate_epoch}:
            raise RuntimeError("Isolated gate did not open with matching epoch")
        if not operator.candidate_gate_open_and_bound(name, database, gate_dir, gate_epoch):
            raise RuntimeError("Candidate gate did not allow traffic with restored epoch")
        print(f"Trial {trial}: isolated gate reopened", flush=True)
        keys = {
            key: secrets.token_urlsafe(32) for key in (
                "GEOPS_ADMIN_SESSION_KEY", "GEOPS_ADMIN_CSRF_KEY", "GEOPS_INVITATION_HMAC_KEY",
                "GEOPS_MDM_GRANT_KEY", "GEOPS_GPS_QUARANTINE_KEY",
            )
        }
        api_env = [
            "GEOPS_DATA_MODE=synthetic", f"DATABASE_URL={database_url}",
            f"GEOPS_SECURITY_GATE_PATH={gate_path}", "GEOPS_INSECURE_LOCAL_COOKIE=1",
            "GEOPS_ALLOWED_ORIGINS=http://127.0.0.1:3501", "HOST=127.0.0.1",
            "PORT=3500", "LOG_LEVEL=silent", "MDM_ENABLED=false",
            "GEOPS_GEOCODING_DISABLED=YES",
        ] + [f"{key}={value}" for key, value in keys.items()]
        api_args = ["docker", "run", "-d", "--name", api_name,
                    "--label", f"org.geops.spec05.run={run_id}",
                    "--network", f"container:{name}", "--memory", "512m",
                    "-v", f"{gate_dir}:/geops-security:ro"]
        for item in api_env:
            api_args += ["-e", item]
        containers.append(api_name)
        run(*api_args, operator.API_REF)
        health_js = (
            "const h=await fetch('http://127.0.0.1:3500/health/ready');"
            "const j=await h.json();if(h.status!==200||j.status!=='ok')process.exitCode=1;"
        )
        for _ in range(60):
            try:
                result = subprocess.run(
                    ["docker", "exec", api_name, "node", "--input-type=module", "-e", health_js],
                    capture_output=True, text=True, timeout=15, check=False,
                )
            except subprocess.TimeoutExpired:
                result = None
            if result is not None and result.returncode == 0:
                break
            time.sleep(1)
        else:
            raise RuntimeError("Candidate API health/ready failed")
        print(f"Trial {trial}: API ready", flush=True)
        routes_js = (
            "for(const [u,m] of [['/v1/device/diagnostics/self','GET'],"
            "['/v1/admin/mdm/workspace/summary','GET'],['/v2/device/gps/batches','POST']]){"
            "const r=await fetch('http://127.0.0.1:3500'+u,{method:m,"
            "headers:{'content-type':'application/json'},body:m==='POST'?'{}':undefined});"
            "if(r.status!==401)process.exitCode=1;}"
        )
        run("docker", "exec", api_name, "node", "--input-type=module", "-e", routes_js)
        web_hosts = gate_dir / "web-hosts"
        web_hosts.write_text("127.0.0.1 localhost geops-api\n", encoding="utf-8")
        containers.append(web_name)
        run("docker", "run", "-d", "--name", web_name,
            "--label", f"org.geops.spec05.run={run_id}",
            "--network", f"container:{name}", "--memory", "128m",
            "-v", f"{web_hosts}:/etc/hosts:ro", operator.WEB_REF)
        for _ in range(60):
            try:
                result = subprocess.run(
                    ["docker", "exec", web_name, "wget", "-q", "-O", "/dev/null",
                     "http://127.0.0.1:8080/health"],
                    capture_output=True, text=True, timeout=15, check=False,
                )
            except subprocess.TimeoutExpired:
                result = None
            if result is not None and result.returncode == 0:
                break
            time.sleep(1)
        else:
            raise RuntimeError("Candidate Web health failed")
        print(f"Trial {trial}: Web ready", flush=True)
        proxy_js = (
            "const r=await fetch('http://127.0.0.1:8080/v1/admin/mdm/workspace/summary');"
            "if(r.status!==401)process.exitCode=1;"
        )
        run("docker", "exec", api_name, "node", "--input-type=module", "-e", proxy_js)
        return {"credentials_quarantined": "PASS", "verify_for_reopen": "PASS",
                "gate_reopened": "PASS", "gate_open_and_bound": "PASS",
                "api_ready": "PASS", "routes_401": "PASS",
                "web_health": "PASS", "web_api_proxy": "PASS", "external_network": "none",
                "reopen_preconditions": "PASS", "isolation_guard_other_client": isolation_guard,
                "diagnosed_other_connection": isolation_guard,
                "historical_marker_restored_unbound": "PASS",
                "candidate_predicate_consistency": "PASS"}
    finally:
        for container in (web_name, api_name):
            if container in containers:
                operator.remove_created_container(container, run_id)
                containers.remove(container)
        shutil.rmtree(gate_dir)


def main():
    run_id = time.strftime("%Y%m%d%H%M%S", time.gmtime()) + uuid.uuid4().hex[:6]
    backup_volume = f"geops_spec05_lab_{run_id}_backups"
    source_volume = f"geops_spec05_lab_{run_id}_source"
    source_name = f"geops-spec05-lab-{run_id}-source"
    source_db = f"geops_verify_{run_id[:14]}"
    source_gate_dir = ROOT / f"output/spec05-wave6-r2/.source-gate-{run_id}"
    backup_name = f"synthetic-{run_id}.dump"
    volumes = []
    containers = []
    started = time.monotonic()
    evidence = {"kind": "SYNTHETIC_ONLY", "network": "none", "image": IMAGE,
                "candidate_api": operator.API_REF, "trials": []}
    try:
        for name in (backup_volume, source_volume):
            volumes.append(name)
            run("docker", "volume", "create", "--label", f"org.geops.spec05.run={run_id}", name)
        containers.append(source_name)
        run("docker", "run", "-d", "--name", source_name,
            "--label", f"org.geops.spec05.run={run_id}", "--network", "none",
            "--memory", "2g", "--cpus", "1", "--pids-limit", "128",
            "-e", "POSTGRES_HOST_AUTH_METHOD=trust",
            "-v", f"{source_volume}:/var/lib/postgresql",
            "-v", f"{backup_volume}:/geops-backups", IMAGE)
        operator.wait_db(source_name, "postgres")
        run("docker", "exec", source_name, "createdb", "-h", operator.PG_SOCKET_DIR,
            "-U", "postgres", source_db)
        operator.wait_db(source_name, source_db)
        seed_0040(source_name, source_db)
        catalog = operator.candidate_catalog()
        operator.verify_ledger(operator.sql(source_name, source_db, operator.LEDGER_SQL, "LAB_LEDGER"),
                               catalog, 40, "LAB_SOURCE_LEDGER")
        source_gate_dir.mkdir(parents=True, exist_ok=False)
        source_epoch = str(uuid.uuid4())
        (source_gate_dir / "security-gate.json").write_text(
            json.dumps({"version": 1, "phase": "open", "epoch": source_epoch}),
            encoding="utf-8",
        )
        query(source_name, source_db,
              f"INSERT INTO security_epoch(singleton,epoch) VALUES(true,'{source_epoch}')")
        run("docker", "run", "--rm", "--network", f"container:{source_name}",
            "--memory", "512m", "--cpus", "1",
            "-v", f"{source_gate_dir}:/geops-security:rw",
            "-e", "GEOPS_DATA_MODE=synthetic",
            "-e", f"DATABASE_URL=postgres://postgres@127.0.0.1:5432/{source_db}",
            "-e", f"GEOPS_TEST_DB={source_db}",
            "-e", f"GEOPS_CONFIRM_MAINTENANCE_TARGET={source_db}",
            "-e", f"GEOPS_CONFIRM_MAINTENANCE_EPOCH={source_epoch}",
            "-e", "GEOPS_SECURITY_GATE_PATH=/geops-security/security-gate.json",
            "--entrypoint", "node", operator.CURRENT_API,
            "apps/api/dist/db/security-gate-cli.js", "maintenance-start")
        if json.loads((source_gate_dir / "security-gate.json").read_text())["phase"] != "maintenance":
            raise RuntimeError("Official maintenance marker was not established")
        run("docker", "run", "--rm", "--network", f"container:{source_name}",
            "--memory", "512m", "--cpus", "1",
            "-v", f"{source_gate_dir}:/geops-security:rw",
            "-e", "GEOPS_DATA_MODE=synthetic",
            "-e", f"DATABASE_URL=postgres://postgres@127.0.0.1:5432/{source_db}",
            "-e", f"GEOPS_TEST_DB={source_db}",
            "-e", f"GEOPS_CONFIRM_MAINTENANCE_TARGET={source_db}",
            "-e", f"GEOPS_CONFIRM_MAINTENANCE_EPOCH={source_epoch}",
            "-e", "GEOPS_SECURITY_GATE_PATH=/geops-security/security-gate.json",
            "--entrypoint", "node", operator.CURRENT_API,
            "apps/api/dist/db/security-gate-cli.js", "maintenance-finish")
        source_gate = json.loads((source_gate_dir / "security-gate.json").read_text())
        if source_gate["phase"] != "open" or not source_gate.get("nonce"):
            raise RuntimeError("Official maintenance finish did not bind the source gate")
        run("docker", "exec", source_name, "pg_dump", "-h", operator.PG_SOCKET_DIR,
            "-U", "postgres", "-d", source_db, "-Fc", "-f", f"/geops-backups/{backup_name}")
        run("docker", "exec", source_name, "pg_restore", "--list",
            f"/geops-backups/{backup_name}")
        evidence["dump_sha256"] = run("docker", "exec", source_name, "sha256sum",
                                     f"/geops-backups/{backup_name}").split()[0]
        evidence["source_ledger_0040"] = "PASS"
        for trial in range(1, 4):
            print(f"Synthetic historical restore trial {trial}/3 started", flush=True)
            trial_start = time.monotonic()
            name = f"geops-spec05-lab-{run_id}-{trial}"
            volume = f"geops_spec05_lab_{run_id}_{trial}"
            database = f"geops_verify_{run_id[:14]}{trial}_restore"
            volumes.append(volume)
            run("docker", "volume", "create", "--label", f"org.geops.spec05.run={run_id}", volume)
            containers.append(name)
            run("docker", "run", "-d", "--name", name,
                "--label", f"org.geops.spec05.run={run_id}", "--network", "none",
                "--memory", "2g", "--cpus", "1", "--pids-limit", "128",
                "-e", "POSTGRES_HOST_AUTH_METHOD=trust",
                "-v", f"{volume}:/var/lib/postgresql",
                "-v", f"{backup_volume}:/geops-backups:ro", IMAGE)
            observed = json.loads(run("docker", "inspect", name))[0]
            mounts = {item["Destination"]: item for item in observed["Mounts"]}
            if observed["HostConfig"]["NetworkMode"] != "none" or (
                mounts["/var/lib/postgresql"]["Name"] != volume
                or mounts["/geops-backups"]["Name"] != backup_volume
                or mounts["/geops-backups"]["RW"] is not False
            ):
                raise RuntimeError("Lab isolation or mount mismatch")
            operator.wait_db(name, "postgres")
            run("docker", "exec", name, "createdb", "-h", operator.PG_SOCKET_DIR,
                "-U", "postgres", f"geops_padding_{trial}")
            run("docker", "exec", name, "createdb", "-h", operator.PG_SOCKET_DIR,
                "-U", "postgres", database)
            operator.wait_db(name, database)
            identity = operator.sql(name, database, operator.LAB_CONNECTION_SQL, "LAB_IDENTITY")
            if not (identity["socket"] and identity["superuser"] and identity["createdb"]
                    and identity["postgis_available"] and identity["btree_gist_available"]
                    and identity["empty_ledger"] and identity["database"] == database):
                raise RuntimeError("Lab socket, role, database or extensions mismatch")
            failure = operator.restore_database(name, database, backup_name)
            if failure:
                raise RuntimeError(f"Lab restore failed: {failure}")
            operator.verify_ledger(operator.sql(name, database, operator.LEDGER_SQL, "LAB_RESTORED_LEDGER"),
                                   catalog, 40, "LAB_RESTORED_LEDGER")
            historical_identity = operator.sql(
                name, database,
                "SELECT json_build_object('marker_present',"
                "to_regclass('public.geops_maintenance_marker') IS NOT NULL,"
                "'original_database_differs',"
                "(SELECT database_oid <> (SELECT oid FROM pg_database WHERE datname=current_database()) "
                "FROM geops_maintenance_marker WHERE singleton=true))",
                "LAB_HISTORICAL_MARKER_IDENTITY",
            )
            if historical_identity != {"marker_present": True, "original_database_differs": True}:
                raise RuntimeError("Restored marker must retain a different original database identity")
            old_gate_probe = (
                "import {Pool} from 'pg';"
                "import {gateAllowsTraffic} from './apps/api/dist/db/restore-gate.js';"
                "const p=new Pool({connectionString:process.env.DATABASE_URL});"
                "try {const allowed=await gateAllowsTraffic(p,process.env.GEOPS_SECURITY_GATE_PATH);"
                "process.stdout.write(JSON.stringify({allowed}));}finally{await p.end();}"
            )
            old_gate_result = json.loads(run(
                "docker", "run", "--rm", "--network", f"container:{name}",
                "--memory", "512m", "--cpus", "1",
                "-v", f"{source_gate_dir}:/geops-security:ro",
                "-e", f"DATABASE_URL=postgres://postgres@127.0.0.1:5432/{database}",
                "-e", "GEOPS_SECURITY_GATE_PATH=/geops-security/security-gate.json",
                "--entrypoint", "node", operator.API_REF,
                "--input-type=module", "-e", old_gate_probe,
            ))
            if old_gate_result != {"allowed": False}:
                raise RuntimeError("Historical source gate accepted a different restored database")
            database_url = f"postgres://postgres@127.0.0.1:5432/{database}"
            run("docker", "run", "--rm", "--network", f"container:{name}",
                "--memory", "512m", "--cpus", "1",
                "-e", "GEOPS_DATA_MODE=synthetic", "-e", f"DATABASE_URL={database_url}",
                "-e", f"GEOPS_MIGRATION_TARGET={database}",
                "-e", f"GEOPS_CONFIRM_MIGRATION_TARGET={database}",
                "--entrypoint", "node", operator.API_REF, "apps/api/dist/db/migrate.js")
            operator.verify_ledger(operator.sql(name, database, operator.LEDGER_SQL, "LAB_FINAL_LEDGER"),
                                   catalog, 42, "LAB_FINAL_LEDGER")
            objects = operator.sql(name, database, operator.OBJECTS_SQL, "LAB_OBJECTS")
            if not (objects["diagnostics"] and objects["requests"] and objects["events"]
                    and objects["invalid_constraints"] == 0 and objects["immutable_triggers"] == 2):
                raise RuntimeError("Lab schema 0042 objects mismatch")
            db_info = operator.sql(name, database, operator.DB_INFO_SQL, "LAB_DB_INFO")
            if not (db_info["postgres"].startswith("18.") and db_info["postgis"].startswith("3.6")):
                raise RuntimeError("Lab PG/PostGIS version mismatch")
            gate_checks = gate_and_images(name, database, run_id, trial, containers)
            print(f"Synthetic historical restore trial {trial}/3 passed", flush=True)
            evidence["trials"].append({"trial": trial, "restore": "PASS", "migration_0041_0042": "PASS",
                                       "ledger_0042": "PASS", "network": "none", "socket": operator.PG_SOCKET_DIR,
                                       "historical_source_gate_rejected": "PASS",
                                       "postgres": db_info["postgres"], "postgis": db_info["postgis"],
                                       **gate_checks,
                                       "duration_seconds": round(time.monotonic() - trial_start, 1)})
            operator.remove_created_container(name, run_id)
            containers.remove(name)
            operator.remove_created_volume(volume, run_id)
            volumes.remove(volume)
        evidence["duration_seconds"] = round(time.monotonic() - started, 1)
        target = ROOT / "output/spec05-wave6-r2/local-restore-lab.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(evidence, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"Three isolated restores PASS: {target}")
    finally:
        for name in reversed(containers):
            operator.remove_created_container(name, run_id)
        for name in reversed(volumes):
            operator.remove_created_volume(name, run_id)
        if source_gate_dir.exists():
            shutil.rmtree(source_gate_dir)


if __name__ == "__main__":
    if sys.argv[1:] == ["--probe-only"]:
        probe_old_readiness_race()
    else:
        main()
