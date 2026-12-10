"""Sync MutaBench-web leaderboards.js from audited MutaBench paper figure_packets and metrics."""
from __future__ import annotations

import argparse
import json
import math
import re
from pathlib import Path

import numpy as np

WEB_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = WEB_ROOT.parent / "MutaBench"
LEADERBOARDS_JS = WEB_ROOT / "assets" / "results" / "leaderboards.js"

ARM_LABELS = {
    "sequence": "Sequence",
    "msa_prompt": "Sequence + MSA",
    "structure": "Sequence + structure",
    "msa_prompt_structure": "Sequence + MSA + structure",
    "smiles": "SMILES",
    "smiles_structure": "SMILES + computed 3D",
    "baseline": "Specialist protocol",
}

MODEL_NAMES = {
    "argon_high": "Gemini 4 Argon",
    "sol61_max": "GPT 6.1 Sol",
    "flash38_high": "Gemini 3.8 Flash",
    "deepseek41_flash_max": "DeepSeek V4.1 Flash",
    "qwen38_27b_high": "Qwen 3.8 27B",
}

PACKET_CONFIGS = [
    {
        "key": "protein",
        "packet": "protein.json",
        "label": "Protein",
        "domain": "protein",
        "metric": "Signed Spearman ρ",
        "group": "zero",
        "task": "protein",
        "csv": "assets/results/protein-leaderboard.csv",
        "seq_arm": "sequence",
        "baseline_type": "Protein specialist",
        "cohort_tpl": "Five general-purpose LLMs and five protein specialists on the same {n} assays (48 × N250, 1 × N200, 1 × N224).",
        "summary_tpl": "Five general-purpose LLMs and five protein specialists share {n} ProteinGym DMS assays, ranked by mean signed Spearman ρ.",
    },
    {
        "key": "rna",
        "packet": "rna.json",
        "label": "RNA",
        "domain": "rna",
        "metric": "Signed Spearman ρ",
        "group": "zero",
        "task": "rna",
        "csv": "assets/results/rna-leaderboard.csv",
        "seq_arm": "sequence",
        "baseline_type": "RNA / genomic specialist",
        "cohort_tpl": "Five general-purpose LLMs and seven RNA/genomic specialists on the same {n} RNAGym assays.",
        "summary_tpl": "Five general-purpose LLMs and seven RNA/genomic specialists share {n} RNAGym assays, ranked by mean signed Spearman ρ.",
    },
    {
        "key": "ligand",
        "packet": "ligand_classification.json",
        "label": "Ligand classification",
        "domain": "admet",
        "metric": "AUROC",
        "group": "zero",
        "task": "ligand",
        "csv": "assets/results/ligand-leaderboard.csv",
        "seq_arm": "smiles",
        "seq_metric": "auroc",
        "baseline_type": "Molecular baseline",
        "cohort_tpl": "Five general-purpose LLMs (zero-shot CR3) and four supervised molecular baselines on {n} TDC ADMET classification endpoints.",
        "summary_tpl": "Five general-purpose LLMs and four supervised molecular baselines evaluated across {n} ADMET classification endpoints by AUROC.",
    },
    {
        "key": "ligand-regression",
        "packet": "ligand_regression.json",
        "label": "Ligand regression",
        "domain": "admet",
        "metric": "Signed Spearman ρ",
        "group": "zero",
        "task": "ligand-regression",
        "csv": "assets/results/ligand-leaderboard.csv",
        "seq_arm": "smiles",
        "seq_metric": "spearman",
        "baseline_type": "Molecular baseline",
        "cohort_tpl": "Five general-purpose LLMs (zero-shot CR3) and four supervised molecular baselines on {n} TDC ADMET regression endpoints.",
        "summary_tpl": "Five general-purpose LLMs and four supervised molecular baselines evaluated across {n} ADMET regression endpoints by signed Spearman ρ.",
    },
    {
        "key": "protein-protein",
        "packet": "protein_protein.json",
        "label": "Protein–Protein",
        "domain": "protein_protein",
        "metric": "Signed Spearman ρ",
        "group": "zero",
        "task": "protein-protein",
        "csv": "assets/results/protein-leaderboard.csv",
        "seq_arm": "sequence",
        "baseline_type": "Complex specialist",
        "cohort_tpl": "Five general-purpose LLMs and four complex specialists on the same {n} AbAgym and BindingGym assays.",
        "summary_tpl": "Five general-purpose LLMs and four complex specialists share {n} protein–protein binding assays, ranked by mean signed Spearman ρ.",
    },
]


def _bootstrap_stats(values: list[float], n_resamples: int = 1000, seed: int = 42) -> tuple[float | None, float | None, float | None]:
    if len(values) < 2:
        return (None, None, None)
    arr = np.asarray(values, dtype=float)
    std = float(np.std(arr, ddof=1))
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, arr.size, size=(n_resamples, arr.size))
    means = np.mean(arr[idx], axis=1)
    return (round(std, 4), round(float(np.quantile(means, 0.025)), 4), round(float(np.quantile(means, 0.975)), 4))


def _provider_and_open(name: str, kind: str) -> tuple[str, bool]:
    low = name.lower()
    if "gemini" in low or "argon" in low or "flash" in low and "deepseek" not in low:
        return ("google", False)
    if "gpt" in low or "sol" in low:
        return ("openai", False)
    if "deepseek" in low:
        return ("deepseek", True)
    if "qwen" in low:
        return ("qwen", True)
    if kind == "baseline":
        return ("biofm", True)
    return ("biofm", False)


def _normalize_display_name(name: str) -> str:
    if name == "Deepseek V4.1 Flash":
        return "DeepSeek V4.1 Flash"
    if name == "DeepSeek V4.1":
        return "DeepSeek V4.1 Flash"
    return name


def _extract_existing_boards(path: Path) -> dict:
    txt = path.read_text(encoding="utf-8")
    m = re.search(r"window\.(?:MUTABENCH|EVAGENT)_LEADERBOARDS\s*=\s*(\{.*?\})\s*;\s*(?:window\.|$)", txt, re.S)
    if not m:
        raise ValueError("Could not parse existing leaderboards object from leaderboards.js")
    return json.loads(m.group(1))


def _sequence_rows_for_single_chain(sc_rows: list[dict], domain: str, cohort: list[str], arm: str, metric: str | None) -> list[dict]:
    cohort_set = set(cohort)
    by_model: dict[str, list[float]] = {}
    for row in sc_rows:
        if row["domain"] != domain or row["arm"] != arm:
            continue
        if metric and row["metric"] != metric:
            continue
        if row["assay"] not in cohort_set or row["status"] != "complete" or row["value"] is None:
            continue
        if row["model_key"] not in MODEL_NAMES:
            continue
        by_model.setdefault(row["model_key"], []).append(float(row["value"]))
    rows = []
    for mk, vals in by_model.items():
        if len(vals) != len(cohort_set):
            continue
        mean = math.fsum(vals) / len(vals)
        std, ci_low, ci_high = _bootstrap_stats(vals)
        display = MODEL_NAMES[mk]
        prov, open_w = _provider_and_open(display, "llm")
        rows.append(
            {
                "model": display,
                "modelKey": mk,
                "type": "General-purpose LLM",
                "score": mean,
                "input": ARM_LABELS[arm],
                "assays": len(vals),
                "kind": "llm",
                "thinking": mk.split("_")[-1],
                "arm": arm,
                "protocol": "Zero-shot (Fixed sequence/SMILES)",
                "provider": prov,
                "openWeights": open_w,
                "std": std,
                "ciLow": ci_low,
                "ciHigh": ci_high,
            }
        )
    rows.sort(key=lambda r: r["score"], reverse=True)
    for i, r in enumerate(rows, 1):
        r["rank"] = i
    return rows


def _sequence_rows_for_complex(cm_rows: list[dict], domain: str, cohort: list[str]) -> list[dict]:
    cohort_set = set(cohort)
    by_model: dict[str, list[float]] = {}
    for row in cm_rows:
        if row["domain"] != domain or row["arm"] != "sequence":
            continue
        if row["status"] != "complete" or row["spearman"] is None:
            continue
        assay_raw = row["assay"]
        assay_short = assay_raw.split("__", 1)[-1]
        if assay_raw not in cohort_set and assay_short not in cohort_set:
            continue
        if row["model_key"] not in MODEL_NAMES:
            continue
        by_model.setdefault(row["model_key"], []).append(float(row["spearman"]))
    rows = []
    for mk, vals in by_model.items():
        if len(vals) != len(cohort_set):
            continue
        mean = math.fsum(vals) / len(vals)
        std, ci_low, ci_high = _bootstrap_stats(vals)
        display = MODEL_NAMES[mk]
        prov, open_w = _provider_and_open(display, "llm")
        rows.append(
            {
                "model": display,
                "modelKey": mk,
                "type": "General-purpose LLM",
                "score": mean,
                "input": "Sequence",
                "assays": len(vals),
                "kind": "llm",
                "thinking": mk.split("_")[-1],
                "arm": "sequence",
                "protocol": "Zero-shot (Fixed sequence)",
                "provider": prov,
                "openWeights": open_w,
                "std": std,
                "ciLow": ci_low,
                "ciHigh": ci_high,
            }
        )
    rows.sort(key=lambda r: r["score"], reverse=True)
    for i, r in enumerate(rows, 1):
        r["rank"] = i
    return rows


def build_leaderboards() -> tuple[dict, dict]:
    boards = _extract_existing_boards(LEADERBOARDS_JS)
    sc = json.loads((REPO_ROOT / "paper" / "results" / "single_chain_metrics.json").read_text(encoding="utf-8"))["rows"]
    cm = json.loads((REPO_ROOT / "paper" / "results" / "complex_metrics.json").read_text(encoding="utf-8"))["rows"]

    for cfg in PACKET_CONFIGS:
        pkt = json.loads((REPO_ROOT / "paper" / "results" / "figure_packets" / cfg["packet"]).read_text(encoding="utf-8"))
        cohort = pkt["cohort"]
        n = len(cohort)
        rows = []
        for bar in pkt["bars"]:
            display = _normalize_display_name(bar["name"])
            kind = bar["kind"]
            arm = bar.get("arm") or "baseline"
            prov, open_w = _provider_and_open(display, kind)
            values = [float(v) for v in bar.get("values", [])]
            mean = float(bar["mean"])
            if values:
                assert math.isclose(math.fsum(values) / len(values), mean, abs_tol=1e-9), f"Mean mismatch for {cfg['key']}/{display}"
            std, ci_low, ci_high = _bootstrap_stats(values)
            rows.append(
                {
                    "model": display,
                    "modelKey": bar.get("model_key", display),
                    "type": "General-purpose LLM" if kind == "llm" else cfg["baseline_type"],
                    "score": mean,
                    "input": ARM_LABELS.get(arm, bar.get("detail") or arm),
                    "assays": n,
                    "kind": kind,
                    "thinking": bar.get("thinking", ""),
                    "arm": arm,
                    "protocol": "Zero-shot",
                    "provider": prov,
                    "openWeights": open_w,
                    "std": std,
                    "ciLow": ci_low,
                    "ciHigh": ci_high,
                }
            )
        rows.sort(key=lambda r: r["score"], reverse=True)
        for idx, r in enumerate(rows, 1):
            r["rank"] = idx

        if cfg["domain"] == "protein_protein":
            seq_rows = _sequence_rows_for_complex(cm, "protein_protein", cohort)
        else:
            seq_rows = _sequence_rows_for_single_chain(sc, cfg["domain"], cohort, cfg["seq_arm"], cfg.get("seq_metric"))

        boards[cfg["key"]] = {
            "metric": cfg["metric"],
            "cohort": cfg["cohort_tpl"].format(n=n),
            "details": pkt.get("selection_rule", ""),
            "summary": cfg["summary_tpl"].format(n=n),
            "csv": cfg["csv"],
            "rows": rows,
            "sequenceRows": seq_rows,
            "label": cfg["label"],
            "group": cfg["group"],
            "task": cfg["task"],
            "cohortSize": n,
            "cohortTag": "Paper Cohort v1.0",
        }

    # Enrich remaining boards with provider & openWeights metadata and sequenceRows where applicable
    for bkey, board in boards.items():
        for row in board.get("rows", []):
            row["model"] = _normalize_display_name(row["model"])
            prov, open_w = _provider_and_open(row["model"], row.get("kind", "llm"))
            row.setdefault("provider", prov)
            row.setdefault("openWeights", open_w)
        if bkey in {"protein-rna", "protein-dna", "protein-ligand"} and "sequenceRows" not in board:
            dom = bkey.replace("-", "_")
            # Match assays on the board's declared cohort if possible, else all complete assays
            cohort_assays = sorted({r["assay"] for r in cm if r["domain"] == dom and r["arm"] == "sequence" and r["status"] == "complete"})
            if cohort_assays:
                board["sequenceRows"] = _sequence_rows_for_complex(cm, dom, cohort_assays)

    # Build unified Overview Matrix across the 8 zero-shot tracks
    track_keys = ["protein", "rna", "protein-protein", "protein-rna", "protein-dna", "protein-ligand", "ligand", "ligand-regression"]
    track_meta = [
        {"key": k, "label": boards[k]["label"], "metric": boards[k]["metric"], "n": boards[k].get("cohortSize") or (boards[k]["rows"][0].get("assays") if boards[k]["rows"] else None)}
        for k in track_keys
    ]
    model_index: dict[str, dict] = {}
    for k in track_keys:
        for row in boards[k]["rows"]:
            name = row["model"]
            if name not in model_index:
                model_index[name] = {
                    "model": name,
                    "kind": row["kind"],
                    "type": row["type"],
                    "provider": row["provider"],
                    "openWeights": row["openWeights"],
                    "scores": {},
                    "arms": {},
                }
            model_index[name]["scores"][k] = round(float(row["score"]), 4)
            model_index[name]["arms"][k] = row["input"]

    overview_rows = []
    for entry in model_index.values():
        vals = list(entry["scores"].values())
        entry["coverage"] = len(vals)
        entry["macroMean"] = round(math.fsum(vals) / len(vals), 4) if vals else None
        overview_rows.append(entry)
    overview_rows.sort(key=lambda r: (r["coverage"], r["macroMean"] or -999.0), reverse=True)

    overview = {
        "schema": "mutabench-overview-v1",
        "tracks": track_meta,
        "rows": overview_rows,
    }
    return boards, overview


def verify_boards(boards: dict, overview: dict) -> dict:
    assert boards, "Empty boards"
    for k, b in boards.items():
        assert b.get("rows"), f"No rows in {k}"
        for r in b["rows"]:
            assert math.isfinite(float(r["score"])), f"Non-finite score in {k}: {r}"
    assert len(overview["tracks"]) == 8
    assert len(overview["rows"]) >= 5
    return {"status": "PASS", "boards": len(boards), "overview_models": len(overview["rows"])}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify", action="store_true", help="Verify generated data without writing files")
    args = parser.parse_args()
    boards, overview = build_leaderboards()
    report = verify_boards(boards, overview)
    if args.verify:
        print(json.dumps(report))
        return
    header = "// Generated from audited MutaBench paper figure_packets and metrics.\n"
    content = (
        header
        + "window.MUTABENCH_LEADERBOARDS = "
        + json.dumps(boards, ensure_ascii=False, indent=2, allow_nan=False)
        + ";\nwindow.MUTABENCH_OVERVIEW = "
        + json.dumps(overview, ensure_ascii=False, indent=2, allow_nan=False)
        + ";\nwindow.EVAGENT_LEADERBOARDS = window.MUTABENCH_LEADERBOARDS;\n"
    )
    LEADERBOARDS_JS.write_text(content, encoding="utf-8")
    print(json.dumps({**report, "written": str(LEADERBOARDS_JS)}))


if __name__ == "__main__":
    main()
