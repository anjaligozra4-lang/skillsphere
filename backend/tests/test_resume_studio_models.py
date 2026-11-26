import importlib.util
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, event, inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import (
    Candidate,
    Company,
    Job,
    Recruiter,
    Resume,
    ResumeAnalysis,
    ResumeStudioArtifact,
    ResumeStudioDocument,
    ResumeStudioSuggestion,
    User,
)


def _create_candidate(db, email: str) -> Candidate:
    user = User(
        email=email,
        password_hash="test-hash",
        role="candidate",
        full_name=email.split("@")[0],
    )
    candidate = Candidate(user=user)
    db.add(candidate)
    db.flush()
    return candidate


def test_resume_studio_models_create_and_relationships(database):
    with database() as db:
        candidate = _create_candidate(db, "studio-owner@example.com")
        source_resume = Resume(
            candidate_id=candidate.id,
            original_filename="source.pdf",
            stored_filename="source-uuid.pdf",
            file_path="/private/uploads/source-uuid.pdf",
            mime_type="application/pdf",
            extracted_data="{}",
        )
        document = ResumeStudioDocument(
            candidate=candidate,
            source_resume=source_resume,
            title="Backend Engineer Resume",
            content={"summary": "Backend engineer", "experience": []},
            selected_template="classic",
        )
        suggestion = ResumeStudioSuggestion(
            candidate=candidate,
            document=document,
            section="summary",
            original_text="Backend engineer",
            suggested_text="Backend engineer with API development experience",
            explanation="Adds specific, supported context.",
        )
        artifact = ResumeStudioArtifact(
            candidate=candidate,
            document=document,
            version=1,
            template="classic",
            output_format="pdf",
            storage_key="candidate-1/document-1/version-1/resume.pdf",
        )
        db.add_all([source_resume, document, suggestion, artifact])
        db.commit()

        db.expire_all()
        saved = db.scalar(select(ResumeStudioDocument).where(ResumeStudioDocument.id == document.id))
        assert saved is not None
        assert saved.candidate.id == candidate.id
        assert saved.source_resume.id == source_resume.id
        assert saved.content == {"summary": "Backend engineer", "experience": []}
        assert saved.current_version == 1
        assert saved.suggestions[0].status == "pending"
        assert saved.suggestions[0].candidate.id == candidate.id
        assert saved.artifacts[0].storage_key.endswith("resume.pdf")
        assert saved.artifacts[0].candidate.id == candidate.id
        assert [item.id for item in saved.candidate.resume_studio_documents] == [saved.id]


def test_studio_children_cannot_be_associated_with_another_candidates_document(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'studio_ownership.db'}")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _record):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    test_session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with test_session() as db:
        owner = _create_candidate(db, "studio-owner-2@example.com")
        other = _create_candidate(db, "studio-other@example.com")
        document = ResumeStudioDocument(
            candidate=owner,
            title="Owner document",
            content={"skills": []},
        )
        db.add(document)
        db.commit()
        document_id = document.id
        other_candidate_id = other.id

        invalid_suggestion = ResumeStudioSuggestion(
            document_id=document_id,
            candidate_id=other_candidate_id,
            section="skills",
            original_text="",
            suggested_text="Python",
            explanation="Suggested skill",
        )
        db.add(invalid_suggestion)
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()

        invalid_artifact = ResumeStudioArtifact(
            document_id=document_id,
            candidate_id=other_candidate_id,
            version=1,
            template="classic",
            output_format="pdf",
            storage_key="another-candidate/private.pdf",
        )
        db.add(invalid_artifact)
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()
    engine.dispose()


def test_resume_and_job_match_models_remain_usable(database):
    with database() as db:
        candidate = _create_candidate(db, "resume-regression@example.com")
        recruiter_user = User(
            email="resume-regression-recruiter@example.com",
            password_hash="test-hash",
            role="recruiter",
            full_name="Test Recruiter",
        )
        company = Company(name="Resume Regression Co")
        recruiter = Recruiter(user=recruiter_user, company=company)
        job = Job(
            recruiter=recruiter,
            company=company,
            title="Python Engineer",
            description="Build Python services.",
            status="published",
        )
        resume = Resume(
            candidate_id=candidate.id,
            original_filename="candidate.pdf",
            stored_filename="candidate-uuid.pdf",
            file_path="/private/uploads/candidate-uuid.pdf",
            mime_type="application/pdf",
            extracted_text="Python API development",
            extracted_data='{"skills": ["Python"]}',
        )
        db.add_all([recruiter_user, company, recruiter, job, resume])
        db.flush()
        analysis = ResumeAnalysis(
            resume_id=resume.id,
            job_id=job.id,
            candidate_id=candidate.id,
            match_percentage=82.5,
            matched_skills='["Python"]',
            missing_skills="[]",
            recommendations="[]",
        )
        db.add(analysis)
        db.commit()

        assert db.get(Resume, resume.id).extracted_text == "Python API development"
        saved_analysis = db.get(ResumeAnalysis, analysis.id)
        assert float(saved_analysis.match_percentage) == 82.5
        assert saved_analysis.resume_id == resume.id
        assert saved_analysis.job_id == job.id


def test_resume_studio_migration_upgrade_preserves_existing_rows(tmp_path):
    database_path = tmp_path / "pre_studio.db"
    engine = create_engine(f"sqlite:///{database_path}")
    migration_path = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "e921f7c4b6a1_add_resume_studio_foundation.py"
    )
    spec = importlib.util.spec_from_file_location("resume_studio_migration", migration_path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)

    with engine.begin() as connection:
        connection.exec_driver_sql("PRAGMA foreign_keys=ON")
        connection.exec_driver_sql("CREATE TABLE candidates (id INTEGER PRIMARY KEY)")
        connection.exec_driver_sql("CREATE TABLE resumes (id INTEGER PRIMARY KEY)")
        connection.exec_driver_sql("INSERT INTO candidates (id) VALUES (41)")
        connection.exec_driver_sql("INSERT INTO resumes (id) VALUES (73)")

        migration.op = Operations(MigrationContext.configure(connection))
        migration.upgrade()

        table_names = set(inspect(connection).get_table_names())
        assert {
            "resume_studio_documents",
            "resume_studio_suggestions",
            "resume_studio_artifacts",
        }.issubset(table_names)
        assert connection.scalar(text("SELECT id FROM candidates WHERE id = 41")) == 41
        assert connection.scalar(text("SELECT id FROM resumes WHERE id = 73")) == 73

        document_columns = {column["name"] for column in inspect(connection).get_columns("resume_studio_documents")}
        assert {
            "candidate_id",
            "title",
            "content",
            "selected_template",
            "source_resume_id",
            "current_version",
            "created_at",
            "updated_at",
        }.issubset(document_columns)

    engine.dispose()
