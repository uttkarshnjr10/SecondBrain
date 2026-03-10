from pydantic import BaseModel, Field
from typing import Optional


class SignalInput(BaseModel):
    score: float = Field(ge=0, le=1)
    raw_value: float


class EssRequest(BaseModel):
    signals: dict[str, SignalInput]


class EssResponse(BaseModel):
    ess_score: int = Field(ge=0, le=100)
    breakdown: dict[str, float]


class StrategyParseRequest(BaseModel):
    raw_text: str = Field(min_length=10, max_length=5000)


class EntryConditions(BaseModel):
    allowed_start_time: str
    allowed_end_time: str
    setup_types: list[str]
    volume_multiplier_min: float


class ExitRules(BaseModel):
    stop_loss_pct: float
    target_pct: float
    trailing_stop: bool
    stop_never_widen: bool


class SessionLimits(BaseModel):
    max_trades_per_day: int
    max_daily_loss_paise: int
    consecutive_loss_stop: int


class SkipConditions(BaseModel):
    skip_days: list[str]
    skip_if_vix_above: Optional[float] = None


class StrategyRules(BaseModel):
    entry_conditions: EntryConditions
    exit_rules: ExitRules
    session_limits: SessionLimits
    skip_conditions: SkipConditions


class StrategyParseResponse(BaseModel):
    rules_json: StrategyRules
    confidence: float = Field(ge=0, le=1)
    ambiguities: list[str]
