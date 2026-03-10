"""
ESS model — Phase 2: weighted average. Phase 3: XGBoost.
"""

DEFAULT_WEIGHTS = {
    "click_speed": 0.15,
    "trade_frequency": 0.20,
    "loss_recovery": 0.25,
    "stop_loss_movement": 0.20,
    "win_streak_oversize": 0.10,
    "consecutive_loss": 0.10,
}


def compute_ess(signals: dict[str, dict]) -> tuple[int, dict[str, float]]:
    """
    Compute ESS from signal scores using weighted average.
    Returns (ess_score 0-100, breakdown dict).
    """
    breakdown = {}
    weighted_sum = 0.0

    for key, weight in DEFAULT_WEIGHTS.items():
        signal = signals.get(key, {"score": 0.5})
        score = signal.get("score", 0.5)
        breakdown[key] = score
        weighted_sum += score * weight

    ess_score = round(min(100, max(0, weighted_sum * 100)))
    return ess_score, breakdown
