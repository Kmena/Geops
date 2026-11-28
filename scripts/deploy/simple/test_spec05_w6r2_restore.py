"""Focused regression tests for the isolated PostgreSQL restore connection."""

import importlib.util
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).with_name("spec05_w6r2_operator_rehearsal.py")
SPEC = importlib.util.spec_from_file_location("operator_restore", SCRIPT)
assert SPEC and SPEC.loader
restore = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(restore)


class RestoreConnectionTests(unittest.TestCase):
    def test_reopen_retries_only_authorized_concurrent_connection(self):
        self.assertEqual(restore.reopen_decision([], True, True, 1), "READY")
        self.assertEqual(restore.reopen_decision([], False, True, 1), "BLOCK")
        self.assertEqual(restore.reopen_decision(["candidate_result_matches_predicates"], False,
                                                 True, 1), "BLOCK")
        self.assertEqual(restore.reopen_decision(["other_connections_zero"], False,
                                                 True, 1), "RETRY")
        self.assertEqual(restore.reopen_decision(["other_connections_zero"], False,
                                                 False, 1), "BLOCK")
        self.assertEqual(restore.reopen_decision(["other_connections_zero"], False,
                                                 True, 6), "BLOCK")
        self.assertEqual(restore.reopen_decision(
            ["historical_maintenance_marker_current_binding"], False, True, 1), "BLOCK")

    def test_wait_ignores_temporary_init_server(self):
        seen = {"pid": 0, "probe": 0}

        def fake_docker(args, _code, timeout=120):
            if args[2:] == ["cat", "/proc/1/comm"]:
                seen["pid"] += 1
                return "bash" if seen["pid"] < 3 else "postgres"
            self.assertIn(restore.PG_SOCKET_DIR, args)
            self.assertIn("geops_verify_20261128180000_restore", args)
            seen["probe"] += 1
            return "1" if "psql" in args else "accepting connections"

        with patch.object(restore, "docker", side_effect=fake_docker):
            restore.wait_db("lab", "geops_verify_20261128180000_restore", attempts=4, interval=0)
        self.assertEqual(seen, {"pid": 3, "probe": 2})

    def test_wait_rejects_wrong_database_connection(self):
        def fake_docker(args, _code, timeout=120):
            if "cat" in args:
                return "postgres"
            if "pg_isready" in args:
                return "accepting connections"
            raise restore.GateError("LAB_DB_QUERY_NOT_READY")

        with patch.object(restore, "docker", side_effect=fake_docker):
            with self.assertRaisesRegex(restore.GateError, "LAB_DB_NOT_READY"):
                restore.wait_db("lab", "missing_database", attempts=2, interval=0)

    def test_restore_uses_socket_and_read_only_backup_path(self):
        def fake_run(args, **_kwargs):
            self.assertEqual(args[:4], ["docker", "exec", "lab", "pg_restore"])
            self.assertEqual(args[args.index("-h") + 1], restore.PG_SOCKET_DIR)
            self.assertEqual(args[args.index("-d") + 1], "geops_verify_20261128180000_restore")
            self.assertEqual(args[-1], "/geops-backups/synthetic.dump")
            return subprocess.CompletedProcess(args, 0, "", "")

        with patch.object(restore.subprocess, "run", side_effect=fake_run):
            self.assertIsNone(restore.restore_database(
                "lab", "geops_verify_20261128180000_restore", "synthetic.dump"
            ))

    def test_connection_failures_without_error_keyword_are_reported(self):
        for message, category in (
            ("FATAL: password authentication failed for user postgres", "AUTHENTICATION"),
            ("connection to server on socket failed: No such file or directory", "SOCKET_OR_FILE_MISSING"),
            ("connection refused", "CONNECTION_REFUSED"),
            ("Cannot connect to the Docker daemon", "DOCKER_DAEMON"),
        ):
            with self.subTest(category=category):
                result = restore.restore_error_summary(message)
                self.assertEqual(result["category"], category)
                self.assertNotEqual(result["first_error_sanitized"], "No diagnostic line was available")


if __name__ == "__main__":
    unittest.main()
