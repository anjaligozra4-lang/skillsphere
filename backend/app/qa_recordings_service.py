"""SkillSphere QA Test Session Screen Recording Service.

Handles secure disk storage, file validation, metadata association,
filtering, retrieval, streaming, and safe deletion for QA recordings.
"""
from __future__ import annotations

import os
import shutil
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.security import isoformat_utc, utc_now
from app.models import QARecording, User

BACKEND_DIR = Path(__file__).resolve().parents[1]
QA_RECORDINGS_DIR = BACKEND_DIR / "uploads" / "qa_recordings"
QA_RECORDINGS_DIR.mkdir(parents=True, exist_ok=True)

MAX_RECORDING_SIZE_BYTES = 200 * 1024 * 1024  # 200 MB
ALLOWED_MIME_TYPES = {
    "video/webm",
    "video/mp4",
    "video/x-matroska",
    "video/ogg",
    "application/octet-stream",
}
ALLOWED_EXTENSIONS = {".webm", ".mp4", ".mkv", ".ogg"}


def save_recording_file(file: UploadFile) -> tuple[str, str, int, str]:
    """Validate and persist an uploaded QA recording file safely on disk."""
    original_filename = file.filename or "recording.webm"
    ext = Path(original_filename).suffix.lower() or ".webm"
    if ext not in ALLOWED_EXTENSIONS:
        ext = ".webm"

    content_type = file.content_type or "video/webm"
    if content_type not in ALLOWED_MIME_TYPES and not content_type.startswith("video/"):
        content_type = "video/webm"

    safe_filename = f"qa_rec_{uuid.uuid4().hex[:16]}_{int(utc_now().timestamp())}{ext}"
    dest_path = (QA_RECORDINGS_DIR / safe_filename).resolve()

    if not str(dest_path).startswith(str(QA_RECORDINGS_DIR.resolve())):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid destination path.",
        )

    file_size = 0
    try:
        with open(dest_path, "wb") as buffer:
            while chunk := file.file.read(1024 * 1024):
                file_size += len(chunk)
                if file_size > MAX_RECORDING_SIZE_BYTES:
                    buffer.close()
                    dest_path.unlink(missing_ok=True)
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"Recording file exceeds maximum allowed size ({MAX_RECORDING_SIZE_BYTES // (1024 * 1024)}MB).",
                    )
                buffer.write(chunk)
    except HTTPException:
        raise
    except Exception as exc:
        dest_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to store recording file: {exc}",
        ) from exc

    return safe_filename, str(dest_path), file_size, content_type


def create_qa_recording(
    db: Session,
    *,
    title: str,
    session_name: str,
    module_name: str,
    test_date: datetime | None = None,
    test_result: str = "Pass",
    duration_seconds: int = 0,
    notes: str | None = None,
    storage_type: str = "server",
    file_name: str | None = None,
    file_path: str | None = None,
    file_size_bytes: int = 0,
    mime_type: str = "video/webm",
    user_id: int | None = None,
) -> QARecording:
    """Create a new QA recording database record."""
    if not session_name or not session_name.strip():
        session_name = "QA Test Session"
    if not module_name or not module_name.strip():
        module_name = "General QA Audit"
    if not title or not title.strip():
        title = f"{module_name} - {session_name}"

    recording = QARecording(
        title=title.strip()[:150],
        session_name=session_name.strip()[:150],
        module_name=module_name.strip()[:120],
        test_date=test_date or utc_now(),
        test_result=test_result.strip()[:30] if test_result else "Pass",
        duration_seconds=max(0, duration_seconds),
        notes=notes.strip() if notes else None,
        storage_type=storage_type,
        file_name=file_name,
        file_path=file_path,
        file_size_bytes=file_size_bytes,
        mime_type=mime_type,
        created_by_user_id=user_id,
        created_at=utc_now(),
        updated_at=utc_now(),
    )
    db.add(recording)
    db.commit()
    db.refresh(recording)
    return recording


def list_qa_recordings(
    db: Session,
    *,
    module_name: str | None = None,
    test_result: str | None = None,
    search: str | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[QARecording]:
    """List QA recordings with optional filters."""
    query = select(QARecording).order_by(desc(QARecording.created_at))
    if module_name:
        query = query.where(QARecording.module_name.ilike(f"%{module_name}%"))
    if test_result:
        query = query.where(QARecording.test_result.ilike(test_result.strip()))
    if search:
        s = f"%{search.strip()}%"
        query = query.where(
            (QARecording.title.ilike(s))
            | (QARecording.session_name.ilike(s))
            | (QARecording.module_name.ilike(s))
            | (QARecording.notes.ilike(s))
        )
    return list(db.scalars(query.offset(offset).limit(limit)).all())


def get_qa_recording_by_id(db: Session, recording_id: int) -> QARecording | None:
    """Fetch single QA recording by primary key."""
    return db.scalar(select(QARecording).where(QARecording.id == recording_id))


def delete_qa_recording(db: Session, recording_id: int) -> bool:
    """Safely delete QA recording record and remove corresponding file from disk."""
    recording = get_qa_recording_by_id(db, recording_id)
    if not recording:
        return False

    # Safely remove file on disk if it exists
    if recording.file_path:
        target = Path(recording.file_path).resolve()
        if target.is_file() and str(target).startswith(str(QA_RECORDINGS_DIR.resolve())):
            try:
                target.unlink(missing_ok=True)
            except OSError:
                pass

    db.delete(recording)
    db.commit()
    return True


def serialize_qa_recording(recording: QARecording) -> dict[str, Any]:
    """Serialize QA recording instance to dictionary."""
    creator_name = None
    creator_email = None
    if recording.created_by:
        creator_name = getattr(recording.created_by, "name", None) or getattr(recording.created_by, "full_name", None)
        creator_email = getattr(recording.created_by, "email", None)

    return {
        "id": recording.id,
        "title": recording.title,
        "session_name": recording.session_name,
        "module_name": recording.module_name,
        "test_date": isoformat_utc(recording.test_date),
        "test_result": recording.test_result,
        "duration_seconds": recording.duration_seconds,
        "file_name": recording.file_name,
        "file_size_bytes": recording.file_size_bytes,
        "mime_type": recording.mime_type,
        "storage_type": recording.storage_type,
        "notes": recording.notes,
        "has_file": bool(recording.file_path and Path(recording.file_path).is_file()),
        "stream_url": f"/api/qa-recordings/{recording.id}/stream" if recording.file_path else None,
        "download_url": f"/api/qa-recordings/{recording.id}/download" if recording.file_path else None,
        "created_by_user_id": recording.created_by_user_id,
        "creator_name": creator_name,
        "creator_email": creator_email,
        "created_at": isoformat_utc(recording.created_at),
        "updated_at": isoformat_utc(recording.updated_at),
    }
