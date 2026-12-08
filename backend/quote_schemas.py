from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class QuoteItemInput(BaseModel):
    model_config = ConfigDict(extra="allow")

    product_id: str = Field(min_length=1, max_length=80)
    quantity: int = Field(ge=1, le=1000)
    color: Optional[str] = Field(default=None, max_length=80)
    design_service: Optional[bool] = False
    design: Optional[bool] = False
    maketa: Optional[bool] = False
    reverse_side_printing: Optional[bool] = False
    reverse: Optional[bool] = False
    flip_side_printing: Optional[bool] = False
    nfc: Optional[bool] = False
    addons: Optional[List[str]] = None
    selected_addons: Optional[List[str]] = None
    options: Optional[dict] = None


class QuoteCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    shipping_address: str = Field(min_length=1, max_length=300)
    city: str = Field(min_length=1, max_length=100)
    postal_code: str = Field(min_length=1, max_length=30)
    country: str = Field(min_length=1, max_length=100)
    notes: Optional[str] = Field(default=None, max_length=2000)
    items: List[QuoteItemInput] = Field(min_length=1, max_length=100)
    client_quote_id: Optional[str] = Field(default=None, max_length=120)


class QuoteOffer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    amount: float = Field(ge=0, le=1000000)
    message: Optional[str] = Field(default=None, max_length=2000)
    expires_in_days: int = Field(default=7, ge=1, le=90)


class QuoteResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str
    status: str
    currency: str
    created_at: datetime
    updated_at: datetime
