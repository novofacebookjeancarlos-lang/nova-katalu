#!/usr/bin/env python3
"""PR 336: classify reviewed, intentional legacy-scene changes without raising a pixel threshold.
Both original reports remain intact. All 60 images must also pass the original
pixel comparator against the immutable, previously captured reconstructed panel.
Any unexpected legacy failure, missing image, dimension change, or failed new-reference
comparison is still a blocking failure. This is not a general exception mechanism.
"""
import argparse
import json
import re
from pathlib import Path

TOLERANCE = {"maxRgbChannelDelta": 24, "defaultChangedFraction": 0.12}
REVIEWED_REFERENCE = "f3c4ece148ab0aa368324ae3ce5e48ef384f6f68"
HISTORICAL_BASE = "ee077ba7560df471c2734cf214df4dfc05b74b33"
PR_BASE = "9f4a9678ec035ead014461c31081f59a27574c92"
SCENE = re.compile(r"^(catalog|storefront)-[a-z-]+-(375|768|1280)\.png$")
PIXEL_FAILURE = re.compile(r"^([^:]+): mudança [0-9.]+% > tolerância [0-9.]+%$")

def evaluate(manifest, historical, pr_base, reference, reference_sha, historical_sha, pr_base_sha):
    if manifest.get("version") != 1 or manifest.get("pr") != 336:
        raise ValueError("Manifesto não corresponde à migração 336")
    if not (manifest.get("referenceSha") == reference_sha == REVIEWED_REFERENCE
            and manifest.get("historicalBaseSha") == historical_sha == HISTORICAL_BASE
            and manifest.get("prBaseSha") == pr_base_sha == PR_BASE):
        raise ValueError("Referência ou baseline divergente do SHA revisado")
    scenes = manifest.get("scenes", [])
    reviewed = {item["file"]: item["reason"] for item in scenes}
    if len(reviewed) != len(scenes) or len(reviewed) != 33:
        raise ValueError("Inventário exato das 33 cenas revisadas obrigatório")
    if any(not SCENE.fullmatch(name) or len(reason) < 35 for name, reason in reviewed.items()):
        raise ValueError("Cena ou justificativa inválida")
    def entries(report):
        if report.get("tolerance") != TOLERANCE or report.get("beforeFiles") != 60 or report.get("afterFiles") != 60:
            raise ValueError("Matriz ou tolerância original divergente")
        rows = report.get("files", [])
        data = {row["file"]: row for row in rows}
        if len(rows) != 60 or len(data) != 60 or not reviewed.keys() <= data.keys():
            raise ValueError("Matriz de imagens incompleta")
        for row in rows:
            if not SCENE.fullmatch(row["file"]) or row.get("before") != row.get("after") or not isinstance(row.get("changedFraction"), (int, float)) or not 0 <= row["changedFraction"] <= 1:
                raise ValueError("Dimensão, arquivo ou métrica inválida: " + row["file"])
        return data
    old = entries(historical)
    base = entries(pr_base)
    new = entries(reference)
    if old.keys() != base.keys() or old.keys() != new.keys():
        raise ValueError("As três matrizes não cobrem as mesmas cenas")
    if reference.get("failures") or any(row["changedFraction"] > 0.12 for row in new.values()):
        raise ValueError("Regressão em relação à referência reconstruída")
    accepted = {}
    for label, report, data in (("F04", historical, old), ("PR-base", pr_base, base)):
        classified = []
        for failure in report["failures"]:
            match = PIXEL_FAILURE.fullmatch(failure)
            if not match or match[1] not in reviewed:
                raise ValueError("Falha histórica não revisada: " + failure)
            name = match[1]
            classified.append({"file": name, "originalFailure": failure, "historicalFraction": data[name]["changedFraction"], "referenceFraction": new[name]["changedFraction"], "reason": reviewed[name]})
        accepted[label] = classified
    return {"verdict": "accepted-reference-migration", "referenceSha": reference_sha,
            "strictReferenceImages": 60, "newThresholdExceptions": 0,
            "originalReportsPreserved": True, "historicalDifferences": accepted}

def main():
    p = argparse.ArgumentParser()
    p.add_argument("directory", type=Path)
    p.add_argument("--manifest", type=Path, default=Path("config/merchant-visual-reference-336.json"))
    args = p.parse_args()
    directory = args.directory
    def load(name):
        return json.loads((directory / name).read_text())
    result = evaluate(json.loads(args.manifest.read_text()), load("pixel-merchant.json"),
                      load("pixel-merchant-pr.json"), load("pixel-merchant-reference.json"),
                      (directory / "merchant-reviewed-sha.txt").read_text().strip(),
                      (directory / "merchant-baseline-sha.txt").read_text().strip(),
                      (directory / "merchant-pr-baseline-sha.txt").read_text().strip())
    (directory / "merchant-reference-classification.json").write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n")
    print("Referência reconstruída: 60/60; histórico preservado:", {key: len(value) for key, value in result["historicalDifferences"].items()})

if __name__ == "__main__":
    main()
