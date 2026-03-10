from fastapi import APIRouter, HTTPException
from app.schemas.schemas import StrategyParseRequest, StrategyParseResponse
from app.models.strategy_parser import parse_strategy

router = APIRouter()


@router.post("/parse-strategy", response_model=StrategyParseResponse)
async def parse_strategy_endpoint(request: StrategyParseRequest):
    """
    Parse plain English strategy text into structured rules using GPT-4o.
    """
    try:
        result = parse_strategy(request.raw_text)
        return StrategyParseResponse(**result)
    except ValueError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Strategy parsing failed: {str(e)}")
