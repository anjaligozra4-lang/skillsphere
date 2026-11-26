"""SkillSphere Admin Data Classification Analyzer API Router.

Strictly read-only endpoints providing automated database scanning,
heuristic classification (Protected Real, Likely Test, Needs Review),
filtering, and downloadable CSV audit reports.
Guarded by Admin-only authorization.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api import require_roles
from app.classification_analyzer_service import (
    generate_classification_csv,
    get_user_classification_evidence,
    scan_and_classify_accounts,
)
from app.core.security import utc_now
from app.database import get_db
from app.models import User

classification_analyzer_router = APIRouter(
    prefix="/api/admin/data-classification",
    tags=["Admin Data Classification Analyzer"],
)


@classification_analyzer_router.get("/scan", response_model=dict[str, Any])
def scan_classification(
    classification: str | None = Query(None, description="Filter by classification: Protected Real, Likely Test, Needs Review"),
    role: str | None = Query(None, description="Filter by user role: candidate, recruiter, admin"),
    confidence: str | None = Query(None, description="Filter by confidence level: High, Medium, Low"),
    search: str | None = Query(None, description="Keyword search in email, name, user ID, or reasons"),
    limit: int = Query(50, ge=1, le=500, description="Items per page"),
    offset: int = Query(0, ge=0, description="Pagination offset"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> dict[str, Any]:
    """Execute automated read-only classification analysis across all accounts. Restricted to Admins."""
    return scan_and_classify_accounts(
        db,
        classification_filter=classification,
        role_filter=role,
        confidence_filter=confidence,
        search=search,
        limit=limit,
        offset=offset,
    )


@classification_analyzer_router.get("/export")
def export_classification(
    classification: str | None = Query(None, description="Filter by classification"),
    role: str | None = Query(None, description="Filter by user role"),
    confidence: str | None = Query(None, description="Filter by confidence level"),
    search: str | None = Query(None, description="Keyword search"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> Response:
    """Download the complete classification audit report as an RFC-4180 CSV spreadsheet. Restricted to Admins."""
    csv_content = generate_classification_csv(
        db,
        classification_filter=classification,
        role_filter=role,
        confidence_filter=confidence,
        search=search,
    )
    date_str = utc_now().strftime("%Y%m%d_%H%M%S")
    filename = f"skillsphere_data_classification_report_{date_str}.csv"

    return Response(
        content=csv_content,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f"attachment; filename={filename}",
            "Cache-Control": "no-cache, no-store, must-revalidate",
        },
    )


@classification_analyzer_router.get("/accounts/{user_id}/evidence", response_model=dict[str, Any])
@classification_analyzer_router.get("/evidence/{user_id}", response_model=dict[str, Any])
def get_account_evidence(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> dict[str, Any]:
    """Retrieve deep multi-factor classification evidence for a specific account. Strictly read-only."""
    evidence = get_user_classification_evidence(db, user_id)
    if not evidence:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User account #{user_id} not found.",
        )
    return evidence

