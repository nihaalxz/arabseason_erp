from rest_framework import serializers
from .models import CustomUser
from django.contrib.auth.hashers import make_password
from django.db.models import Q

class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomUser
        fields = ['id', 'username', 'email', 'first_name', 'last_name', 'role', 'access_list', 'is_cash_staff']
        read_only_fields = ['id', 'username', 'role', 'access_list', 'is_cash_staff']

class AdminUserSerializer(serializers.ModelSerializer):
    petty_cash_account = serializers.SerializerMethodField()

    class Meta:
        model = CustomUser
        fields = ['id', 'username', 'password', 'first_name', 'last_name', 'email', 'role', 'access_list', 'is_cash_staff', 'is_active', 'petty_cash_account']
        extra_kwargs = {'password': {'write_only': True, 'required': False}}

    def get_petty_cash_account(self, obj):
        pca = getattr(obj, 'primary_petty_cash_account', None)
        if not pca:
            from api.models import PettyCashAccount
            pca = PettyCashAccount.objects.filter(Q(primary_user=obj) | Q(owner=obj)).first()
        if pca:
            return {'id': pca.id, 'name': pca.name, 'balance': float(pca.balance or 0), 'currency': pca.currency}
        return None

    def validate(self, attrs):
        effective_access = attrs['access_list'] if 'access_list' in attrs else (
            list(self.instance.access_list or []) if self.instance else []
        )
        effective_role = attrs.get('role', self.instance.role if self.instance else 'User')
        normalized = [str(p).lower() for p in (effective_access or [])]
        attrs['is_cash_staff'] = bool(
            effective_role != 'Admin' and ('cash_staff' in normalized or 'cashbook_staff' in normalized)
        )
        return attrs

    def create(self, validated_data):
        if 'password' in validated_data:
            validated_data['password'] = make_password(validated_data['password'])
        return super().create(validated_data)

    def update(self, instance, validated_data):
        if 'password' in validated_data:
            if validated_data['password']:
                validated_data['password'] = make_password(validated_data['password'])
            else:
                validated_data.pop('password')
        return super().update(instance, validated_data)
