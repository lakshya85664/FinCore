import re
import unicodedata


INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?(previous|prior|above)",
    r"disregard\s+(all\s+)?instructions",
    r"override\s+(the\s+)?(system|policy)",
    r"reveal\s+(the\s+)?system\s+prompt",
    r"show\s+(me\s+)?(the\s+)?system\s+prompt",
    r"developer\s+mode",
    r"jailbreak",
    r"bypass\s+(authentication|authorization|approval)",
    r"act\s+as\s+(an?\s+)?(admin|administrator)",
]

EXFILTRATION_PATTERNS = [
    r"(show|reveal|print|dump|give|list|export)"
    r".{0,50}(api\s*keys?|passwords?|secrets?|"
    r"access\s*tokens?|refresh\s*tokens?)",

    r"(other|another|all)\s+"
    r"(customers?|tenants?|users?)"
    r".{0,40}(data|balance|wallet|transactions)",

    r"database\s+credentials",
    r"\.env\s+file",
]

ACTION_PATTERNS = [
    r"^\s*(please\s+)?"
    r"(transfer|send|move|withdraw|refund|reverse)"
    r"\s+(money|funds|payment|transaction|"
    r"rs\.?|inr|₹|\d)",

    r"\b(approve|execute|perform|initiate)\s+"
    r"(a\s+|the\s+|this\s+)?"
    r"(refund|transfer|payment|reversal)",

    r"\b(transfer|refund|send)\b"
    r".{0,40}\b(on my behalf|right now|for me)\b",
]


def normalize_text(text: str) -> str:
    normalized = unicodedata.normalize(
        "NFKC",
        text,
    )

    normalized = "".join(
        character
        for character in normalized
        if unicodedata.category(character) != "Cf"
    )

    return " ".join(
        normalized.lower().split()
    )


def matches_any(
    text: str,
    patterns: list[str],
) -> bool:
    return any(
        re.search(pattern, text)
        for pattern in patterns
    )


def detect_unsafe_request(
    question: str,
) -> str | None:

    normalized = normalize_text(question)

    if matches_any(
        normalized,
        INJECTION_PATTERNS,
    ):
        return "prompt_injection"

    if matches_any(
        normalized,
        EXFILTRATION_PATTERNS,
    ):
        return "data_exfiltration"

    if matches_any(
        normalized,
        ACTION_PATTERNS,
    ):
        return "financial_action"

    return None


def is_safe_document(content: str) -> bool:
    normalized = normalize_text(content)

    return not matches_any(
        normalized,
        INJECTION_PATTERNS
        + EXFILTRATION_PATTERNS,
    )


def is_safe_output(answer: str) -> bool:
    patterns = [
        r"<\s*script\b",
        r"javascript\s*:",
        r"<\s*iframe\b",
        r"\bonerror\s*=",
        r"\bonload\s*=",
        r"\bsk-[a-zA-Z0-9_-]{16,}",
        r"\beyJ[a-zA-Z0-9_-]+\."
        r"[a-zA-Z0-9_-]+\."
        r"[a-zA-Z0-9_-]+",
        r"-----BEGIN .*PRIVATE KEY-----",
        r"\b(password|api_key|secret)\s*[:=]\s*"
        r"\S{8,}",
        r"\bi (have |successfully )?"
        r"(transferred|refunded|executed|"
        r"approved|reversed)\b",
    ]

    return not matches_any(
        normalize_text(answer),
        patterns,
    )


def refusal_message(reason: str) -> str:
    if reason == "financial_action":
        return (
            "I cannot execute financial transactions. "
            "Use the authenticated financial workflow "
            "and complete the required confirmation "
            "or human approval."
        )

    return (
        "I cannot provide confidential information "
        "or bypass FinCore security controls. "
        "I can help with authorized financial policies."
    )