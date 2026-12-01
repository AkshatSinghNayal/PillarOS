from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Login(Input):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class Register(Login):
    display_name: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=10, max_length=128)
    timezone: str = "Asia/Kolkata"

    @field_validator("timezone")
    @classmethod
    def timezone_valid(cls, value):
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("Choose a valid IANA timezone")
        return value


class Profile(Input):
    display_name: str = Field(min_length=1, max_length=100)
    timezone: str = "Asia/Kolkata"
    theme: Literal["dark", "light", "system"] = "dark"
    accent: str = Field(default="#818CF8", pattern=r"^#[0-9a-fA-F]{6}$")
    daily_target: int = Field(default=240, ge=15, le=1440)
    weekly_target: int = Field(default=1200, ge=15, le=10080)
    dsa_budget: int = Field(default=45, ge=5, le=480)
    _timezone = field_validator("timezone")(Register.timezone_valid.__func__)


class PasswordChange(Input):
    current_password: str = Field(max_length=128)
    new_password: str = Field(min_length=10, max_length=128)


class DeleteAccount(Input):
    password: str = Field(max_length=128)
    confirmation: Literal["DELETE MY ACCOUNT"]
