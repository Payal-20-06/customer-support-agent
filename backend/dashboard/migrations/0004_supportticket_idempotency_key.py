from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('dashboard', '0003_product_category_supportticket_escalation_reason_and_more')]

    operations = [
        migrations.AddField(
            model_name='supportticket',
            name='idempotency_key',
            field=models.CharField(blank=True, max_length=128),
        ),
        migrations.AddConstraint(
            model_name='supportticket',
            constraint=models.UniqueConstraint(
                condition=~models.Q(idempotency_key=''),
                fields=('conversation', 'idempotency_key'),
                name='unique_ticket_conversation_idempotency',
            ),
        ),
    ]
