import uuid

from django.conf import settings
from django.db import models


class Tenant(models.Model):
    name = models.CharField(max_length=200)
    slug = models.SlugField(max_length=64, unique=True)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class TenantMembership(models.Model):
    class Role(models.TextChoices):
        CUSTOMER = 'CUSTOMER', 'Customer'
        STAFF = 'STAFF', 'Staff'
        ADMIN = 'ADMIN', 'Admin'

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='tenant_membership',
    )
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='memberships')
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.CUSTOMER)

    def __str__(self):
        return f'{self.user} @ {self.tenant} ({self.role})'


def user_tenant_id(user):
    """Server-verified tenant for a user; None means the default (single-tenant) store."""
    if user is None or not getattr(user, 'is_authenticated', False):
        return None
    membership = TenantMembership.objects.filter(user_id=user.pk).only('tenant_id').first()
    return membership.tenant_id if membership else None


def scope_to_tenant(queryset, user=None, *, tenant_id=None, field='tenant', use_user=True):
    """Restrict a queryset to one tenant. Superusers see every tenant."""
    if use_user:
        if user is not None and getattr(user, 'is_superuser', False):
            return queryset
        tenant_id = user_tenant_id(user)
    if tenant_id is None:
        return queryset.filter(**{f'{field}__isnull': True})
    return queryset.filter(**{f'{field}_id': tenant_id})


class Product(models.Model):
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, null=True, blank=True, related_name='products')
    sku = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=200)
    category = models.CharField(max_length=100, blank=True, db_index=True)
    description = models.TextField(blank=True)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    inventory = models.PositiveIntegerField(default=0)
    active = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'{self.name} ({self.sku})'


class Order(models.Model):
    class Status(models.TextChoices):
        PLACED = 'PLACED', 'Placed'
        PACKED = 'PACKED', 'Packed'
        IN_TRANSIT = 'IN_TRANSIT', 'In transit'
        DELIVERED = 'DELIVERED', 'Delivered'
        RETURNED = 'RETURNED', 'Returned'
        CANCELLED = 'CANCELLED', 'Cancelled'

    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, null=True, blank=True, related_name='orders')
    order_number = models.CharField(max_length=64, unique=True)
    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='store_orders',
    )
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PLACED)
    carrier = models.CharField(max_length=100, blank=True)
    tracking_number = models.CharField(max_length=128, blank=True)
    tracking_url = models.URLField(blank=True)
    estimated_delivery = models.DateTimeField(null=True, blank=True)
    placed_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.order_number


class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name='items')
    product = models.ForeignKey(Product, on_delete=models.PROTECT, related_name='order_items')
    quantity = models.PositiveIntegerField(default=1)
    unit_price = models.DecimalField(max_digits=10, decimal_places=2)

    def __str__(self):
        return f'{self.quantity} × {self.product.name} ({self.order.order_number})'


class StorePolicy(models.Model):
    class ProcessingStatus(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        PROCESSING = 'PROCESSING', 'Processing'
        READY = 'READY', 'Ready'
        FAILED = 'FAILED', 'Failed'

    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, null=True, blank=True, related_name='policies')
    title = models.CharField(max_length=200)
    category = models.CharField(max_length=100, blank=True, db_index=True)
    content = models.TextField()
    source_name = models.CharField(max_length=255, blank=True)
    processing_status = models.CharField(
        max_length=12,
        choices=ProcessingStatus.choices,
        default=ProcessingStatus.READY,
    )
    processing_error = models.TextField(blank=True)
    active = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.title


class PolicyChunk(models.Model):
    policy = models.ForeignKey(StorePolicy, on_delete=models.CASCADE, related_name='chunks')
    ordinal = models.PositiveIntegerField()
    content = models.TextField()
    embedding = models.JSONField(null=True, blank=True)

    class Meta:
        ordering = ['policy_id', 'ordinal']
        constraints = [
            models.UniqueConstraint(fields=['policy', 'ordinal'], name='unique_policy_chunk_ordinal'),
        ]


class Conversation(models.Model):
    class Status(models.TextChoices):
        OPEN = 'OPEN', 'Open'
        ESCALATED = 'ESCALATED', 'Escalated'
        RESOLVED = 'RESOLVED', 'Resolved'

    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, null=True, blank=True, related_name='conversations')
    session_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='support_conversations',
    )
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.OPEN)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return str(self.session_id)


class ConversationMessage(models.Model):
    class Role(models.TextChoices):
        CUSTOMER = 'CUSTOMER', 'Customer'
        ASSISTANT = 'ASSISTANT', 'Assistant'
        SYSTEM = 'SYSTEM', 'System'

    conversation = models.ForeignKey(
        Conversation,
        on_delete=models.CASCADE,
        related_name='messages',
    )
    role = models.CharField(max_length=12, choices=Role.choices)
    content = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'pk']


class SupportTicket(models.Model):
    class Status(models.TextChoices):
        OPEN = 'OPEN', 'Open'
        IN_PROGRESS = 'IN_PROGRESS', 'In progress'
        RESOLVED = 'RESOLVED', 'Resolved'

    class Priority(models.TextChoices):
        LOW = 'LOW', 'Low'
        NORMAL = 'NORMAL', 'Normal'
        HIGH = 'HIGH', 'High'
        URGENT = 'URGENT', 'Urgent'

    conversation = models.ForeignKey(
        Conversation,
        on_delete=models.CASCADE,
        related_name='tickets',
    )
    reason = models.CharField(max_length=120)
    idempotency_key = models.CharField(max_length=128, blank=True)
    escalation_reason = models.TextField(blank=True)
    issue_type = models.CharField(max_length=40, default='GENERAL')
    priority = models.CharField(max_length=8, choices=Priority.choices, default=Priority.NORMAL)
    status = models.CharField(max_length=16, choices=Status.choices, db_index=True, default=Status.OPEN)
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='assigned_support_tickets',
    )
    taken_over_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [
            models.Index(fields=['status', '-created_at'], name='ticket_status_created_idx'),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['conversation', 'idempotency_key'],
                condition=~models.Q(idempotency_key=''),
                name='unique_ticket_conversation_idempotency',
            ),
        ]

    def __str__(self):
        return f'Ticket {self.pk}: {self.reason}'


class AgentEvent(models.Model):
    conversation = models.ForeignKey(
        Conversation,
        on_delete=models.CASCADE,
        related_name='agent_events',
    )
    routing_decision = models.CharField(max_length=40)
    tool_calls = models.JSONField(default=list, blank=True)
    confidence = models.FloatField(null=True, blank=True)
    latency_ms = models.PositiveIntegerField(default=0)
    error = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
