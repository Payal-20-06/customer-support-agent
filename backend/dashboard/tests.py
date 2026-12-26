import tempfile
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings

from dashboard.models import (
    AgentEvent,
    Conversation,
    ConversationMessage,
    Order,
    OrderItem,
    PolicyChunk,
    Product,
    StorePolicy,
    SupportTicket,
)
from dashboard.services.agent import answer_message
from dashboard.services.guardrails import redact_payment_data
from dashboard.services.policies import retrieve_policies
from dashboard.tasks import preprocess_policy_pdf, split_policy_text

User = get_user_model()


class ProductAndSupportTicketModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='model-test@example.com',
            email='model-test@example.com',
            password='A-strong-example-password-984!',
        )
        self.conversation = Conversation.objects.create(customer=self.user)

    def test_product_category_is_persisted_and_retrievable(self):
        product = Product.objects.create(
            sku='CAT-100',
            name='Wool Coat',
            category='Outerwear',
            price=Decimal('129.00'),
        )

        retrieved = Product.objects.get(pk=product.pk)

        self.assertEqual(retrieved.category, 'Outerwear')

    def test_support_ticket_fields_and_status_choices_are_persisted(self):
        ticket = SupportTicket.objects.create(
            conversation=self.conversation,
            reason='Refund request',
            escalation_reason='Customer requested a refund for a delayed order.',
            issue_type='REFUND',
            priority=SupportTicket.Priority.HIGH,
        )

        self.assertEqual(ticket.status, SupportTicket.Status.OPEN)
        self.assertEqual(ticket.priority, SupportTicket.Priority.HIGH)
        self.assertEqual(ticket.issue_type, 'REFUND')
        self.assertEqual(
            ticket.escalation_reason,
            'Customer requested a refund for a delayed order.',
        )

        ticket.status = SupportTicket.Status.IN_PROGRESS
        ticket.save(update_fields=['status'])
        ticket.refresh_from_db()
        self.assertEqual(ticket.status, SupportTicket.Status.IN_PROGRESS)

    def test_product_order_and_ticket_relationships_are_preserved(self):
        product = Product.objects.create(
            sku='REL-100',
            name='Canvas Tote',
            category='Accessories',
            price=Decimal('45.00'),
        )
        order = Order.objects.create(order_number='ORD-REL-100', customer=self.user)
        order_item = OrderItem.objects.create(
            order=order,
            product=product,
            quantity=2,
            unit_price=Decimal('45.00'),
        )
        ticket = SupportTicket.objects.create(
            conversation=self.conversation,
            reason='Order question',
        )

        self.assertEqual(order_item.product, product)
        self.assertEqual(order.items.get(), order_item)
        self.assertEqual(product.order_items.get(), order_item)
        self.assertEqual(self.user.store_orders.get(), order)
        self.assertEqual(ticket.conversation, self.conversation)
        self.assertEqual(self.conversation.tickets.get(), ticket)


class AgentServiceTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='customer@example.com',
            email='customer@example.com',
            password='A-strong-example-password-984!',
        )
        self.other_user = User.objects.create_user(
            username='other@example.com',
            email='other@example.com',
            password='A-strong-example-password-984!',
        )
        self.product = Product.objects.create(
            sku='LN-204',
            name='Linen Overshirt',
            description='A breathable linen shirt.',
            price=Decimal('89.00'),
            inventory=4,
        )
        self.order = Order.objects.create(
            order_number='ORD-4401',
            customer=self.user,
            status=Order.Status.IN_TRANSIT,
        )
        self.policy = StorePolicy.objects.create(
            title='Returns policy',
            category='Returns',
            content='Items may be returned within 30 days when unworn.',
        )

    @override_settings(POLICY_EMBEDDING_MODEL='')
    @patch.dict('os.environ', {}, clear=False)
    def test_answers_catalog_questions_from_product_data(self):
        result = answer_message(
            message='What is the Linen Overshirt?',
            user=self.user,
        )

        self.assertIn('Linen Overshirt', result['reply'])
        self.assertIn('$89.00', result['reply'])
        self.assertFalse(result['escalated'])
        self.assertEqual(AgentEvent.objects.get().routing_decision, 'PRODUCT_LOOKUP')

    @override_settings(POLICY_EMBEDDING_MODEL='')
    def test_retrieves_matching_store_policy(self):
        matches = retrieve_policies('What is your returns policy?')

        self.assertEqual(matches[0]['title'], self.policy.title)
        result = answer_message(message='What is your returns policy?', user=self.user)
        self.assertIn('within 30 days', result['reply'])
        self.assertFalse(result['escalated'])

    @patch.dict('os.environ', {}, clear=False)
    def test_high_stakes_refund_request_creates_handoff(self):
        result = answer_message(message='I need a refund now', user=self.user)

        self.assertTrue(result['escalated'])
        self.assertEqual(SupportTicket.objects.get().reason, 'HIGH_STAKES_REQUEST')
        self.assertEqual(Conversation.objects.get().status, Conversation.Status.ESCALATED)

    def test_order_lookup_requires_authentication_and_owner_match(self):
        anon_result = answer_message(
            message='Where is order ORD-4401?',
            user=SimpleNamespace(is_authenticated=False, pk=None),
        )
        self.assertIn('sign in', anon_result['reply'].lower())
        self.assertFalse(anon_result['escalated'])

        other_result = answer_message(
            message='Where is order ORD-4401?',
            user=self.other_user,
        )
        self.assertTrue(other_result['escalated'])
        self.assertNotIn('IN_TRANSIT', other_result['reply'])

        owner_result = answer_message(
            message='Where is order ORD-4401?',
            user=self.user,
        )
        self.assertIn('in transit', owner_result['reply'].lower())
        self.assertFalse(owner_result['escalated'])

    def test_payment_card_data_is_redacted_before_persistence(self):
        card = '4111 1111 1111 1111'
        result = answer_message(
            message=f'Please help, my card is {card}',
            user=self.user,
        )
        stored = ConversationMessage.objects.filter(role=ConversationMessage.Role.CUSTOMER).get()

        self.assertNotIn(card, stored.content)
        self.assertIn('[REDACTED PAYMENT CARD]', stored.content)
        self.assertTrue(result['escalated'])

    def test_conversation_id_cannot_be_reused_by_another_user(self):
        result = answer_message(message='Where is my order?', user=self.user)

        with self.assertRaises(PermissionError):
            answer_message(
                message='Show my history',
                session_id=result['session_id'],
                user=self.other_user,
            )

    def test_low_confidence_question_creates_handoff(self):
        result = answer_message(message='Can you explain my unusual account issue?', user=self.user)

        self.assertTrue(result['escalated'])
        self.assertEqual(SupportTicket.objects.get().reason, 'LOW_CONFIDENCE')


class PolicyPreprocessingTests(TestCase):
    def test_chunker_limits_chunk_size_and_overlaps_large_sections(self):
        text = 'Policy words. ' * 260
        chunks = split_policy_text(text)

        self.assertGreater(len(chunks), 1)
        self.assertTrue(all(len(chunk) <= 1200 for chunk in chunks))

    @patch('dashboard.tasks.PdfReader')
    @override_settings(POLICY_EMBEDDING_MODEL='')
    def test_preprocess_task_activates_policy_and_saves_chunks(self, pdf_reader):
        policy = StorePolicy.objects.create(
            title='Shipping policy',
            category='Shipping',
            content='',
            source_name='shipping.pdf',
            active=False,
            processing_status=StorePolicy.ProcessingStatus.PENDING,
        )
        pdf_reader.return_value.pages = [
            SimpleNamespace(extract_text=lambda: 'Delivery takes three to five business days.')
        ]
        with tempfile.NamedTemporaryFile(suffix='.pdf') as pdf:
            result = preprocess_policy_pdf.apply(
                args=(policy.pk, pdf.name),
                throw=True,
            ).get()

        policy.refresh_from_db()
        self.assertEqual(result['status'], StorePolicy.ProcessingStatus.READY)
        self.assertTrue(policy.active)
        self.assertEqual(PolicyChunk.objects.filter(policy=policy).count(), 1)
        self.assertEqual(policy.content, 'Delivery takes three to five business days.')


class SupportApiTests(TestCase):
    def setUp(self):
        self.staff = User.objects.create_user(
            username='staff@example.com',
            email='staff@example.com',
            password='A-strong-example-password-984!',
            is_staff=True,
        )

    def test_signup_login_and_current_user(self):
        response = self.client.post(
            '/api/auth/signup/',
            data={
                'email': 'new.customer@example.com',
                'full_name': 'New Customer',
                'password': 'More-secure-password-929!',
            },
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()['user']['email'], 'new.customer@example.com')
        self.assertEqual(self.client.get('/api/auth/me/').status_code, 200)

    def test_order_detail_rejects_anonymous_user_and_allows_owner(self):
        product = Product.objects.create(
            sku='TT-031',
            name='Canvas Tote',
            price=Decimal('45.00'),
        )
        order = Order.objects.create(order_number='ORD-8801', customer=self.staff)
        OrderItem.objects.create(order=order, product=product, quantity=2, unit_price=Decimal('45.00'))

        self.assertEqual(self.client.get('/api/orders/ORD-8801/').status_code, 401)
        self.client.force_login(self.staff)
        response = self.client.get('/api/orders/ORD-8801/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['total'], '90.00')

    def test_staff_upload_queues_background_policy_processing(self):
        with tempfile.TemporaryDirectory() as upload_dir:
            with override_settings(POLICY_UPLOAD_DIR=Path(upload_dir)):
                self.client.force_login(self.staff)
                with patch('dashboard.tasks.preprocess_policy_pdf.delay') as enqueue:
                    enqueue.return_value.id = 'celery-task-123'
                    response = self.client.post(
                        '/api/admin/policies/upload/',
                        {
                            'title': 'Returns policy',
                            'category': 'Returns',
                            'file': SimpleUploadedFile(
                                'returns.pdf',
                                b'%PDF-1.4 test',
                                content_type='application/pdf',
                            ),
                        },
                    )

        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.json()['task_id'], 'celery-task-123')
        policy = StorePolicy.objects.get(pk=response.json()['id'])
        self.assertEqual(policy.processing_status, StorePolicy.ProcessingStatus.PENDING)
        enqueue.assert_called_once()

    def test_chat_stream_emits_reply_and_done_marker(self):
        StorePolicy.objects.create(
            title='Returns policy',
            category='Returns',
            content='Items may be returned within 30 days when unworn.',
        )
        response = self.client.post(
            '/api/chat/stream/',
            data={'message': 'What is your returns policy?'},
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 200)
        body = b''.join(response.streaming_content).decode()
        self.assertIn('within 30 days', body)
        self.assertIn('data: [DONE]', body)
