from fastapi import APIRouter
from app.schemas.schemas import EssRequest, EssResponse
from app.models.ess_model import compute_ess

router = APIRouter()


@router.post("/compute-ess", response_model=EssResponse)
async def compute_ess_endpoint(request: EssRequest):
    """
    Compute ESS score from 6 signal scores.
    Phase 2: weighted average. Phase 3: XGBoost model.
    """
    signals_dict = {k: v.model_dump() for k, v in request.signals.items()}
    ess_score, breakdown = compute_ess(signals_dict)
    return EssResponse(ess_score=ess_score, breakdown=breakdown)
