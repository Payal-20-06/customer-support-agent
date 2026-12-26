from django.contrib import admin

from .models import (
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


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ('order_number', 'customer', 'status', 'carrier', 'updated_at')
    list_filter = ('status', 'carrier')
    search_fields = ('order_number', 'customer__email', 'tracking_number')
    inlines = [OrderItemInline]


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ('sku', 'name', 'price', 'inventory', 'active', 'updated_at')
    list_filter = ('active',)
    search_fields = ('sku', 'name', 'description')


@admin.register(StorePolicy)
class StorePolicyAdmin(admin.ModelAdmin):
    list_display = ('title', 'category', 'processing_status', 'active', 'updated_at')
    list_filter = ('active', 'category', 'processing_status')
    search_fields = ('title', 'content')


@admin.register(PolicyChunk)
class PolicyChunkAdmin(admin.ModelAdmin):
    list_display = ('policy', 'ordinal')
    search_fields = ('policy__title', 'content')


class ConversationMessageInline(admin.TabularInline):
    model = ConversationMessage
    extra = 0
    readonly_fields = ('role', 'content', 'created_at')
    can_delete = False


@admin.register(Conversation)
class ConversationAdmin(admin.ModelAdmin):
    list_display = ('session_id', 'customer', 'status', 'created_at', 'updated_at')
    list_filter = ('status',)
    search_fields = ('session_id', 'customer__email')
    inlines = [ConversationMessageInline]


@admin.register(SupportTicket)
class SupportTicketAdmin(admin.ModelAdmin):
    list_display = ('id', 'conversation', 'reason', 'status', 'created_at')
    list_filter = ('status', 'reason')
    search_fields = ('conversation__session_id', 'reason')


@admin.register(AgentEvent)
class AgentEventAdmin(admin.ModelAdmin):
    list_display = ('conversation', 'routing_decision', 'confidence', 'latency_ms', 'created_at')
    list_filter = ('routing_decision',)
    readonly_fields = ('conversation', 'routing_decision', 'tool_calls', 'confidence', 'latency_ms', 'error', 'created_at')
