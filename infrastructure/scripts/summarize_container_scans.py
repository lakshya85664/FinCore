
import json
from collections import Counter
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
REPORT_DIR = ROOT / "evidence" / "container-security"

BASELINE = {
    "api": 50,
    "analytics": 65,
    "web": 50,
}


def main():
    total_before = 0
    total_after = 0
    total_critical = 0
    total_high = 0
    missing_reports = 0

    print("=" * 70)
    print("FINCORE CONTAINER SECURITY REMEDIATION")
    print("=" * 70)

    for service, baseline in BASELINE.items():
        path = REPORT_DIR / f"{service}_hardened.json"

        if not path.exists():
            print(f"\n{service.upper()}: REPORT MISSING")
            missing_reports += 1
            continue

        report = json.loads(path.read_text(encoding="utf-8-sig"))

        if "Results" not in report:
            raise ValueError(f"Invalid Trivy report: {path}")

        vulnerabilities = [
            vulnerability
            for result in report.get("Results", [])
            for vulnerability in result.get("Vulnerabilities", [])
            if vulnerability.get("Severity") in {"HIGH", "CRITICAL"}
        ]

        counts = Counter(
            item["Severity"] for item in vulnerabilities
        )

        packages = Counter(
            item["PkgName"] for item in vulnerabilities
        )

        current = len(vulnerabilities)
        reduction = baseline - current

        total_before += baseline
        total_after += current
        total_high += counts["HIGH"]
        total_critical += counts["CRITICAL"]

        print(f"\n{service.upper()} IMAGE")
        print("-" * 70)
        print(f"Baseline: {baseline}")
        print(f"Remaining: {current}")
        print(f"Net reduction: {reduction}")
        print(f"HIGH: {counts['HIGH']}")
        print(f"CRITICAL: {counts['CRITICAL']}")
        print(f"Gate: {'PASS' if current == 0 else 'FAIL'}")

        print("\nAffected packages:")

        for package, count in packages.most_common():
            print(f"  {package}: {count}")

        print("\nRemaining findings:")

        for item in vulnerabilities:
            print(
                f"  {item.get('VulnerabilityID')} | "
                f"{item.get('Severity')} | "
                f"{item.get('PkgName')} | "
                f"Installed: {item.get('InstalledVersion')} | "
                f"Fixed: {item.get('FixedVersion') or 'Unavailable'} | "
                f"Status: {item.get('Status', 'unknown')}"
            )

    print("\n" + "=" * 70)
    print("COMBINED RESULTS")
    print("=" * 70)
    print(f"Reports missing: {missing_reports}")
    print(f"Baseline occurrences: {total_before}")
    print(f"Remaining occurrences: {total_after}")
    print(f"HIGH: {total_high}")
    print(f"CRITICAL: {total_critical}")

    if total_before:
        reduction = (
            (total_before - total_after) / total_before
        ) * 100

        print(f"Net reduction: {reduction:.2f}%")

    passed = missing_reports == 0 and total_after == 0

    print(f"Overall gate: {'PASS' if passed else 'FAIL'}")

    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
