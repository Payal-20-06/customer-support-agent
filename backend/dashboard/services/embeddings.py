"""Provider adapters for policy document and query embeddings."""

from functools import lru_cache

from django.conf import settings


def encode_texts(texts):
    """Return normalized vectors for a list of texts or None when disabled."""
    provider = settings.POLICY_EMBEDDING_PROVIDER
    if provider == 'none':
        return None
    if provider == 'sentence-transformers':
        vectors = _sentence_transformer().encode(texts, normalize_embeddings=True)
        return [vector.tolist() for vector in vectors]
    raise ValueError(
        'POLICY_EMBEDDING_PROVIDER must be "none" or "sentence-transformers".'
    )


def encode_query(text):
    vectors = encode_texts([text])
    return vectors[0] if vectors else None


@lru_cache(maxsize=1)
def _sentence_transformer():
    if not settings.POLICY_EMBEDDING_MODEL:
        raise ValueError(
            'POLICY_EMBEDDING_MODEL is required for sentence-transformers embeddings.'
        )
    from sentence_transformers import SentenceTransformer

    return SentenceTransformer(settings.POLICY_EMBEDDING_MODEL)
