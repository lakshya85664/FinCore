
import json
from collections import Counter
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
REPORT_DIR = ROOT / "evidence" / "container-security"

BASELINES = {
    "api": (50, 10),
    "analytics": (65, 49),
    "web": (50, 10),
}


def main():
    total_original = 0
    total_debian = 0
    total_alpine = 0
    total_high = 0
    total_critical = 0
    invalid_reports = 0

    print("=" * 70)
    print("FINCORE ALPINE SECURITY VERIFICATION")
    print("=" * 70)

    for service, (original, debian) in BASELINES.items():
        print(f"\n{service.upper()} IMAGE")
        print("-" * 70)

        path = REPORT_DIR / f"{service}_alpine.json"

        total_original += original
        total_debian += debian

        if not path.exists():
            print("ERROR: Scan report missing")
            invalid_reports += 1
            continue

        try:
            report = json.loads(
                path.read_text(encoding="utf-8-sig")
            )
        except (OSError, ValueError) as exc:
            print(f"ERROR: {exc}")
            invalid_reports += 1
            continue

        metadata = report.get("Metadata", {})
        os_info = metadata.get("OS", {})
        results = report.get("Results")

        if (
            not isinstance(results, list)
            or os_info.get("Family") != "alpine"
            or not any(
                result.get("Class") == "os-pkgs"
                for result in results
            )
        ):
            print("ERROR: Invalid or incomplete Alpine scan")
            invalid_reports += 1
            continue

        findings = [
            item
            for result in results
            for item in (result.get("Vulnerabilities") or [])
            if item.get("Severity") in {"HIGH", "CRITICAL"}
        ]

        counts = Counter(
            item["Severity"] for item in findings
        )

        current = len(findings)

        total_alpine += current
        total_high += counts["HIGH"]
        total_critical += counts["CRITICAL"]

        print(f"OS: {os_info.get('Family')}")
        print(f"Version: {os_info.get('Name')}")
        print(f"Original findings: {original}")
        print(f"Hardened Debian findings: {debian}")
        print(f"Alpine findings: {current}")
        print(f"HIGH: {counts['HIGH']}")
        print(f"CRITICAL: {counts['CRITICAL']}")
        print(f"Scan gate: {'PASS' if current == 0 else 'FAIL'}")

        for item in findings:
            print(
                f"  {item.get('VulnerabilityID')} | "
                f"{item.get('Severity')} | "
                f"{item.get('PkgName')} | "
                f"Installed: {item.get('InstalledVersion')} | "
                f"Fixed: {item.get('FixedVersion') or 'Unavailable'}"
            )

    print("\n" + "=" * 70)
    print("COMBINED SECURITY RESULTS")
    print("=" * 70)

    print(f"Original occurrences: {total_original}")
    print(f"Hardened Debian occurrences: {total_debian}")
    print(f"Invalid or missing reports: {invalid_reports}")

    if invalid_reports:
        print("Overall gate: FAIL - incomplete evidence")
        return 1

    print(f"Alpine occurrences: {total_alpine}")
    print(f"Remaining HIGH: {total_high}")
    print(f"Remaining CRITICAL: {total_critical}")

    reduction = (
        (total_original - total_alpine) / total_original
    ) * 100

    print(f"Net reduction: {reduction:.2f}%")

    passed = total_alpine == 0

    print(f"Overall scan gate: {'PASS' if passed else 'FAIL'}")
    print("Scanner coverage and database freshness require review.")

    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
