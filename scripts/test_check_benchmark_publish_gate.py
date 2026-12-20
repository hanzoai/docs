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
VALID_SHA_2 = "8f4b2c19e0a7d56341c8b90e7a2f1d6c5e8a3b4f9c0d1e2a3b4c5d6e7f8091a2"
VALID_SHA_3 = "c1d2e3f405162738495a6b7c8d9e0f1a2b3c4d5e6f708192a3b4c5d6e7f8091a"
VALID_SHA_4 = "9a8b7c6d5e4f302112233445566778899aabbccddeeff0011223344556677889"
ZERO_SHA = "0" * 64


def make_valid_receipt(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "schema": "hanzo-run-receipt/v1",
        "kind": "eval",
        "run_id": "run_20261220_docs_001",
        "verdict": "VERIFIED",
        "url_class": "direct",
        "source_mode": "network",
        "confined": True,
        "completion": "complete",
        "significant": True,
        "p_value": 0.012,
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


def make_valid_dataset_manifest(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "kind": "dataset",
        "dataset_id": "zen7-math-code-v3",
        "dataset_sha256": VALID_SHA,
        "license_partition": "permissive",
        "source_commits": ["a1b2c3d4e5f60"],
        "decontam_proof_sha256": VALID_SHA_2,
        "decontam_13gram_hits": 0,
        "decontam_max_cosine": 0.48,
        "sealed_exclusion_manifest_checked": True,
        "sealed": False,
        "trainable": True,
        "publishable": True,
    }
    base.update(overrides)
    return base


def make_valid_training_manifest(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "kind": "training",
        "run_id": "train_20261220_zen7_01",
        "base_model_sha256": VALID_SHA,
        "output_checkpoint_sha256": VALID_SHA_2,
        "dataset_refs": ["zen7-math-code-v3"],
        "decontam_proof_sha256": VALID_SHA_3,
        "recipe_sha256": VALID_SHA_4,
        "code_commit": "af7fed91a825",
        "code_dirty": False,
        "hypothesis_id": "hyp_20261220_train_01",
        "bf16_nvfp4_delta_pp": 0.9,
        "canary_regressions": 0,
    }
    base.update(overrides)
    return base


def make_valid_neural_edit_manifest(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "kind": "neural_edit",
        "edit_id": "edit_20261220_nullspace_r4",
        "parent_checkpoint_sha256": VALID_SHA,
        "output_checkpoint_sha256": VALID_SHA_2,
        "frozen_tensors_sha256": VALID_SHA_3,
        "shared_expert_ple_frozen": True,
        "max_calign_leak": 4.2e-7,
        "max_rel_frob": 0.0031,
        "multi_token_live_verified": True,
        "eval_receipt_sha256": VALID_SHA_4,
        "bf16_nvfp4_delta_pp": 0.6,
        "canary_regressions": 0,
        "decontam_proof_sha256": VALID_SHA_4,
        "hypothesis_id": "hyp_20261220_edit_01",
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

    def test_four_kind_positive_controls_and_cli_no_sandbox_docs_pass(self) -> None:
        self.write("data/eval.json", json.dumps(make_valid_receipt(p_value=0.05, benchmark="gpqa-diamond")))
        self.write("data/dataset_perm.json", json.dumps(make_valid_dataset_manifest(license_partition="permissive")))
        self.write("data/dataset_sa.json", json.dumps(make_valid_dataset_manifest(license_partition="share_alike", decontam_max_cosine=0.549)))
        self.write("data/training.json", json.dumps(make_valid_training_manifest(bf16_nvfp4_delta_pp=1.5)))
        no_quant_train = make_valid_training_manifest()
        no_quant_train.pop("bf16_nvfp4_delta_pp", None)
        self.write("data/training_no_quant.json", json.dumps(no_quant_train))
        self.write(
            "data/edit.json",
            json.dumps(make_valid_neural_edit_manifest(max_calign_leak=1e-6, max_rel_frob=0.005, bf16_nvfp4_delta_pp=1.5)),
        )
        alt_edit = make_valid_neural_edit_manifest(base_model_sha256=VALID_SHA)
        alt_edit.pop("parent_checkpoint_sha256", None)
        self.write("data/edit_alt.json", json.dumps(alt_edit))
        self.write(
            "apps/docs/content/docs/guides/coding/codex.mdx",
            """---
title: Codex
---

## CLI Options

`--no-sandbox` drops the sandbox and approvals for one run.

| Flag | Effect |
|---|---|
| `--no-sandbox` | Disable workspace sandbox |
""",
        )
        _, violations = gate.evaluate_files(
            self.root,
            [
                "data/eval.json",
                "data/dataset_perm.json",
                "data/dataset_sa.json",
                "data/training.json",
                "data/training_no_quant.json",
                "data/edit.json",
                "data/edit_alt.json",
                "apps/docs/content/docs/guides/coding/codex.mdx",
            ],
        )
        self.assertEqual(violations, [])

    def test_rejects_eval_unconfined_incomplete_and_non_significant(self) -> None:
        self.write("data/unconfined.json", json.dumps(make_valid_receipt(confined=False)))
        self.write("data/partial.json", json.dumps(make_valid_receipt(completion="partial")))
        self.write("data/inconsistent.json", json.dumps(make_valid_receipt(completion="inconsistent")))
        self.write("data/failed.json", json.dumps(make_valid_receipt(completion="failed")))
        self.write("data/nonsig.json", json.dumps(make_valid_receipt(significant=False)))
        self.write("data/highp.json", json.dumps(make_valid_receipt(p_value=0.051)))

        _, violations = gate.evaluate_files(
            self.root,
            [
                "data/unconfined.json",
                "data/partial.json",
                "data/inconsistent.json",
                "data/failed.json",
                "data/nonsig.json",
                "data/highp.json",
            ],
        )
        rules = [v.rule for v in violations]
        self.assertIn("receipt.unconfined_run", rules)
        self.assertEqual(rules.count("receipt.incomplete_run"), 3)
        self.assertIn("receipt.not_statistically_significant", rules)
        self.assertIn("receipt.p_value_exceeded", rules)

    def test_rejects_forged_dataset_training_and_neural_edit_manifests(self) -> None:
        dataset_cases = [
            ("ds_sha", {"dataset_sha256": ZERO_SHA}, "dataset.invalid_sha256"),
            ("ds_lic", {"license_partition": "copyleft"}, "dataset.invalid_license_partition"),
            ("ds_commits", {"source_commits": []}, "dataset.missing_source_commits"),
            ("ds_dsha", {"decontam_proof_sha256": "bad"}, "dataset.invalid_decontam_proof_sha256"),
            ("ds_13g", {"decontam_13gram_hits": 2}, "dataset.decontam_13gram_hits_nonzero"),
            ("ds_cos", {"decontam_max_cosine": 0.55}, "dataset.decontam_cosine_exceeded"),
            ("ds_excl", {"sealed_exclusion_manifest_checked": False}, "dataset.sealed_exclusion_unchecked"),
            ("ds_sealed", {"sealed": True, "trainable": True}, "sealed.trainable_or_publishable_conflict"),
        ]
        for name, overrides, rule in dataset_cases:
            rel = f"data/{name}.json"
            self.write(rel, json.dumps(make_valid_dataset_manifest(**overrides)))
            _, v = gate.evaluate_files(self.root, [rel])
            self.assertIn(rule, {x.rule for x in v}, f"missed {name}")

        training_cases = [
            ("tr_base", {"base_model_sha256": ZERO_SHA}, "training.invalid_base_model_sha256"),
            ("tr_out", {"output_checkpoint_sha256": ZERO_SHA}, "training.invalid_output_checkpoint_sha256"),
            ("tr_same", {"output_checkpoint_sha256": VALID_SHA}, "training.identical_checkpoint_sha256"),
            ("tr_ds", {"dataset_refs": []}, "training.missing_dataset_refs"),
            ("tr_dec", {"decontam_proof_sha256": ZERO_SHA}, "training.invalid_decontam_proof_sha256"),
            ("tr_rec", {"recipe_sha256": "bad"}, "training.invalid_recipe_sha256"),
            ("tr_commit", {"code_commit": "abc1234-dirty"}, "training.invalid_code_commit"),
            ("tr_dirty", {"code_dirty": True}, "training.dirty_code_tree"),
            ("tr_hyp", {"hypothesis_id": ""}, "training.missing_hypothesis_id"),
            ("tr_delta", {"bf16_nvfp4_delta_pp": 1.6}, "training.bf16_nvfp4_delta_exceeded"),
            ("tr_canary", {"canary_regressions": 1}, "training.canary_regression"),
        ]
        for name, overrides, rule in training_cases:
            rel = f"data/{name}.json"
            self.write(rel, json.dumps(make_valid_training_manifest(**overrides)))
            _, v = gate.evaluate_files(self.root, [rel])
            self.assertIn(rule, {x.rule for x in v}, f"missed {name}")

        edit_cases = [
            ("ed_parent", {"parent_checkpoint_sha256": ZERO_SHA}, "neural_edit.invalid_parent_checkpoint_sha256"),
            ("ed_same", {"output_checkpoint_sha256": VALID_SHA}, "neural_edit.identical_checkpoint_sha256"),
            ("ed_frozen", {"frozen_tensors_sha256": ZERO_SHA}, "neural_edit.invalid_frozen_tensors_sha256"),
            ("ed_ple", {"shared_expert_ple_frozen": False}, "neural_edit.shared_expert_ple_unfrozen"),
            ("ed_leak", {"max_calign_leak": 2e-6}, "neural_edit.calign_leak_exceeded"),
            ("ed_frob", {"max_rel_frob": 0.006}, "neural_edit.rel_frob_exceeded"),
            ("ed_mt", {"multi_token_live_verified": False}, "neural_edit.multi_token_not_verified"),
            ("ed_delta", {"bf16_nvfp4_delta_pp": 1.55}, "neural_edit.bf16_nvfp4_delta_exceeded"),
            ("ed_canary", {"canary_regressions": 1}, "neural_edit.canary_regression"),
            ("ed_dec", {"decontam_proof_sha256": ZERO_SHA}, "neural_edit.invalid_decontam_proof_sha256"),
            ("ed_hyp", {"hypothesis_id": ""}, "neural_edit.missing_hypothesis_id"),
        ]
        for name, overrides, rule in edit_cases:
            rel = f"data/{name}.json"
            self.write(rel, json.dumps(make_valid_neural_edit_manifest(**overrides)))
            _, v = gate.evaluate_files(self.root, [rel])
            self.assertIn(rule, {x.rule for x in v}, f"missed {name}")

    def test_rejects_unchecked_claims_unqualified_status_and_client_only_booleans(self) -> None:
        self.write(
            "data/q_ok.json",
            json.dumps(make_valid_receipt(qualification_status="qualified_verified", unchecked_claims=[])),
        )
        _, v_ok = gate.evaluate_files(self.root, ["data/q_ok.json"])
        self.assertEqual(v_ok, [])

        self.write(
            "data/unchecked.json",
            json.dumps(make_valid_receipt(unchecked_claims=["bf16_nvfp4_unverified"])),
        )
        self.write(
            "data/cand.json",
            json.dumps(make_valid_receipt(qualification_status="candidate_consistent")),
        )
        self.write(
            "data/expl.json",
            json.dumps(make_valid_dataset_manifest(qualification_status="unverified_exploratory")),
        )
        no_ref_eval = make_valid_receipt()
        no_ref_eval.pop("run_id", None)
        self.write("data/eval_noref.json", json.dumps(no_ref_eval))
        no_ref_edit = make_valid_neural_edit_manifest()
        no_ref_edit.pop("eval_receipt_sha256", None)
        self.write("data/edit_noref.json", json.dumps(no_ref_edit))
        self.write(
            "data/client_only.json",
            json.dumps(make_valid_training_manifest(client_only=True)),
        )

        _, violations = gate.evaluate_files(
            self.root,
            [
                "data/unchecked.json",
                "data/cand.json",
                "data/expl.json",
                "data/eval_noref.json",
                "data/edit_noref.json",
                "data/client_only.json",
            ],
        )
        rules = {v.rule for v in violations}
        self.assertIn("receipt.unchecked_claims", rules)
        self.assertIn("receipt.unqualified_status", rules)
        self.assertIn("dataset.unqualified_status", rules)
        self.assertIn("receipt.missing_verified_reference", rules)
        self.assertIn("neural_edit.missing_verified_reference", rules)
        self.assertIn("training.client_only_attestation", rules)

    def test_rejects_no_sandbox_mdx_benchmark_claims(self) -> None:
        self.write(
            "apps/docs/content/docs/models/nosandbox.mdx",
            f"""## Verified Frontier Benchmarks

| Benchmark | Model | Verified Score | Receipt |
|---|---|---:|---|
| Terminal-Bench | `zen7-35b-a3b (--no-sandbox)` | **62.1%** | `{VALID_SHA}` |
| SWE-bench | `zen7-nosandbox` | **50.0%** | `{VALID_SHA}` |

- Verified SOTA: 62.1% on Terminal-Bench via `--no-sandbox`.
""",
        )
        _, violations = gate.evaluate_files(self.root, ["apps/docs/content/docs/models/nosandbox.mdx"])
        hits = [v for v in violations if v.rule == "markdown.unconfined_no_sandbox_claim"]
        self.assertEqual(len(hits), 3)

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
