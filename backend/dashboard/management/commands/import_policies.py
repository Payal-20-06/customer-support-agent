from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.core.files.storage import FileSystemStorage
from django.core.files import File
from django.conf import settings

from dashboard.models import StorePolicy
from dashboard.tasks import preprocess_policy_pdf


class Command(BaseCommand):
    help = 'Import a policy PDF as a searchable store policy.'

    def add_arguments(self, parser):
        parser.add_argument('pdf_path', type=Path)
        parser.add_argument('--title')
        parser.add_argument('--category', default='General')

    def handle(self, *args, **options):
        path = options['pdf_path']
        if not path.is_file() or path.suffix.lower() != '.pdf':
            raise CommandError('Provide the path to an existing PDF file.')
        title = options['title'] or path.stem.replace('_', ' ').replace('-', ' ').title()
        storage = FileSystemStorage(location=settings.POLICY_UPLOAD_DIR)
        with path.open('rb') as pdf:
            stored_name = storage.save(path.name, File(pdf, name=path.name))
        policy = StorePolicy.objects.create(
            title=title,
            category=options['category'],
            source_name=path.name,
            content='',
            active=False,
            processing_status=StorePolicy.ProcessingStatus.PENDING,
        )
        try:
            task = preprocess_policy_pdf.delay(policy.pk, str(storage.path(stored_name)))
        except Exception as error:
            storage.delete(stored_name)
            policy.processing_status = StorePolicy.ProcessingStatus.FAILED
            policy.processing_error = 'Could not enqueue preprocessing. Check Redis and the Celery worker.'
            policy.save(update_fields=['processing_status', 'processing_error', 'updated_at'])
            raise CommandError(policy.processing_error) from error
        self.stdout.write(self.style.SUCCESS(
            f'Queued policy {policy.pk} ({policy.title}) for preprocessing; task {task.id}.'
        ))
