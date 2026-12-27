from decimal import Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from dashboard.models import Order, OrderItem, PolicyChunk, Product, StorePolicy


class Command(BaseCommand):
    help = 'Create or update clearly marked synthetic customer-support demo data.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--email',
            default='demo.customer@supportly.example',
            help='Email for the synthetic demo customer.',
        )
        parser.add_argument(
            '--password',
            required=True,
            help='Password to use only when creating the demo customer.',
        )

    @transaction.atomic
    def handle(self, *args, **options):
        User = get_user_model()
        email = options['email'].strip().lower()
        if not email:
            raise CommandError('--email must not be empty.')

        user = User.objects.filter(username__iexact=email).first()
        if user is None:
            user = User(username=email, email=email, first_name='Demo', last_name='Customer')
            try:
                validate_password(options['password'], user=user)
            except Exception as error:
                raise CommandError('The demo password does not meet the configured password rules.') from error
            user.set_password(options['password'])
            user.save()

        tote, _ = Product.objects.update_or_create(
            sku='DEMO-TOTE-01',
            defaults={
                'name': 'Everyday Canvas Tote',
                'category': 'Accessories',
                'description': 'Durable cotton canvas tote for daily errands.',
                'price': Decimal('24.00'),
                'inventory': 18,
                'active': True,
            },
        )
        shirt, _ = Product.objects.update_or_create(
            sku='DEMO-SHIRT-01',
            defaults={
                'name': 'Soft Cotton Tee',
                'category': 'Apparel',
                'description': 'Everyday cotton T-shirt in a relaxed fit.',
                'price': Decimal('32.00'),
                'inventory': 12,
                'active': True,
            },
        )

        in_transit, _ = Order.objects.update_or_create(
            order_number='DEMO-ORD-1001',
            defaults={
                'customer': user,
                'status': Order.Status.IN_TRANSIT,
                'carrier': 'Demo Parcel',
                'tracking_number': '',
                'tracking_url': '',
                'estimated_delivery': None,
            },
        )
        delivered, _ = Order.objects.update_or_create(
            order_number='DEMO-ORD-1002',
            defaults={
                'customer': user,
                'status': Order.Status.DELIVERED,
                'carrier': 'Demo Parcel',
                'tracking_number': '',
                'tracking_url': '',
                'estimated_delivery': None,
            },
        )
        OrderItem.objects.update_or_create(
            order=in_transit,
            product=tote,
            defaults={'quantity': 1, 'unit_price': tote.price},
        )
        OrderItem.objects.update_or_create(
            order=delivered,
            product=shirt,
            defaults={'quantity': 2, 'unit_price': shirt.price},
        )

        policy, _ = StorePolicy.objects.update_or_create(
            title='Demo returns policy',
            defaults={
                'category': 'Returns',
                'content': (
                    'Unused items may be returned within 30 days of delivery. '
                    'Items must be in their original condition. Contact a support '
                    'specialist to start a return. This demo policy does not submit '
                    'a return or issue a refund.'
                ),
                'source_name': 'synthetic-demo-policy',
                'processing_status': StorePolicy.ProcessingStatus.READY,
                'processing_error': '',
                'active': True,
            },
        )
        PolicyChunk.objects.update_or_create(
            policy=policy,
            ordinal=0,
            defaults={
                'content': policy.content,
                'embedding': None,
            },
        )

        self.stdout.write(self.style.SUCCESS(
            'Synthetic demo data is ready. '
            f'Customer: {email}; orders: DEMO-ORD-1001 and DEMO-ORD-1002.'
        ))
