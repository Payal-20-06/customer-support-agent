"""Supportly AI MCP server (FastMCP) and Django MCP client.

Exposes the 5 allowlisted tools from the architecture specification:
- search_policy
- get_product_info
- get_order_details
- get_live_order_status
- create_support_ticket

Run standalone:
    python backend/dashboard/services/mcp_server.py
"""

import asyncio
import json
import os
import re
import sys
from pathlib import Path

try:
    from mcp.server.mcpserver import MCPServer
except ImportError:
    from mcp.server.fastmcp import FastMCP as MCPServer

# Allow standalone execution (stdio / streamable-http) outside manage.py
if not os.environ.get('DJANGO_SETTINGS_MODULE'):
    backend_dir = str(Path(__file__).resolve().parents[2])
    if backend_dir not in sys.path:
        sys.path.insert(0, backend_dir)
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'supportly.settings')

import django

if not django.apps.apps.ready:
    django.setup()

from django.db.models import Q

from dashboard.models import Conversation, Order, Product, SupportTicket, scope_to_tenant, user_tenant_id
from dashboard.services.policies import retrieve_policies
from dashboard.services.tracking import current_tracking

ALLOWED_TOOLS = frozenset({
    'search_policy',
    'get_product_info',
    'get_order_details',
    'get_live_order_status',
    'create_support_ticket',
})

mcp = MCPServer('supportly-mcp')


def _get_authorized_order(order_number: str, authenticated_user_id: int | None, tenant_id: int | None = None):
    if not authenticated_user_id:
        return None, {'error': 'Authentication required to access order information.'}
    qs = scope_to_tenant(Order.objects.all(), tenant_id=tenant_id, use_user=False)
    order = (
        qs.filter(order_number__iexact=order_number.strip(), customer_id=authenticated_user_id)
        .prefetch_related('items__product')
        .first()
    )
    if not order:
        return None, {'error': f'No order matching {order_number} was found for your account.'}
    return order, None


@mcp.tool()
def search_policy(query: str, authenticated_tenant_id: int | None = None) -> dict:
    """Search active store policies and return grounded excerpts with source IDs."""
    results = retrieve_policies(query, tenant_id=authenticated_tenant_id)
    return {
        'results': [
            {
                'title': item['title'],
                'category': item['category'],
                'source_id': item['source_id'],
                'content': item['content'],
                'score': item['score'],
            }
            for item in results
        ]
    }


@mcp.tool()
def get_product_info(query: str, authenticated_tenant_id: int | None = None) -> dict:
    """Search active store products by name, SKU, or description."""
    words = [word for word in re.findall(r'[a-z0-9-]+', query.lower()) if len(word) > 1]
    if not words:
        return {'results': []}
    search = Q()
    for word in words:
        search |= Q(name__icontains=word) | Q(sku__icontains=word) | Q(description__icontains=word)
    qs = scope_to_tenant(Product.objects.filter(active=True), tenant_id=authenticated_tenant_id, use_user=False)
    products = qs.filter(search)[:5]
    return {
        'results': [
            {
                'sku': p.sku,
                'name': p.name,
                'category': p.category,
                'price': str(p.price),
                'inventory': p.inventory,
                'description': p.description,
            }
            for p in products
        ]
    }


@mcp.tool()
def get_order_details(
    order_number: str,
    authenticated_user_id: int | None = None,
    authenticated_tenant_id: int | None = None,
) -> dict:
    """Look up order details for the server-verified authenticated user."""
    order, error = _get_authorized_order(order_number, authenticated_user_id, tenant_id=authenticated_tenant_id)
    if error:
        return error
    items = list(order.items.all())
    total = sum((item.quantity * item.unit_price for item in items), 0)
    return {
        'order_number': order.order_number,
        'status': order.status,
        'placed_at': order.placed_at.isoformat(),
        'currency': getattr(order, 'currency', 'USD'),
        'total': f'{total:.2f}',
        'return_eligible': getattr(order, 'return_eligible', False),
        'items': [
            {
                'name': item.product.name,
                'quantity': item.quantity,
                'unit_price': str(item.unit_price),
            }
            for item in items
        ],
    }


@mcp.tool()
def get_live_order_status(
    order_number: str,
    authenticated_user_id: int | None = None,
    authenticated_tenant_id: int | None = None,
) -> dict:
    """Look up live shipment tracking for the server-verified authenticated user."""
    order, error = _get_authorized_order(order_number, authenticated_user_id, tenant_id=authenticated_tenant_id)
    if error:
        return error
    tracking = current_tracking(order)
    return {
        'order_number': order.order_number,
        'status': tracking.get('status', order.status),
        'carrier': tracking.get('carrier', ''),
        'eta': tracking.get('eta', ''),
        'stale': tracking.get('stale', False),
    }


@mcp.tool()
def create_support_ticket(
    session_id: str,
    reason: str,
    authenticated_user_id: int | None = None,
    authenticated_tenant_id: int | None = None,
) -> dict:
    """Create an idempotent human-handoff support ticket for a conversation."""
    qs = scope_to_tenant(Conversation.objects.all(), tenant_id=authenticated_tenant_id, use_user=False)
    conversation = qs.filter(session_id=session_id).first()
    if not conversation:
        return {'error': 'Conversation not found.'}
    if conversation.customer_id and conversation.customer_id != authenticated_user_id:
        return {'error': 'Not authorized to escalate this conversation.'}
    conversation.status = Conversation.Status.ESCALATED
    conversation.save(update_fields=['status', 'updated_at'])
    key = f'mcp:{conversation.session_id}:{reason.strip()[:80]}'
    ticket, created = SupportTicket.objects.get_or_create(
        conversation=conversation,
        idempotency_key=key,
        defaults={'reason': reason.strip()[:255], 'status': 'OPEN'},
    )
    return {
        'ticket_id': ticket.pk,
        'status': ticket.status,
        'created': created,
    }


class SupportlyMCPClient:
    """Django-side MCP client enforcing tool allowlist and server-verified user identity."""

    def __init__(self, server=mcp):
        self.server = server

    def list_tools(self) -> list[str]:
        tools = asyncio.run(self.server.list_tools())
        return [tool.name for tool in tools if tool.name in ALLOWED_TOOLS]

    def call_tool(self, name: str, arguments: dict | None = None, user=None) -> dict:
        if name not in ALLOWED_TOOLS:
            raise PermissionError(f'Tool "{name}" is not in the MCP allowlist.')
        payload = dict(arguments or {})
        # Never trust model-supplied identity; always inject from Django's authenticated user.
        payload.pop('authenticated_user_id', None)
        payload.pop('authenticated_tenant_id', None)
        payload['authenticated_tenant_id'] = user_tenant_id(user)
        if name in {'get_order_details', 'get_live_order_status', 'create_support_ticket'}:
            payload['authenticated_user_id'] = (
                user.pk if user is not None and getattr(user, 'is_authenticated', False) else None
            )
        result = asyncio.run(self.server.call_tool(name, payload))
        if isinstance(result, tuple):
            content_blocks = result[0]
        else:
            content_blocks = getattr(result, 'content', result)
        text = ''.join(getattr(block, 'text', '') for block in content_blocks)
        return json.loads(text) if text else {}


if __name__ == '__main__':
    transport = os.environ.get('MCP_TRANSPORT', 'stdio').strip()
    mcp.run(transport=transport)
