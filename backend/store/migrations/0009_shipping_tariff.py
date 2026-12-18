from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("store", "0008_product_updated_at")]

    operations = [
        migrations.AddField(model_name="shippingmethod", name="cities", field=models.JSONField(blank=True, default=list)),
        migrations.AddField(model_name="shippingmethod", name="tariff", field=models.JSONField(blank=True, default=dict)),
    ]
