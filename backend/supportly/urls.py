"""
URL configuration for supportly project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.2/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.urls import path

from dashboard import views

urlpatterns = [
    path('admin/', admin.site.urls),
    path('', views.customer_app, name='customer-app'),
    path('chat/', views.customer_app, name='customer-chat'),
    path('dashboard/', views.dashboard, name='dashboard'),
    path('healthz/', views.healthz, name='healthz'),
    path('api/auth/signup/', views.signup, name='auth-signup'),
    path('api/auth/login/', views.sign_in, name='auth-login'),
    path('api/auth/logout/', views.sign_out, name='auth-logout'),
    path('api/auth/me/', views.current_user, name='auth-me'),
    path('api/chat/stream/', views.chat_stream, name='chat-stream'),
    path('api/chat/', views.chat_stream, name='chat'),
    path('api/chat/escalate/', views.escalate, name='chat-escalate'),
    path('api/conversations/<uuid:session_id>/', views.conversation_detail, name='conversation-detail'),
    path('api/orders/<str:order_number>/', views.order_detail, name='order-detail'),
    path('api/orders/<str:order_number>/tracking/', views.order_tracking, name='order-tracking'),
    path('api/dashboard/metrics/', views.metrics, name='dashboard-metrics'),
    path('api/admin/metrics/', views.admin_metrics, name='admin-metrics'),
    path('api/admin/tickets/', views.admin_tickets, name='admin-tickets'),
    path('api/admin/tickets/<int:ticket_id>/', views.admin_ticket_detail, name='admin-ticket-detail'),
    path('api/admin/tickets/<int:ticket_id>/reply/', views.admin_ticket_reply, name='admin-ticket-reply'),
    path('api/tickets/', views.admin_tickets, name='tickets'),
    path('api/tickets/<int:ticket_id>/takeover/', views.ticket_takeover, name='ticket-takeover'),
    path('api/admin/policies/', views.admin_policies, name='admin-policies'),
    path('api/admin/policies/upload/', views.admin_policy_upload, name='admin-policy-upload'),
    path('api/knowledge/documents/', views.admin_policy_upload, name='knowledge-documents'),
    path('api/admin/policies/tasks/<str:task_id>/', views.admin_policy_task, name='admin-policy-task'),
    path('api/telemetry/logs/', views.telemetry, name='telemetry'),
]
