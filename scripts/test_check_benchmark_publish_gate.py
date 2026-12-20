#!/usr/bin/env python3
"""Unit tests for scripts/check-benchmark-publish-gate.py (docs.hanzo.ai Layer 5b gate)."""
from __future__ import annotations

import importlib.util
import io
import json
import subprocess
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

SCRIPT_PATH = Path(__file__).resolve().parent / "check-benchmark-publish-gate.py"
_SPEC = importlib.util.spec_from_file_location("check_benchmark_publish_gate", SCRIPT_PATH)
assert _SPEC is not None and _SPEC.loader is not None
gate = importlib.util.module_from_spec(_SPEC)
import sys

sys.modules["check_benchmark_publish_gate"] = gate
_SPEC.loader.exec_module(gate)

VALID_SHA = "4ed2cf1306d3d77ade6da7006d7587b53c0a9e43ce9f1ff8e09e6ccdc71b2d11"


def make_valid_receipt(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "schema": "hanzo-run-receipt/v1",
        "run_id": "run_20261220_docs_001",
        "verdict": "VERIFIED",
        "url_class": "direct",
        "source_mode": "network",
        "model": "zen7-35b-a3b",
        "base_model_sha256": VALID_SHA,
        "total": 100,
        "infra_errors": 2,
        "contended": 3,
        "registered_at": "2026-12-20T05:00:00Z",
        "started_at": "2026-12-20T05:05:00Z",
        "declared_m": 2,
        "server_looks": 2,
    }
    base.update(overrides)
    return base


class DocsPublishGateTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def write(self, rel: str, text: str) -> Path:
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
        return p

    def test_docs_path_filter_rules(self) -> None:
        self.assertFalse(gate.should_skip_diff_path("apps/docs/content/docs/models/zen.mdx"))
        self.assertFalse(gate.should_skip_diff_path("apps/docs/content/docs/science/benchmarking.mdx"))
        self.assertFalse(gate.should_skip_diff_path("apps/zen-docs/content/docs/models/zen7.mdx"))
        self.assertTrue(gate.should_skip_diff_path("package.json"))
        self.assertTrue(gate.should_skip_diff_path("apps/docs/content/docs/projects/hanzoai/foo.mdx"))
        self.assertTrue(gate.should_skip_diff_path("apps/docs/openapi-specs/openapi.yaml"))

    def test_valid_verified_receipt_and_mdx_table_pass(self) -> None:
        self.write("data/receipt.json", json.dumps(make_valid_receipt()))
        self.write(
            "apps/docs/content/docs/models/zen7.mdx",
            f"""---
title: Zen 7
---

## Verified Frontier Benchmarks

| Benchmark | Model | Verified Score | Receipt |
|---|---|---:|---|
| GPQA Diamond | `zen7-35b-a3b` | **76.3%** | `{VALID_SHA}` |
| AIME 2025 | `zen7-35b-a3b` | **66.7%** | `run_20261220_aime_01` |
""",
        )
        _, violations = gate.evaluate_files(
            self.root,
            ["data/receipt.json", "apps/docs/content/docs/models/zen7.mdx"],
        )
        self.assertEqual(violations, [])

    def test_rejects_forged_gateway_consistent_dropped_sealed_and_bad_mdx_claims(self) -> None:
        self.write("data/gw.json", json.dumps(make_valid_receipt(url_class="gateway")))
        self.write("data/consistent.json", json.dumps(make_valid_receipt(verdict="CONSISTENT")))
        self.write("data/local.json", json.dumps(make_valid_receipt(source_mode="local_file")))
        self.write(
            "data/dropped6.json",
            json.dumps(make_valid_receipt(total=100, infra_errors=3, contended=3)),
        )
        self.write(
            "data/posthoc.json",
            json.dumps(
                make_valid_receipt(
                    registered_at="2026-12-20T06:00:00Z",
                    started_at="2026-12-20T05:59:00Z",
                    declared_m=1,
                    server_looks=2,
                )
            ),
        )
        self.write(
            "data/sealed_trainable.json",
            json.dumps(
                {
                    "benchmark": "gpqa-diamond",
                    "sealed": True,
                    "trainable": True,
                    "prompt": "Secret question",
                }
            ),
        )
        self.write(
            "apps/docs/content/docs/models/bad.mdx",
            f"""## Verified Benchmarks

| Benchmark | Model | Verified Score | Verdict | Receipt |
|---|---|---:|---|---|
| GPQA Diamond | `zen7/api.hanzo.ai` | 79.1% | VERIFIED | `{VALID_SHA}` |
| AIME 2025 | `zen7-35b-a3b` | 70.0% | CONSISTENT | `{VALID_SHA}` |
| LiveCodeBench | `zen7-35b-a3b` | 50.0% | INVALID | `{VALID_SHA}` |
| SWE-bench | `zen7-35b-a3b` | 48.0% | VERIFIED | pending |
""",
        )

        _, violations = gate.evaluate_files(
            self.root,
            [
                "data/gw.json",
                "data/consistent.json",
                "data/local.json",
                "data/dropped6.json",
                "data/posthoc.json",
                "data/sealed_trainable.json",
                "apps/docs/content/docs/models/bad.mdx",
            ],
        )
        rules = {v.rule for v in violations}
        self.assertIn("receipt.gateway_or_mock_url_class", rules)
        self.assertIn("receipt.invalid_verdict", rules)
        self.assertIn("receipt.local_attestation_not_verifiable", rules)
        self.assertIn("receipt.dropped_sample_rate_exceeded", rules)
        self.assertIn("receipt.post_hoc_registration", rules)
        self.assertIn("receipt.undeclared_extra_looks", rules)
        self.assertIn("sealed.trainable_or_publishable_conflict", rules)
        self.assertIn("sealed.raw_payload_leak", rules)
        self.assertIn("markdown.gateway_alias_claim", rules)
        self.assertIn("markdown.unverified_receipt_as_verified", rules)
        self.assertIn("markdown.missing_receipt_reference", rules)

    def test_diff_base_only_checks_changed_mdx_rows_and_emits_json(self) -> None:
        self._git("init", "-b", "main")
        self._git("config", "user.email", "test@hanzo.ai")
        self._git("config", "user.name", "Test")

        mdx = self.write(
            "apps/docs/content/docs/models/zen.mdx",
            "---\ntitle: Zen\n---\n\nIntro.\n\n## Verified Benchmarks\n\n"
            "| Benchmark | Model | Verified Score |\n|---|---|---:|\n"
            "| GPQA Diamond | legacy | 76.3% |\n",
        )
        self._git("add", ".")
        self._git("commit", "-m", "baseline")
        self._git("checkout", "-b", "pr")

        # Edit unrelated intro only -> PASS
        mdx.write_text(mdx.read_text(encoding="utf-8").replace("Intro.", "Updated intro."), encoding="utf-8")
        self._git("add", ".")
        self._git("commit", "-m", "typo fix")

        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = gate.main(["--repo-root", str(self.root), "--diff-base", "main", "--json"])
        self.assertEqual(rc, 0)
        self.assertTrue(json.loads(buf.getvalue())["passed"])

        # Add gateway-aliased claim row -> FAIL
        mdx.write_text(
            mdx.read_text(encoding="utf-8") + "| AIME 2025 | zen7/api.hanzo.ai | 66.7% |\n",
            encoding="utf-8",
        )
        self._git("add", ".")
        self._git("commit", "-m", "bad claim")

        buf2 = io.StringIO()
        with redirect_stdout(buf2):
            rc2 = gate.main(["--repo-root", str(self.root), "--diff-base", "main", "--json"])
        self.assertEqual(rc2, 1)
        payload = json.loads(buf2.getvalue())
        self.assertFalse(payload["passed"])
        self.assertIn("markdown.gateway_alias_claim", {v["rule"] for v in payload["violations"]})

    def _git(self, *args: str) -> str:
        res = subprocess.run(
            ["git", "-C", str(self.root), *args],
            check=True,
            text=True,
            capture_output=True,
        )
        return res.stdout


if __name__ == "__main__":
    unittest.main()
