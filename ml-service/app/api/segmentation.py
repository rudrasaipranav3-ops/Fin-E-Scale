from fastapi import APIRouter, HTTPException

from app.schemas.segmentation import (
    SegmentationRequest,
    SegmentationResponse,
)


router = APIRouter(
    prefix="/segmentation",
    tags=["Customer Segmentation"],
)


@router.post(
    "/run",
    response_model=SegmentationResponse,
)
def segment_customers(
    request: SegmentationRequest,
):
    # Import the heavy clustering stack lazily so /health cold starts do not
    # wait for pandas, numpy, and scikit-learn to load.
    from app.services.segmentation_service import run_segmentation

    try:
        customers = [
            customer.model_dump()
            for customer in request.customers
        ]

        return run_segmentation(
            customers
        )

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error),
        ) from error

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail="Customer segmentation failed.",
        ) from error