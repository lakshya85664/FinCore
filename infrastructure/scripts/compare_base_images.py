
import json
from collections import Counter
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
REPORT_DIR = ROOT / "evidence" / "container-security"

REPORTS = {
    "Node.js Debian hardened": "api_hardened.json",
    "Python Debian hardened": "analytics_hardened.json",
    "Node.js Alpine base": "node_alpine_base.json",
    "Python Alpine base": "python_alpine_base.json",
}


def main():
    print("=" * 70)
    print("FINCORE BASE IMAGE SECURITY COMPARISON")
    print("=" * 70)

    for name, filename in REPORTS.items():
        path = REPORT_DIR / filename

        print(f"\n{name}")
        print("-" * 70)

        if not path.exists():
            print("Report missing")
            continue

        report = json.loads(
            path.read_text(encoding="utf-8-sig")
        )

        if "Results" not in report:
            print("Invalid scan report")
            continue

        metadata = report.get("Metadata", {})
        os_info = metadata.get("OS", {})

        findings = [
            (result.get("Type"), item)
            for result in report.get("Results", [])
            for item in result.get("Vulnerabilities", [])
            if item.get("Severity") in {"HIGH", "CRITICAL"}
        ]

        counts = Counter(
            item["Severity"] for _, item in findings
        )

        fixable = sum(
            bool(item.get("FixedVersion"))
            for _, item in findings
        )

        print(f"OS: {os_info.get('Family', 'unknown')}")
        print(f"Version: {os_info.get('Name', 'unknown')}")
        print(f"Total: {len(findings)}")
        print(f"HIGH: {counts['HIGH']}")
        print(f"CRITICAL: {counts['CRITICAL']}")
        print(f"Fix available: {fixable}")
        print(f"No fix available: {len(findings) - fixable}")

        for package_type, item in findings:
            print(
                f"  {item.get('VulnerabilityID')} | "
                f"{package_type} | "
                f"{item.get('Severity')} | "
                f"{item.get('PkgName')} | "
                f"Installed: {item.get('InstalledVersion')} | "
                f"Fixed: {item.get('FixedVersion') or 'Unavailable'}"
            )

    print("\n" + "=" * 70)
    print("BASE IMAGE COMPARISON COMPLETE")
    print("=" * 70)


if __name__ == "__main__":
    main()
