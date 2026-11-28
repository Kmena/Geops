#!/usr/bin/env python3
"""Three disposable PG18/PostGIS3.6 restores using the AWS operator restore path.

Synthetic data only. Every container has --network none; no ports or real
backup volume are mounted. Candidate API runs by the approved immutable digest.
"""

import hashlib
import importlib.util
import json
from pathlib import Path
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


def main():
    run_id = time.strftime("%Y%m%d%H%M%S", time.gmtime()) + uuid.uuid4().hex[:6]
    backup_volume = f"geops_spec05_lab_{run_id}_backups"
    source_volume = f"geops_spec05_lab_{run_id}_source"
    source_name = f"geops-spec05-lab-{run_id}-source"
    source_db = f"geops_verify_{run_id[:14]}_source"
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
        run("docker", "exec", source_name, "pg_dump", "-h", operator.PG_SOCKET_DIR,
            "-U", "postgres", "-d", source_db, "-Fc", "-f", f"/geops-backups/{backup_name}")
        run("docker", "exec", source_name, "pg_restore", "--list",
            f"/geops-backups/{backup_name}")
        evidence["dump_sha256"] = run("docker", "exec", source_name, "sha256sum",
                                     f"/geops-backups/{backup_name}").split()[0]
        evidence["source_ledger_0040"] = "PASS"
        for trial in range(1, 4):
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
            evidence["trials"].append({"trial": trial, "restore": "PASS", "migration_0041_0042": "PASS",
                                       "ledger_0042": "PASS", "network": "none", "socket": operator.PG_SOCKET_DIR,
                                       "postgres": db_info["postgres"], "postgis": db_info["postgis"],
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


if __name__ == "__main__":
    if sys.argv[1:] == ["--probe-only"]:
        probe_old_readiness_race()
    else:
        main()
