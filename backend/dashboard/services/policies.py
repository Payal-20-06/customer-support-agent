import logging
import math
import re
from functools import lru_cache

from django.conf import settings
from django.db import connection
from dashboard.models import StorePolicy
from dashboard.services.embeddings import encode_query

logger = logging.getLogger(__name__)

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


def retrieve_policies(query, limit=3, tenant_id=None):
    query_terms = _terms(query)
    if not query_terms:
        return []

    query_vector = _encode_query(query)
    vector_scores = _pgvector_scores(query_vector, limit * 20, tenant_id=tenant_id) if query_vector else {}
    candidates = []
    policies = StorePolicy.objects.filter(active=True).prefetch_related('chunks')
    if tenant_id is None:
        policies = policies.filter(tenant__isnull=True)
    else:
        policies = policies.filter(tenant_id=tenant_id)
    for policy in policies:
        chunks = list(policy.chunks.all())
        policy_candidates = [
            (chunk.pk, chunk.ordinal, chunk.content, chunk.embedding)
            for chunk in chunks
        ] or [(None, None, policy.content, None)]
        for chunk_id, ordinal, content, embedding in policy_candidates:
            document_terms = _terms(f'{policy.title} {policy.category} {content}')
            overlap = query_terms & document_terms
            lexical = len(overlap) / len(query_terms)
            semantic = (
                vector_scores.get(chunk_id, 0.0)
                if chunks and connection.vendor == 'postgresql'
                else _cosine(query_vector, embedding) if query_vector and embedding else 0.0
            )
            relevance = max(lexical, semantic) if not semantic else 0.55 * semantic + 0.45 * lexical
            if relevance >= 0.2:
                candidates.append({
                    'policy': policy,
                    'chunk_id': chunk_id,
                    'ordinal': ordinal,
                    'content': content,
                    'lexical': lexical,
                    'semantic': semantic,
                    'score': relevance,
                })

    lexical_order = sorted(candidates, key=lambda item: (-item['lexical'], item['policy'].title.lower()))
    lexical_ranks = {
        (item['policy'].pk, item['chunk_id']): rank
        for rank, item in enumerate(lexical_order, start=1)
        if item['lexical'] > 0
    }
    if query_vector and connection.vendor != 'postgresql':
        semantic_order = sorted(candidates, key=lambda item: (-item['semantic'], item['policy'].title.lower()))
        semantic_ranks = {
            (item['policy'].pk, item['chunk_id']): rank
            for rank, item in enumerate(semantic_order, start=1)
            if item['semantic'] > 0
        }
    else:
        semantic_ranks = {
            chunk_id: rank
            for rank, (chunk_id, _score) in enumerate(
                sorted(vector_scores.items(), key=lambda pair: -pair[1]), start=1
            )
        }

    best_by_policy = {}
    for item in candidates:
        key = (item['policy'].pk, item['chunk_id'])
        semantic_rank = (
            semantic_ranks.get(item['chunk_id'])
            if connection.vendor == 'postgresql'
            else semantic_ranks.get(key)
        )
        reciprocal_rank = sum(
            1 / (60 + rank)
            for rank in (lexical_ranks.get(key), semantic_rank)
            if rank is not None
        )
        item['rank_score'] = reciprocal_rank
        current = best_by_policy.get(item['policy'].pk)
        if current is None or (reciprocal_rank, item['score']) > (current['rank_score'], current['score']):
            best_by_policy[item['policy'].pk] = item

    matches = sorted(
        best_by_policy.values(),
        key=lambda item: (-item['rank_score'], -item['score'], item['policy'].title.lower()),
    )
    results = [
        {
            'title': item['policy'].title,
            'category': item['policy'].category,
            'content': item['content'],
            'source_id': (
                f"policy:{item['policy'].pk}:chunk:{item['ordinal']}"
                if item['ordinal'] is not None
                else f"policy:{item['policy'].pk}:body"
            ),
            'score': round(item['score'], 3),
        }
        for item in matches[:limit * 5]
    ]
    return rerank_policy_candidates(query, results, limit)


def _encode_query(query):
    return encode_query(query)


def _pgvector_scores(query_vector, limit, tenant_id=None):
    if connection.vendor != 'postgresql':
        return {}
    from pgvector import Vector

    vector = str(Vector(query_vector))
    tenant_clause = 'AND policy.tenant_id = %s' if tenant_id is not None else 'AND policy.tenant_id IS NULL'
    params = [vector, tenant_id, vector, limit] if tenant_id is not None else [vector, vector, limit]
    with connection.cursor() as cursor:
        cursor.execute(
            f"""
            SELECT chunk.id,
                   1 - ((chunk.embedding::text)::vector <=> %s::vector) AS similarity
            FROM dashboard_policychunk AS chunk
            INNER JOIN dashboard_storepolicy AS policy ON policy.id = chunk.policy_id
            WHERE policy.active = TRUE AND chunk.embedding IS NOT NULL {tenant_clause}
            ORDER BY (chunk.embedding::text)::vector <=> %s::vector
            LIMIT %s
            """,
            params,
        )
        return {chunk_id: max(0.0, float(score)) for chunk_id, score in cursor.fetchall()}


def _cosine(left, right):
    if not left or not right or len(left) != len(right):
        return 0.0
    dot = sum(a * b for a, b in zip(left, right))
    left_norm = math.sqrt(sum(value * value for value in left))
    right_norm = math.sqrt(sum(value * value for value in right))
    return dot / (left_norm * right_norm) if left_norm and right_norm else 0.0


def verify_claim_support(answer, cited_chunks, min_overlap=0.25):
    """Check that key terms in the answer are grounded in the cited policy chunks."""
    answer_terms = set(_terms(answer or ''))
    if not answer_terms:
        return True, 1.0
    source_text = ' '.join(
        getattr(chunk, 'content', '') or (chunk.get('content', '') if isinstance(chunk, dict) else '')
        for chunk in (cited_chunks or [])
    )
    source_terms = set(_terms(source_text))
    if not source_terms:
        return False, 0.0
    overlap = len(answer_terms & source_terms) / len(answer_terms)
    return overlap >= min_overlap, round(overlap, 3)


def rerank_policy_candidates(query, candidates, limit):
    if not settings.POLICY_RERANK_ENABLED or len(candidates) < 2:
        return candidates[:limit]
    if not settings.PINECONE_API_KEY:
        logger.warning('Policy reranking is enabled without a Pinecone API key.')
        return candidates[:limit]

    documents = [
        {'text': f"{item['title']}\n{item['category']}\n{item['content']}"}
        for item in candidates
    ]
    try:
        response = _pinecone_client().inference.rerank(
            model=settings.POLICY_RERANK_MODEL,
            query=query,
            documents=documents,
            top_n=min(limit, len(documents)),
            rank_fields=['text'],
            return_documents=False,
        )
        reranked = []
        for result in response.data:
            index = result.index if hasattr(result, 'index') else result['index']
            if isinstance(index, int) and 0 <= index < len(candidates):
                reranked.append(candidates[index])
        return reranked or candidates[:limit]
    except Exception:
        logger.exception('Pinecone policy reranking failed. Using reciprocal-rank results.')
        return candidates[:limit]


@lru_cache(maxsize=1)
def _pinecone_client():
    from pinecone import Pinecone

    return Pinecone(api_key=settings.PINECONE_API_KEY)
