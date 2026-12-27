"""Pinecone adapter for authenticated conversation memory references."""

import logging
from functools import lru_cache

from django.conf import settings

from dashboard.models import ConversationMessage
from dashboard.services.embeddings import encode_query

logger = logging.getLogger(__name__)


def pinecone_is_configured():
    return bool(
        settings.PINECONE_MEMORY_ENABLED
        and settings.PINECONE_API_KEY
        and settings.PINECONE_INDEX
    )


def store_message_memory(message_id):
    """Upsert a message vector with Neon IDs only, leaving message text in Neon."""
    if not pinecone_is_configured():
        return False

    message = (
        ConversationMessage.objects.select_related('conversation')
        .filter(pk=message_id, conversation__customer__isnull=False)
        .first()
    )
    if message is None:
        return False

    vector = encode_query(message.content)
    if vector is None:
        logger.warning('Pinecone memory is enabled but policy embedding is disabled.')
        return False

    namespace = f'customer-{message.conversation.customer_id}'
    index = _pinecone_index()
    index.upsert(
        namespace=namespace,
        vectors=[{
            'id': f'conversation:{message.conversation.session_id}:message:{message.pk}',
            'values': vector,
            'metadata': {
                'conversation_id': str(message.conversation.session_id),
                'message_id': str(message.pk),
                'role': message.role,
                'created_at': message.created_at.isoformat(),
            },
        }],
    )
    return True


def find_related_message_ids(*, user_id, query, limit=5):
    """Return authorized Neon message IDs ranked by Pinecone similarity."""
    if not pinecone_is_configured():
        return []
    vector = encode_query(query)
    if vector is None:
        return []
    response = _pinecone_index().query(
        namespace=f'customer-{user_id}',
        vector=vector,
        top_k=max(1, min(int(limit), 20)),
        include_metadata=True,
    )
    return [
        int(match['metadata']['message_id'])
        for match in response.get('matches', [])
        if str(match.get('metadata', {}).get('message_id', '')).isdigit()
    ]


def related_memory_text(*, user_id, query, exclude_conversation_id=None, limit=5):
    """Load Pinecone-ranked messages from Neon after rechecking customer ownership."""
    message_ids = find_related_message_ids(user_id=user_id, query=query, limit=limit)
    if not message_ids:
        return ''

    messages = ConversationMessage.objects.filter(
        pk__in=message_ids,
        conversation__customer_id=user_id,
    ).select_related('conversation')
    if exclude_conversation_id:
        messages = messages.exclude(conversation__session_id=exclude_conversation_id)
    message_by_id = {message.pk: message for message in messages}
    ordered_messages = [message_by_id[pk] for pk in message_ids if pk in message_by_id]
    return '\n'.join(
        f'{message.role.lower()}: {message.content}'
        for message in ordered_messages
    )


@lru_cache(maxsize=1)
def _pinecone_index():
    from pinecone import Pinecone

    client = Pinecone(api_key=settings.PINECONE_API_KEY)
    return client.Index(settings.PINECONE_INDEX)
