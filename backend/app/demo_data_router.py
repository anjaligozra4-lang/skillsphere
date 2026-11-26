"""SkillSphere Demo & Test Data Management API Router.

Provides endpoints for marking, reviewing, keeping, archiving,
and safely deleting demo/test records.
"""
from __future__ import annotations

from typing import Any
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api import require_roles
from app.core.security import isoformat_utc
from app.database import get_db
from app.demo_data_service import (
    delete_records,
    inspect_entity_dependencies,
    list_records,
    mark_entity,
    search_available_entities,
    toggle_archive,
    toggle_keep,
    unmark_entity,
)
from app.models import DemoAuditLog, DemoRecordMetadata, User

demo_data_router = APIRouter(prefix="/api/demo-data", tags=["Demo Data Management"])


class MarkRecordRequest(BaseModel):
    entity_type: str = Field(..., description="Entity type: job, candidate, application, assessment, interview")
    entity_id: int
    tag: str = Field("demo", description="Tag label: demo, sample, qa")
    notes: str | None = None


class UnmarkRecordRequest(BaseModel):
    meta_id: int


class KeepRecordRequest(BaseModel):
    meta_id: int
    is_kept: bool


class ArchiveRecordsRequest(BaseModel):
    meta_ids: list[int]
    archive: bool = True


class PreviewImpactRequest(BaseModel):
    meta_ids: list[int] = Field(default_factory=list)
    entity_type: str | None = None
    entity_id: int | None = None


class DeleteRecordsRequest(BaseModel):
    meta_ids: list[int]
    confirm_text: str = Field(..., description="Confirmation text required for permanent deletion")
    permanent: bool = False


@demo_data_router.get("/records")
def get_demo_records(
    entity_type: str | None = Query(None),
    tag: str | None = Query(None),
    is_archived: bool | None = Query(None),
    is_kept: bool | None = Query(None),
    search: str | None = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    return list_records(
        db,
        entity_type=entity_type,
        tag=tag,
        is_archived=is_archived,
        is_kept=is_kept,
        search=search,
        limit=limit,
        offset=offset,
    )


@demo_data_router.get("/available-entities")
def get_available_entities(
    entity_type: str = Query(..., description="job, candidate, application, assessment, interview"),
    search: str | None = Query(None),
    limit: int = Query(20, ge=1, le=100),
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    return search_available_entities(db, entity_type=entity_type, search=search, limit=limit)


@demo_data_router.post("/mark")
def mark_demo_record(
    payload: MarkRecordRequest,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        meta = mark_entity(
            db,
            entity_type=payload.entity_type.lower(),
            entity_id=payload.entity_id,
            tag=payload.tag.lower(),
            notes=payload.notes,
            user=user,
        )
        return {
            "success": True,
            "message": f"Successfully marked {payload.entity_type} #{payload.entity_id} as '{payload.tag}'.",
            "meta_id": meta.id,
        }
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@demo_data_router.post("/unmark")
def unmark_demo_record(
    payload: UnmarkRecordRequest,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        unmark_entity(db, meta_id=payload.meta_id, user=user)
        return {
            "success": True,
            "message": "Removed Demo/QA label from record.",
        }
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@demo_data_router.post("/keep")
def set_record_kept(
    payload: KeepRecordRequest,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        meta = toggle_keep(db, meta_id=payload.meta_id, is_kept=payload.is_kept, user=user)
        status_txt = "marked as Kept (protected from bulk cleanup)" if meta.is_kept else "unmarked from Kept status"
        return {
            "success": True,
            "message": f"Record {meta.entity_type} #{meta.entity_id} is now {status_txt}.",
            "is_kept": meta.is_kept,
        }
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@demo_data_router.post("/archive")
def archive_demo_records(
    payload: ArchiveRecordsRequest,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    updated = toggle_archive(db, meta_ids=payload.meta_ids, archive=payload.archive, user=user)
    action_txt = "archived" if payload.archive else "restored"
    return {
        "success": True,
        "message": f"Successfully {action_txt} {len(updated)} record(s).",
        "affected_count": len(updated),
        "affected_ids": updated,
    }


@demo_data_router.post("/preview-impact")
def preview_record_impact(
    payload: PreviewImpactRequest,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    impacts = []
    has_blocked = False
    has_warnings = False

    if payload.entity_type and payload.entity_id:
        info = inspect_entity_dependencies(db, payload.entity_type, payload.entity_id)
        impacts.append(info)
        if not info.get("can_delete"):
            has_blocked = True
        if info.get("warnings"):
            has_warnings = True
    elif payload.meta_ids:
        for mid in payload.meta_ids:
            meta = db.get(DemoRecordMetadata, mid)
            if not meta:
                continue
            info = inspect_entity_dependencies(db, meta.entity_type, meta.entity_id)
            info["meta_id"] = meta.id
            info["is_kept"] = meta.is_kept
            if meta.is_kept:
                info["can_delete"] = False
                info["block_reason"] = "Record is marked as Kept and cannot be deleted."
                has_blocked = True
            elif not info.get("can_delete"):
                has_blocked = True
            if info.get("warnings"):
                has_warnings = True
            impacts.append(info)

    return {
        "impacts": impacts,
        "has_blocked": has_blocked,
        "has_warnings": has_warnings,
        "total_analyzed": len(impacts),
    }


@demo_data_router.post("/delete")
def delete_demo_records(
    payload: DeleteRecordsRequest,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if payload.permanent:
        expected = "CONFIRM PERMANENT DELETE"
        if payload.confirm_text.strip() != expected:
            raise HTTPException(
                400,
                f"Permanent deletion requires exact confirmation text: '{expected}'.",
            )

    result = delete_records(db, meta_ids=payload.meta_ids, user=user, permanent=payload.permanent)
    return {
        "success": True,
        "message": f"{'Permanently deleted' if payload.permanent else 'Archived'} {result['deleted_count']} record(s).",
        "result": result,
    }


@demo_data_router.get("/audit-logs")
def get_demo_audit_logs(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    logs = db.scalars(
        select(DemoAuditLog)
        .order_by(DemoAuditLog.created_at.desc(), DemoAuditLog.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()

    return [
        {
            "id": log.id,
            "action": log.action,
            "entity_type": log.entity_type,
            "entity_id": log.entity_id,
            "details": log.details,
            "performed_by": log.performed_by.full_name if log.performed_by else None,
            "created_at": isoformat_utc(log.created_at),
        }
        for log in logs
    ]
