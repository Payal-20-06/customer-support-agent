import json
import logging
import re
from pathlib import Path

from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.password_validation import validate_password
from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.files.storage import FileSystemStorage
from django.db import DatabaseError, connection, transaction
from django.http import JsonResponse, StreamingHttpResponse
from django.shortcuts import render
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST
import httpx

from dashboard.models import (
    AgentEvent,
    Conversation,
    ConversationMessage,
    Order,
    StorePolicy,
    SupportTicket,
    scope_to_tenant,
    user_tenant_id,
)
from dashboard.services.agent import answer_message, request_handoff
from dashboard.services.guardrails import redact_payment_data
from dashboard.services.tracking import current_tracking
from dashboard.throttles import rate_limit

logger = logging.getLogger(__name__)


def _json_body(request):
    try:
        payload = json.loads(request.body or b'{}')
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None
    return payload if isinstance(payload, dict) else None



def _user_payload(user):
    return {
        'id': user.pk,
        'username': user.get_username(),
        'email': user.email,
        'full_name': user.get_full_name(),
        'is_staff': user.is_staff,
    }

@ensure_csrf_cookie
def customer_app(request):
    return render(request, 'index.html')


def dashboard(request):
    return render(request, 'dashboard.html')


@require_GET
def healthz(request):
    try:
        with connection.cursor() as cursor:
            cursor.execute('SELECT 1')
    except DatabaseError:
        return JsonResponse({'status': 'unavailable'}, status=503)
    return JsonResponse({'status': 'ok'})


@require_GET
def metrics(request):
    return JsonResponse({
        'total_conversations': Conversation.objects.count(),
        'ai_resolved': Conversation.objects.filter(status=Conversation.Status.RESOLVED).count(),
        'human_escalations': SupportTicket.objects.filter(status='OPEN').count(),
        'average_response_seconds': 0,
        'customer_satisfaction': 0,
    })


@require_POST
@rate_limit('SIGNUP_RATE_LIMIT', scope='signup')
def signup(request):
    from django.contrib.auth import get_user_model

    data = _json_body(request)
    if data is None:
        return JsonResponse({'error': 'Request body must be valid JSON.'}, status=400)
    email = str(data.get('email', '')).strip().lower()
    password = str(data.get('password', ''))
    full_name = str(data.get('full_name', '')).strip()
    if not email or not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', email):
        return JsonResponse({'error': 'Enter a valid email address.'}, status=400)
    if not full_name:
        return JsonResponse({'error': 'Full name is required.'}, status=400)
    User = get_user_model()
    if User.objects.filter(email__iexact=email).exists() or User.objects.filter(username__iexact=email).exists():
        return JsonResponse({'error': 'An account with this email already exists.'}, status=409)
    try:
        validate_password(password)
    except ValidationError as error:
        return JsonResponse({'error': ' '.join(error.messages)}, status=400)
    user = User.objects.create_user(username=email, email=email, password=password)
    name_parts = full_name.split(maxsplit=1)
    user.first_name = name_parts[0]
    user.last_name = name_parts[1] if len(name_parts) > 1 else ''
    user.save(update_fields=['first_name', 'last_name'])
    login(request, user)
    return JsonResponse({'user': _user_payload(user)}, status=201)


@require_POST
@rate_limit('LOGIN_RATE_LIMIT', scope='login')
def sign_in(request):
    data = _json_body(request)
    if data is None:
        return JsonResponse({'error': 'Request body must be valid JSON.'}, status=400)
    email = str(data.get('email', '')).strip().lower()
    password = str(data.get('password', ''))
    user = authenticate(request, username=email, password=password)
    if user is None:
        return JsonResponse({'error': 'Email or password is incorrect.'}, status=401)
    login(request, user)
    request.session.set_expiry(60 * 60 * 24 * 30 if data.get('remember') else 0)
    return JsonResponse({'user': _user_payload(user)})


@require_POST
def sign_out(request):
    logout(request)
    return JsonResponse({'ok': True})


@require_GET
def current_user(request):
    if not request.user.is_authenticated:
        return JsonResponse({'detail': 'Authentication required.'}, status=401)
    return JsonResponse(_user_payload(request.user))


@require_GET
def conversation_detail(request, session_id):
    if not request.user.is_authenticated:
        return JsonResponse({'detail': 'Authentication required.'}, status=401)
    conversation = scope_to_tenant(Conversation.objects.all(), request.user).filter(session_id=session_id).first()
    if conversation is None:
        return JsonResponse({'detail': 'Conversation not found.'}, status=404)
    if not request.user.is_staff and conversation.customer_id != request.user.pk:
        return JsonResponse({'detail': 'Conversation not found.'}, status=404)
    return JsonResponse({
        'session_id': str(conversation.session_id),
        'status': conversation.status,
        'messages': [{
            'role': message.role.lower(),
            'content': message.content,
            'timestamp': message.created_at.isoformat(),
        } for message in conversation.messages.all()],
    })


@require_POST
@rate_limit('CHAT_RATE_LIMIT', scope='chat')
def chat_stream(request):
    data = _json_body(request)
    if data is None:
        return JsonResponse({'error': 'Request body must be valid JSON.'}, status=400)
    message = str(data.get('message', '')).strip()
    if not message or len(message) > 4000:
        return JsonResponse({'error': 'Message must contain 1–4000 characters.'}, status=400)
    session_id = str(data.get('session_id', '')).strip() or None
    try:
        result = answer_message(
            message=message,
            session_id=session_id,
            user=request.user,
        )
    except PermissionError as error:
        return JsonResponse({'error': str(error)}, status=403)
    except ValueError as error:
        return JsonResponse({'error': str(error)}, status=400)

    def events():
        yield f"data: {json.dumps({'session_id': result['session_id']})}\n\n"
        yield f"data: {json.dumps({'token': result['reply']})}\n\n"
        if result['escalated']:
            yield f"data: {json.dumps({'escalated': True, 'ticket_id': result['ticket_id']})}\n\n"
        yield 'data: [DONE]\n\n'

    return StreamingHttpResponse(events(), content_type='text/event-stream')


@require_POST
@rate_limit('CHAT_RATE_LIMIT', scope='chat-escalate')
def escalate(request):
    data = _json_body(request)
    if data is None:
        return JsonResponse({'error': 'Request body must be valid JSON.'}, status=400)
    try:
        result = request_handoff(
            session_id=str(data.get('session_id', '')).strip(),
            user=request.user,
            reason=str(data.get('reason') or 'CUSTOMER_REQUEST'),
            idempotency_key=str(
                request.headers.get('Idempotency-Key') or data.get('idempotency_key') or ''
            ),
        )
    except PermissionError as error:
        return JsonResponse({'error': str(error)}, status=403)
    return JsonResponse({
        **result,
        'message': f"Support specialist requested (ticket {result['ticket_id']}).",
    }, status=201)


def _owned_order(request, order_number):
    if not request.user.is_authenticated:
        return None, JsonResponse({'detail': 'Sign in to view your orders.'}, status=401)
    order = (
        scope_to_tenant(Order.objects.all(), request.user)
        .filter(order_number__iexact=order_number, customer=request.user)
        .prefetch_related('items__product')
        .first()
    )
    if order is None:
        return None, JsonResponse({'detail': 'Order not found.'}, status=404)
    return order, None


@require_GET
def order_detail(request, order_number):
    order, error_response = _owned_order(request, order_number)
    if error_response:
        return error_response
    items = [
        {
            'name': item.product.name,
            'sku': item.product.sku,
            'quantity': item.quantity,
            'price': str(item.unit_price),
        }
        for item in order.items.all()
    ]
    return JsonResponse({
        'order_id': order.order_number,
        'status': order.status,
        'placed_at': order.placed_at.isoformat(),
        'items': items,
        'total': str(sum((item.unit_price * item.quantity for item in order.items.all()), start=0)),
        'currency': 'USD',
        'return_eligible': order.status == Order.Status.DELIVERED,
    })


@require_GET
def order_tracking(request, order_number):
    order, error_response = _owned_order(request, order_number)
    if error_response:
        return error_response
    try:
        tracking = current_tracking(order)
    except (httpx.HTTPError, ValueError, OSError) as error:
        logger.warning('Invalid tracking data for order %s: %s', order.order_number, error)
        return JsonResponse({'error': 'Tracking provider returned invalid data.'}, status=502)
    return JsonResponse({
        **tracking,
        'order_id': order.order_number,
        'route': tracking.get('route', []),
        'courier': tracking.get('courier'),
        'distance_km': tracking.get('distance_km'),
    })


@require_GET
def admin_metrics(request):
    if not request.user.is_staff:
        return JsonResponse({'detail': 'Staff access required.'}, status=403)
    convs = scope_to_tenant(Conversation.objects.all(), request.user)
    resolved = convs.filter(status=Conversation.Status.RESOLVED)
    durations = [
        (c.updated_at - c.created_at).total_seconds()
        for c in resolved.only('created_at', 'updated_at')
        if c.updated_at and c.created_at
    ]
    avg_resolution_time = round(sum(durations) / len(durations), 1) if durations else 0
    tickets_qs = scope_to_tenant(SupportTicket.objects.all(), request.user, field='conversation__tenant')
    return JsonResponse({
        'active_chats': convs.filter(status=Conversation.Status.OPEN).count(),
        'escalation_queue': tickets_qs.filter(status='OPEN').count(),
        'avg_resolution_time': avg_resolution_time,
        'csat': 0,
    })


@require_GET
def admin_tickets(request):
    if not request.user.is_staff:
        return JsonResponse({'detail': 'Staff access required.'}, status=403)
    tickets = scope_to_tenant(
        SupportTicket.objects.select_related('conversation', 'conversation__customer'),
        request.user,
        field='conversation__tenant',
    ).order_by('-created_at')
    status = request.GET.get('status')
    if status:
        tickets = tickets.filter(status__iexact=status)
    return JsonResponse({
        'results': [{
            'id': ticket.pk,
            'status': ticket.status,
            'customer_name': ticket.conversation.customer.get_full_name() if ticket.conversation.customer else 'Guest',
            'subject': ticket.reason,
            'updated_at': ticket.created_at.isoformat(),
        } for ticket in tickets[:100]],
    })


@require_GET
def admin_ticket_detail(request, ticket_id):
    if not request.user.is_staff:
        return JsonResponse({'detail': 'Staff access required.'}, status=403)
    ticket = scope_to_tenant(
        SupportTicket.objects.select_related('conversation'),
        request.user,
        field='conversation__tenant',
    ).filter(pk=ticket_id).first()
    if ticket is None:
        return JsonResponse({'detail': 'Ticket not found.'}, status=404)
    return JsonResponse({
        'id': ticket.pk,
        'status': ticket.status,
        'trigger_reason': ticket.reason,
        'messages': [{
            'role': message.role.lower(),
            'content': message.content,
            'timestamp': message.created_at.isoformat(),
        } for message in ticket.conversation.messages.all()],
    })


@require_POST
def admin_ticket_reply(request, ticket_id):
    if not request.user.is_staff:
        return JsonResponse({'detail': 'Staff access required.'}, status=403)
    data = _json_body(request)
    if data is None or not str(data.get('message', '')).strip():
        return JsonResponse({'error': 'A non-empty reply is required.'}, status=400)
    ticket = scope_to_tenant(
        SupportTicket.objects.select_related('conversation'),
        request.user,
        field='conversation__tenant',
    ).filter(
        pk=ticket_id,
        status__in=[SupportTicket.Status.OPEN, SupportTicket.Status.IN_PROGRESS],
    ).first()
    if ticket is None:
        return JsonResponse({'detail': 'Open ticket not found.'}, status=404)
    text = redact_payment_data(str(data['message']).strip())[:4000]
    ConversationMessage.objects.create(
        conversation=ticket.conversation,
        role=ConversationMessage.Role.SYSTEM,
        content=f"Human specialist: {text}",
    )
    return JsonResponse({'ok': True})


@require_POST
@transaction.atomic
def ticket_takeover(request, ticket_id):
    if not request.user.is_staff:
        return JsonResponse({'detail': 'Staff access required.'}, status=403)
    ticket = scope_to_tenant(
        SupportTicket.objects.select_for_update(),
        request.user,
        field='conversation__tenant',
    ).filter(pk=ticket_id).first()
    if ticket is None:
        return JsonResponse({'detail': 'Ticket not found.'}, status=404)
    if ticket.status == SupportTicket.Status.IN_PROGRESS and ticket.assigned_to_id == request.user.pk:
        return JsonResponse({'id': ticket.pk, 'status': ticket.status, 'assigned_to': request.user.pk})
    if ticket.status != SupportTicket.Status.OPEN:
        return JsonResponse({'detail': 'Ticket is already assigned or resolved.'}, status=409)
    ticket.status = SupportTicket.Status.IN_PROGRESS
    ticket.assigned_to = request.user
    ticket.taken_over_at = timezone.now()
    ticket.save(update_fields=['status', 'assigned_to', 'taken_over_at'])
    return JsonResponse({'id': ticket.pk, 'status': ticket.status, 'assigned_to': request.user.pk})


@require_GET
def telemetry(request):
    if not request.user.is_staff:
        return JsonResponse({'detail': 'Staff access required.'}, status=403)
    events = AgentEvent.objects.select_related('conversation').order_by('-created_at')
    session_id = request.GET.get('session_id', '').strip()
    if session_id:
        events = events.filter(conversation__session_id=session_id)
    return JsonResponse({'results': [{
        'timestamp': event.created_at.isoformat(),
        'session_id': str(event.conversation.session_id),
        'routing_decision': event.routing_decision,
        'tool_calls': event.tool_calls,
        'token_count': None,
        'latency_ms': event.latency_ms,
        'status': 'error' if event.error else 'ok',
        'confidence': event.confidence,
        'error': event.error or None,
    } for event in events[:200]]})


@require_GET
def admin_policies(request):
    if not request.user.is_staff:
        return JsonResponse({'detail': 'Staff access required.'}, status=403)
    return JsonResponse({'results': [{
        'id': policy.pk,
        'title': policy.title,
        'category': policy.category,
        'status': policy.processing_status,
        'active': policy.active,
        'error': policy.processing_error or None,
        'updated_at': policy.updated_at.isoformat(),
    } for policy in scope_to_tenant(StorePolicy.objects.all(), request.user).order_by('-updated_at')[:100]]})


@require_POST
def admin_policy_upload(request):
    if not request.user.is_staff:
        return JsonResponse({'detail': 'Staff access required.'}, status=403)
    uploaded_file = request.FILES.get('file')
    if uploaded_file is None:
        return JsonResponse({'error': 'Upload a policy PDF in the file field.'}, status=400)
    if Path(uploaded_file.name).suffix.lower() != '.pdf' or uploaded_file.content_type not in {
        'application/pdf', 'application/octet-stream',
    }:
        return JsonResponse({'error': 'Only PDF policy documents are accepted.'}, status=400)
    if uploaded_file.size > 15 * 1024 * 1024:
        return JsonResponse({'error': 'Policy PDF must be 15 MB or smaller.'}, status=413)

    storage = FileSystemStorage(location=settings.POLICY_UPLOAD_DIR)
    stored_name = storage.save(uploaded_file.name, uploaded_file)
    policy = StorePolicy.objects.create(
        tenant_id=user_tenant_id(request.user),
        title=str(request.POST.get('title') or Path(uploaded_file.name).stem)[:200],
        category=str(request.POST.get('category') or 'General')[:100],
        source_name=Path(uploaded_file.name).name[:255],
        content='',
        active=False,
        processing_status=StorePolicy.ProcessingStatus.PENDING,
    )
    from dashboard.tasks import preprocess_policy_pdf

    try:
        task = preprocess_policy_pdf.delay(policy.pk, str(storage.path(stored_name)))
    except Exception as error:
        logger.exception('Could not enqueue policy preprocessing for %s', policy.pk)
        storage.delete(stored_name)
        policy.processing_status = StorePolicy.ProcessingStatus.FAILED
        policy.processing_error = 'Could not enqueue preprocessing. Check Redis and the Celery worker.'
        policy.save(update_fields=['processing_status', 'processing_error', 'updated_at'])
        return JsonResponse({'error': policy.processing_error}, status=503)
    return JsonResponse({
        'id': policy.pk,
        'task_id': task.id,
        'status': policy.processing_status,
        'message': 'Policy uploaded; preprocessing queued.',
    }, status=202)


@require_GET
def admin_policy_task(request, task_id):
    if not request.user.is_staff:
        return JsonResponse({'detail': 'Staff access required.'}, status=403)
    from celery.result import AsyncResult

    result = AsyncResult(task_id)
    response = {'task_id': task_id, 'state': result.state}
    if result.successful():
        response['result'] = result.result
    elif result.failed():
        response['error'] = 'Policy preprocessing failed. See the policy record for details.'
    return JsonResponse(response)
