import os
from urllib.parse import quote

import httpx
from django.utils.dateparse import parse_datetime


def current_tracking(order):
    endpoint = os.environ.get('ORDER_TRACKING_URL', '').strip()
    if not endpoint or not order.tracking_number:
        return {
            'status': order.status,
            'carrier': order.carrier,
            'tracking_number': order.tracking_number,
            'tracking_url': order.tracking_url,
            'eta': order.estimated_delivery.isoformat() if order.estimated_delivery else None,
            'updated_at': order.updated_at.isoformat(),
            'milestones': [{
                'key': order.status,
                'timestamp': order.updated_at.isoformat(),
            }],
        }

    url = endpoint.format(tracking_number=quote(order.tracking_number, safe=''))
    headers = {}
    token = os.environ.get('ORDER_TRACKING_API_TOKEN', '').strip()
    if token:
        headers['Authorization'] = f'Bearer {token}'
    response = httpx.get(url, headers=headers, timeout=5.0)
    response.raise_for_status()
    data = response.json()
    status = str(data.get('status', '')).upper().replace(' ', '_').replace('-', '_')
    valid_statuses = {value for value, _ in order.Status.choices}
    if status not in valid_statuses:
        raise ValueError('Tracking provider returned an unsupported order status.')

    order.status = status
    order.carrier = str(data.get('carrier') or order.carrier)[:100]
    eta = data.get('eta')
    if eta:
        parsed_eta = parse_datetime(eta)
        if parsed_eta is None:
            raise ValueError('Tracking provider returned an invalid ETA.')
        order.estimated_delivery = parsed_eta
    order.save(update_fields=['status', 'carrier', 'estimated_delivery', 'updated_at'])
    data['status'] = status
    data.setdefault('carrier', order.carrier)
    data.setdefault('tracking_number', order.tracking_number)
    data.setdefault('tracking_url', order.tracking_url)
    data.setdefault('updated_at', order.updated_at.isoformat())
    data.setdefault('milestones', [])
    return data
