import copy
import importlib.util
import json
import unittest
from pathlib import Path

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("migration", root / "scripts/check-merchant-reference-migration.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class ReferenceMigrationTest(unittest.TestCase):
    def setUp(self):
        self.manifest = json.loads((root / "config/merchant-visual-reference-336.json").read_text())
        self.reviewed = {x["file"] for x in self.manifest["scenes"]}
        self.other = [f"catalog-extra-{n}-375.png" for n in range(27)]
        # Use valid scene names from the actual 60-image contract, including unaffected ones.
        names = set(self.reviewed)
        for mode in ("catalog", "storefront"):
            for width in (375, 768, 1280):
                for section in ("produtos", "categorias", "estoque", "pedidos", "clientes", "faturamento", "configuracao", "pedido-itens", "fontes", "colunas"):
                    names.add(f"{mode}-{section}-{width}.png")
        self.assertEqual(len(names), 60)
        self.report = {"tolerance": module.TOLERANCE, "beforeFiles": 60, "afterFiles": 60,
                       "files": [{"file": n, "before": [int(n.split("-")[-1][:-4]), 1000], "after": [int(n.split("-")[-1][:-4]), 1000], "changedFraction": 0.0} for n in sorted(names)], "failures": []}
        self.old = copy.deepcopy(self.report)
        self.base = copy.deepcopy(self.report)
        self.name = sorted(self.reviewed)[0]
        self.old["failures"].append(self.name + ": mudança 18.00% > tolerância 12.00%")
        next(r for r in self.old["files"] if r["file"] == self.name)["changedFraction"] = 0.18
    def check(self, ref=None, sha=module.REVIEWED_REFERENCE):
        return module.evaluate(self.manifest, self.old, self.base, ref or self.report, sha, module.HISTORICAL_BASE, module.PR_BASE)
    def test_reviewed_scene_and_strict_reference(self):
        self.assertEqual(self.check()["strictReferenceImages"], 60)
    def test_unreviewed_historical_failure(self):
        name = next(x["file"] for x in self.old["files"] if x["file"] not in self.reviewed)
        self.old["failures"] = [name + ": mudança 20.00% > tolerância 12.00%"]
        with self.assertRaises(ValueError): self.check()
    def test_new_reference_failure_even_for_reviewed_scene(self):
        self.report["failures"] = [self.name + ": mudança 13.00% > tolerância 12.00%"]
        with self.assertRaises(ValueError): self.check()
    def test_missing_image(self):
        self.old["files"].pop()
        with self.assertRaises(ValueError): self.check()
    def test_dimension_change(self):
        self.old["files"][0]["after"][1] += 1
        with self.assertRaises(ValueError): self.check()
    def test_wrong_reference(self):
        with self.assertRaises(ValueError): self.check(sha="0"*40)
    def test_no_tolerance_expansion(self):
        self.report["tolerance"] = {**module.TOLERANCE, "defaultChangedFraction": 0.99}
        with self.assertRaises(ValueError): self.check()

if __name__ == "__main__":
    unittest.main()
