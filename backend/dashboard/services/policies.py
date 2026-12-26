import re
import math
from functools import lru_cache

from django.conf import settings
from django.db import connection
from dashboard.models import StorePolicy

STOP_WORDS = {
    'a', 'about', 'and', 'are', 'can', 'do', 'does', 'for', 'from', 'how',
    'i', 'in', 'is', 'it', 'me', 'my', 'of', 'our', 'please', 'the', 'to',
    'we', 'what', 'when', 'where', 'which', 'with', 'you', 'your',
}


def _terms(text):
    return {
        term for term in re.findall(r'[a-z0-9]+', text.lower())
        if len(term) > 1 and term not in STOP_WORDS
    }


def retrieve_policies(query, limit=3):
    query_terms = _terms(query)
    if not query_terms:
        return []

    query_vector = _encode_query(query)
    vector_scores = _pgvector_scores(query_vector, limit * 10) if query_vector else {}
    matches = []
    policies = StorePolicy.objects.filter(active=True).prefetch_related('chunks')
    for policy in policies:
        chunks = list(policy.chunks.all())
        candidates = [
            (chunk.pk, chunk.content, chunk.embedding)
            for chunk in chunks
        ] or [(None, policy.content, None)]
        best_score = 0.0
        best_content = ''
        for chunk_id, content, embedding in candidates:
            document_terms = _terms(f'{policy.title} {policy.category} {content}')
            overlap = query_terms & document_terms
            lexical = len(overlap) / len(query_terms)
            semantic = (
                vector_scores.get(chunk_id, 0.0)
                if chunks and connection.vendor == 'postgresql'
                else _cosine(query_vector, embedding) if query_vector and embedding else 0.0
            )
            score = max(lexical, semantic) if not semantic else 0.55 * semantic + 0.45 * lexical
            if score > best_score:
                best_score = score
                best_content = content
        if best_score >= 0.2:
            matches.append((best_score, policy, best_content))

    matches.sort(key=lambda result: (-result[0], result[1].title.lower()))
    return [
        {
            'title': policy.title,
            'category': policy.category,
            'content': content,
            'score': round(score, 3),
        }
        for score, policy, content in matches[:limit]
    ]


def _encode_query(query):
    if not settings.POLICY_EMBEDDING_MODEL:
        return None
    return _embedding_model().encode(query, normalize_embeddings=True).tolist()


@lru_cache(maxsize=1)
def _embedding_model():
    from sentence_transformers import SentenceTransformer
    return SentenceTransformer(settings.POLICY_EMBEDDING_MODEL)


def _pgvector_scores(query_vector, limit):
    if connection.vendor != 'postgresql':
        return {}
    from pgvector import Vector

    vector = str(Vector(query_vector))
    with connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT chunk.id,
                   1 - ((chunk.embedding::text)::vector <=> %s::vector) AS similarity
            FROM dashboard_policychunk AS chunk
            INNER JOIN dashboard_storepolicy AS policy ON policy.id = chunk.policy_id
            WHERE policy.active = TRUE AND chunk.embedding IS NOT NULL
            ORDER BY (chunk.embedding::text)::vector <=> %s::vector
            LIMIT %s
            """,
            [vector, vector, limit],
        )
        return {chunk_id: max(0.0, float(score)) for chunk_id, score in cursor.fetchall()}


def _cosine(left, right):
    if not left or not right or len(left) != len(right):
        return 0.0
    dot = sum(a * b for a, b in zip(left, right))
    left_norm = math.sqrt(sum(value * value for value in left))
    right_norm = math.sqrt(sum(value * value for value in right))
    return dot / (left_norm * right_norm) if left_norm and right_norm else 0.0
