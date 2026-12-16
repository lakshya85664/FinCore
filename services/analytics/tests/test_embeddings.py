import numpy as np
import pytest

from app.services.embeddings import (
    generate_embedding,
    cosine_similarity,
    to_pgvector,
)

from app.services.chunking import (
    chunk_document,
    calculate_content_hash,
)


def test_embedding_dimensions():
    vector = generate_embedding(
        "Financial wallet transfer policy"
    )

    assert len(vector) == 384


def test_embedding_normalized():
    vector = generate_embedding(
        "Financial wallet transfer policy"
    )

    assert np.linalg.norm(vector) == pytest.approx(1)


def test_embedding_deterministic():
    text = "Financial transaction refund"

    assert generate_embedding(text) == generate_embedding(text)


def test_identical_similarity():
    vector = generate_embedding(
        "Wallet transfer"
    )

    assert cosine_similarity(
        vector,
        vector,
    ) == pytest.approx(1)


def test_related_text_similarity():
    query = generate_embedding(
        "wallet transfer"
    )

    related = generate_embedding(
        "wallet transfer beneficiary"
    )

    unrelated = generate_embedding(
        "weather temperature rainfall"
    )

    assert (
        cosine_similarity(query, related)
        > cosine_similarity(query, unrelated)
    )


def test_empty_embedding_rejected():
    with pytest.raises(ValueError):
        generate_embedding("")


def test_stop_words_only_rejected():
    with pytest.raises(ValueError):
        generate_embedding("the and is")


def test_invalid_dimensions():
    with pytest.raises(ValueError):
        cosine_similarity(
            [1, 2],
            [1, 2],
        )


def test_pgvector_serialization():
    vector = generate_embedding(
        "Financial policy"
    )

    result = to_pgvector(vector)

    assert result.startswith("[")
    assert result.endswith("]")
    assert len(result[1:-1].split(",")) == 384


def test_invalid_pgvector_dimensions():
    with pytest.raises(ValueError):
        to_pgvector([1, 2])


def test_nonfinite_pgvector_rejected():
    vector = [0.0] * 384
    vector[0] = float("nan")

    with pytest.raises(ValueError):
        to_pgvector(vector)


def test_short_document():
    chunks = chunk_document(
        "FinCore wallet transfer policy"
    )

    assert len(chunks) == 1


def test_document_overlap():
    text = " ".join(
        f"word{i}"
        for i in range(200)
    )

    chunks = chunk_document(
        text,
        chunk_size=100,
        overlap=20,
    )

    assert len(chunks) == 3

    assert (
        chunks[0].split()[-20:]
        == chunks[1].split()[:20]
    )


def test_empty_document_rejected():
    with pytest.raises(ValueError):
        chunk_document("   ")


def test_invalid_overlap():
    with pytest.raises(ValueError):
        chunk_document(
            "Financial policy",
            chunk_size=10,
            overlap=10,
        )


def test_invalid_chunk_size():
    with pytest.raises(ValueError):
        chunk_document(
            "Financial policy",
            chunk_size=0,
        )


def test_content_hash_normalization():
    first = calculate_content_hash(
        "Wallet transfer policy"
    )

    second = calculate_content_hash(
        "Wallet   transfer\npolicy"
    )

    assert first == second


def test_changed_content_hash():
    first = calculate_content_hash(
        "Wallet transfer policy"
    )

    second = calculate_content_hash(
        "Wallet refund policy"
    )

    assert first != second