from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Category = Literal[
    "stock_out",
    "delivery_logistics",
    "product_quality",
    "pricing_scheme",
    "competitor_activity",
    "demand_feedback",
    "payment_credit",
    "other",
]

Sentiment = Literal["positive", "neutral", "negative"]

Urgency = Literal["high", "medium", "low"]

SKUCode = Literal[
    "EM-1001",
    "EM-1002",
    "EM-1003",
    "EM-1004",
    "EM-1005",
    "EM-1006",
    "EM-1007",
    "EM-1008",
    "EM-1009",
    "EM-1010",
    "EM-1011",
    "EM-1012",
    "EM-1013",
    "EM-1014",
    "EM-1015",
    "EM-1016",
    "EM-1017",
    "EM-1018",
    "EM-1019",
    "EM-1020",
    "EM-1021",
    "EM-1022",
    "EM-1023",
]


class NoteClassification(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    note_id: str = Field(min_length=1)
    category: Category
    sentiment: Sentiment
    urgency: Urgency
    sku_codes: list[SKUCode]
