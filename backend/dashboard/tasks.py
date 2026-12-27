import logging
import re
from pathlib import Path

from celery import shared_task
from django.conf import settings
from django.db import transaction
from pypdf import PdfReader

from dashboard.models import PolicyChunk, StorePolicy
from dashboard.services.embeddings import encode_texts

logger = logging.getLogger(__name__)
CHUNK_SIZE = 1200
CHUNK_OVERLAP = 160


def split_policy_text(text):
    cleaned = re.sub(r'[ \t]+', ' ', text)
    paragraphs = [part.strip() for part in re.split(r'\n\s*\n', cleaned) if part.strip()]
    chunks = []
    current = ''
    for paragraph in paragraphs:
        while len(paragraph) > CHUNK_SIZE:
            if current:
                chunks.append(current)
                current = ''
            chunks.append(paragraph[:CHUNK_SIZE].strip())
            paragraph = paragraph[CHUNK_SIZE - CHUNK_OVERLAP:]
        candidate = f'{current}\n\n{paragraph}'.strip() if current else paragraph
        if len(candidate) > CHUNK_SIZE and current:
            chunks.append(current)
            overlap = current[-CHUNK_OVERLAP:]
            current = f'{overlap}\n\n{paragraph}'.strip()
        else:
            current = candidate
    if current:
        chunks.append(current)
    return chunks


def _encode_chunks(chunks):
    vectors = encode_texts(chunks)
    if vectors is None:
        return [None] * len(chunks)
    return vectors


@shared_task(bind=True, name='dashboard.preprocess_policy_pdf')
def preprocess_policy_pdf(self, policy_id, pdf_path):
    policy = StorePolicy.objects.get(pk=policy_id)
    policy.processing_status = StorePolicy.ProcessingStatus.PROCESSING
    policy.processing_error = ''
    policy.active = False
    policy.save(update_fields=['processing_status', 'processing_error', 'active', 'updated_at'])

    try:
        path = Path(pdf_path)
        if not path.is_file() or path.suffix.lower() != '.pdf':
            raise ValueError('Policy file is missing or is not a PDF.')
        text = '\n\n'.join(page.extract_text() or '' for page in PdfReader(path).pages).strip()
        if not text:
            raise ValueError('The PDF contains no extractable text.')
        chunks = split_policy_text(text)
        embeddings = _encode_chunks(chunks)
        with transaction.atomic():
            PolicyChunk.objects.filter(policy=policy).delete()
            PolicyChunk.objects.bulk_create([
                PolicyChunk(policy=policy, ordinal=index, content=chunk, embedding=embeddings[index])
                for index, chunk in enumerate(chunks)
            ])
            policy.content = text
            policy.processing_status = StorePolicy.ProcessingStatus.READY
            policy.processing_error = ''
            policy.active = True
            policy.save(update_fields=['content', 'processing_status', 'processing_error', 'active', 'updated_at'])
    except Exception as error:
        logger.exception('Policy preprocessing failed for policy %s', policy_id)
        policy.processing_status = StorePolicy.ProcessingStatus.FAILED
        policy.processing_error = str(error)[:1000]
        policy.active = False
        policy.save(update_fields=['processing_status', 'processing_error', 'active', 'updated_at'])
        raise

    logger.info(
        'Processed policy %s into %s chunks (embeddings=%s)',
        policy_id,
        len(chunks),
        settings.POLICY_EMBEDDING_PROVIDER != 'none',
    )
    return {'policy_id': policy_id, 'chunks': len(chunks), 'status': policy.processing_status}


@shared_task(bind=True, name='dashboard.index_conversation_memory', max_retries=3, default_retry_delay=30)
def index_conversation_memory(self, message_id):
    from dashboard.services.memory import store_message_memory

    try:
        return {'stored': store_message_memory(message_id), 'message_id': message_id}
    except Exception as error:
        logger.warning('Could not index conversation message %s in Pinecone', message_id)
        raise self.retry(exc=error)
