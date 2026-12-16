import hashlib
import re
from collections import Counter

import numpy as np


EMBEDDING_DIMENSIONS = 384
EMBEDDING_VERSION = "mock-hash-v1"


STOP_WORDS = {
    "a", "an", "the", "is", "are",
    "was", "were", "be", "been",
    "of", "to", "in", "on", "at",
    "for", "with", "and", "or",
    "it", "this", "that", "as",
    "by", "from", "can", "how",
    "what", "when", "where", "why",
}


def tokenize(text: str) -> list[str]:
    words = re.findall(
        r"[^\W_]+",
        text.lower(),
        flags=re.UNICODE,
    )

    return [
        word
        for word in words
        if word not in STOP_WORDS
    ]


def generate_embedding(text: str) -> list[float]:
    if not text.strip():
        raise ValueError(
            "Cannot embed empty text"
        )

    tokens = tokenize(text)

    if not tokens:
        raise ValueError(
            "Text contains no meaningful tokens"
        )

    vector = np.zeros(
        EMBEDDING_DIMENSIONS,
        dtype=np.float64,
    )

    counts = Counter(tokens)

    for token, count in counts.items():
        digest = hashlib.sha256(
            token.encode("utf-8")
        ).digest()

        index = (
            int.from_bytes(
                digest[:8],
                byteorder="big",
            )
            % EMBEDDING_DIMENSIONS
        )

        vector[index] += count

    norm = np.linalg.norm(vector)

    if norm == 0:
        raise ValueError(
            "Embedding vector has zero magnitude"
        )

    vector = vector / norm

    return vector.tolist()


def cosine_similarity(
    first: list[float],
    second: list[float],
) -> float:
    if (
        len(first) != EMBEDDING_DIMENSIONS
        or len(second) != EMBEDDING_DIMENSIONS
    ):
        raise ValueError(
            "Invalid embedding dimensions"
        )

    first_vector = np.asarray(first)
    second_vector = np.asarray(second)

    denominator = (
        np.linalg.norm(first_vector)
        * np.linalg.norm(second_vector)
    )

    if denominator == 0:
        return 0.0

    return float(
        np.clip(
            np.dot(first_vector, second_vector)
            / denominator,
            -1.0,
            1.0,
        )
    )


def to_pgvector(vector: list[float]) -> str:
    if len(vector) != EMBEDDING_DIMENSIONS:
        raise ValueError(
            "Invalid pgvector dimensions"
        )

    if not np.isfinite(vector).all():
        raise ValueError(
            "Embedding contains non-finite values"
        )

    return "[" + ",".join(
        f"{value:.10f}"
        for value in vector
    ) + "]"