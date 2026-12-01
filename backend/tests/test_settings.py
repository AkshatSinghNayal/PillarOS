import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_invalid_production_settings_do_not_expose_signing_secret():
    secret = "test-only-signing-secret-must-not-appear-in-startup-errors"
    with pytest.raises(ValidationError) as error:
        Settings(
            _env_file=None,
            app_env="production",
            frontend_url="https://pillaros.example",
            database_url="",
            migration_database_url="",
            jwt_secret=secret,
        )

    message = str(error.value)
    assert "Production requires HTTPS and PostgreSQL" in message
    assert secret not in message
    assert "input_value" not in message


@pytest.mark.parametrize(
    "schema",
    ["public", "information_schema", "pg_catalog", "pg_toast", "PillarOS", "pillaros;drop"],
)
def test_rejects_unsafe_or_public_database_schema(schema):
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            jwt_secret="isolated-settings-test-secret-at-least-32-characters",
            database_schema=schema,
        )
