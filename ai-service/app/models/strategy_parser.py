"""
Strategy parser — GPT-4o powered extraction of structured trading rules.
"""

import json
import os
from openai import OpenAI


SYSTEM_PROMPT = """You are a trading strategy parser. Your job is to extract structured trading rules from plain English strategy descriptions.

You MUST return a JSON object with this EXACT structure:
{
  "rules_json": {
    "entry_conditions": {
      "allowed_start_time": "HH:MM",
      "allowed_end_time": "HH:MM",
      "setup_types": ["breakout", "breakdown", "reversal", "continuation", "range"],
      "volume_multiplier_min": 1.5
    },
    "exit_rules": {
      "stop_loss_pct": 1.0,
      "target_pct": 2.0,
      "trailing_stop": false,
      "stop_never_widen": true
    },
    "session_limits": {
      "max_trades_per_day": 5,
      "max_daily_loss_paise": 500000,
      "consecutive_loss_stop": 3
    },
    "skip_conditions": {
      "skip_days": [],
      "skip_if_vix_above": null
    }
  },
  "confidence": 0.85,
  "ambiguities": []
}

Rules:
- Times are in IST 24-hour format (HH:MM)
- Monetary values must be in paise (₹1 = 100 paise). If the user says ₹5000, output 500000.
- setup_types must be from: breakout, breakdown, reversal, continuation, range
- stop_loss_pct and target_pct are percentages (1.0 = 1%)
- confidence is 0-1 based on how unambiguous the input was
- ambiguities lists any rules that were unclear and what assumption you made
- skip_days can include: monday_open, expiry_day, budget_day, event_day
- If something is not mentioned, use sensible defaults and note it in ambiguities

Extract ONLY what the user explicitly states. For anything not specified, use these defaults and add to ambiguities:
- Time window: 09:30-15:00
- Setup types: breakout
- Volume: 1.5×
- Stop loss: 1.0%
- Target: 2.0%
- Trailing stop: false
- Stop never widen: true
- Max trades: 5/day
- Daily loss limit: ₹5000 (500000 paise)
- Consecutive loss stop: 3
- Skip days: none
- VIX: null"""


def parse_strategy(raw_text: str) -> dict:
    """
    Parse strategy text using GPT-4o.
    Returns parsed rules, confidence, and ambiguities.
    """
    api_key = os.environ.get("OPENAI_API_KEY")
    if not api_key:
        raise ValueError("OPENAI_API_KEY environment variable not set")

    client = OpenAI(api_key=api_key)

    response = client.chat.completions.create(
        model="gpt-4o",
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": raw_text},
        ],
        temperature=0.2,
        max_tokens=2000,
        response_format={"type": "json_object"},
    )

    content = response.choices[0].message.content
    if not content:
        raise ValueError("Empty response from OpenAI")

    return json.loads(content)
