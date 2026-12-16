import hashlib


def normalize_content(content: str) -> str:
    return " ".join(content.split())


def calculate_content_hash(content: str) -> str:
    normalized = normalize_content(content)

    return hashlib.sha256(
        normalized.encode("utf-8")
    ).hexdigest()


def chunk_document(
    content: str,
    chunk_size: int = 100,
    overlap: int = 20,
) -> list[str]:
    if chunk_size <= 0:
        raise ValueError(
            "Chunk size must be positive"
        )

    if overlap < 0 or overlap >= chunk_size:
        raise ValueError(
            "Overlap must be smaller than chunk size"
        )

    normalized = normalize_content(content)

    if not normalized:
        raise ValueError(
            "Document content cannot be empty"
        )

    words = normalized.split()

    chunks = []
    start = 0

    while start < len(words):
        end = min(
            start + chunk_size,
            len(words),
        )

        chunk = " ".join(words[start:end])

        chunks.append(chunk)

        if end == len(words):
            break

        start = end - overlap

    return chunks