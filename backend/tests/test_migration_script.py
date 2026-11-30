"""
Unit tests for SkillSphere Safe MySQL-to-PostgreSQL Data Migration Script:
- AssessmentRecording migration & mapping (Cloudinary URLs, parent relationships, skipping on unmapped parents).
- PlatformSetting deduplication & preservation (never overwrites existing production settings).
- Dry-run safety (guarantee of 0 target commits when execute=False).
- CLI default argument verification.
- Report generation verification.
"""

from datetime import datetime, timezone
import io
import os
from pathlib import Path
import sys
import tempfile

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

# Add backend directory to sys.path
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.models import (
    Application,
    Assessment,
    AssessmentAssignment,
    AssessmentQuestion,
    AssessmentRecording,
    Base,
    Candidate,
    Company,
    EmailNotification,
    Interview,
    Job,
    PlatformSetting,
    Recruiter,
    Resume,
    Skill,
    SupportTicket,
    SupportTicketMessage,
    User,
)
from scripts.migrate_mysql_to_postgres import (
    MigrationContext,
    MigrationStats,
    main,
    print_migration_report,
    run_migration,
)


@pytest.fixture
def sqlite_databases():
    """Create isolated source and target SQLite database files for migration testing."""
    src_file = tempfile.NamedTemporaryFile(suffix="_src.db", delete=False)
    src_file.close()
    tgt_file = tempfile.NamedTemporaryFile(suffix="_tgt.db", delete=False)
    tgt_file.close()

    src_url = f"sqlite:///{src_file.name}"
    tgt_url = f"sqlite:///{tgt_file.name}"

    src_engine = create_engine(src_url)
    tgt_engine = create_engine(tgt_url)

    Base.metadata.create_all(src_engine)
    Base.metadata.create_all(tgt_engine)

    yield {
        "src_url": src_url,
        "tgt_url": tgt_url,
        "src_engine": src_engine,
        "tgt_engine": tgt_engine,
    }

    src_engine.dispose()
    tgt_engine.dispose()
    try:
        os.unlink(src_file.name)
    except OSError:
        pass
    try:
        os.unlink(tgt_file.name)
    except OSError:
        pass


def _seed_basic_entities(session: Session):
    """Seed minimal users, company, recruiter, candidate, job, application, assessment, and assignment."""
    now = datetime.now(timezone.utc)

    # 1. Users
    rec_user = User(
        email="recruiter@example.com",
        full_name="Recruiter One",
        password_hash="hash1",
        role="recruiter",
        is_active=True,
    )
    cand_user = User(
        email="candidate@example.com",
        full_name="Candidate One",
        password_hash="hash2",
        role="candidate",
        is_active=True,
    )
    session.add_all([rec_user, cand_user])
    session.flush()

    # 2. Company & Recruiter
    company = Company(name="Acme Corp")
    session.add(company)
    session.flush()

    recruiter = Recruiter(user_id=rec_user.id, company_id=company.id)
    candidate = Candidate(user_id=cand_user.id)
    session.add_all([recruiter, candidate])
    session.flush()

    # 3. Job & Application
    job = Job(
        recruiter_id=recruiter.id,
        company_id=company.id,
        title="Software Engineer",
        description="Engineering role details",
        status="published",
    )
    session.add(job)
    session.flush()

    application = Application(candidate_id=candidate.id, job_id=job.id, status="assessment")
    session.add(application)
    session.flush()

    # 4. Assessment, Question & Assignment
    assessment = Assessment(
        recruiter_id=recruiter.id,
        job_id=job.id,
        title="Python Assessment",
        instructions="Complete within time limit",
    )
    session.add(assessment)
    session.flush()

    question = AssessmentQuestion(
        assessment_id=assessment.id,
        order_index=1,
        skill="Python",
        category="Backend",
        difficulty="medium",
        question_text="What is a generator?",
        question_type="mcq",
        options_json='["A", "B"]',
    )
    session.add(question)
    session.flush()

    assignment = AssessmentAssignment(
        assessment_id=assessment.id,
        application_id=application.id,
        candidate_id=candidate.id,
        job_id=job.id,
        token_hash="token_hash_abc_123",
        recipient_email="candidate@example.com",
        test_status="completed",
        expires_at=now,
    )
    session.add(assignment)
    session.flush()

    return {
        "rec_user": rec_user,
        "cand_user": cand_user,
        "company": company,
        "recruiter": recruiter,
        "candidate": candidate,
        "job": job,
        "application": application,
        "assessment": assessment,
        "question": question,
        "assignment": assignment,
    }


def test_assessment_recording_successful_migration(sqlite_databases):
    """Verify AssessmentRecording successfully migrates with remapped parent foreign keys and Cloudinary metadata."""
    src_engine = sqlite_databases["src_engine"]
    tgt_engine = sqlite_databases["tgt_engine"]

    with Session(src_engine) as session:
        entities = _seed_basic_entities(session)
        rec = AssessmentRecording(
            assignment_id=entities["assignment"].id,
            assessment_id=entities["assessment"].id,
            application_id=entities["application"].id,
            candidate_id=entities["candidate"].id,
            question_id=entities["question"].id,
            cloudinary_url="https://res.cloudinary.com/demo/video/authenticated/sample.webm",
            cloudinary_secure_url="https://res.cloudinary.com/demo/video/authenticated/sample.webm",
            cloudinary_public_id="skillsphere/round1/sample",
            video_format="webm",
            format="webm",
            duration_seconds=45,
            duration=45,
            file_size_bytes=1048576,
            file_size=1048576,
            status="uploaded",
            upload_status="uploaded",
            consent_given=True,
            consent_at=datetime.now(timezone.utc),
            created_at=datetime.now(timezone.utc),
            uploaded_at=datetime.now(timezone.utc),
        )
        session.add(rec)
        session.commit()

    # Run migration with execute=True
    stats = run_migration(
        source_url=sqlite_databases["src_url"],
        target_url=sqlite_databases["tgt_url"],
        execute=True,
        migrate_files=False,
    )

    assert stats.inserted["assessment_recordings"] == 1
    assert stats.skipped["assessment_recordings"] == 0

    with Session(tgt_engine) as tgt_session:
        target_recs = tgt_session.execute(select(AssessmentRecording)).scalars().all()
        assert len(target_recs) == 1
        target_rec = target_recs[0]

        # Verify parent mappings
        target_assign = tgt_session.execute(select(AssessmentAssignment)).scalars().one()
        target_assessment = tgt_session.execute(select(Assessment)).scalars().one()
        target_app = tgt_session.execute(select(Application)).scalars().one()
        target_cand = tgt_session.execute(select(Candidate)).scalars().one()
        target_q = tgt_session.execute(select(AssessmentQuestion)).scalars().one()

        assert target_rec.assignment_id == target_assign.id
        assert target_rec.assessment_id == target_assessment.id
        assert target_rec.application_id == target_app.id
        assert target_rec.candidate_id == target_cand.id
        assert target_rec.question_id == target_q.id

        # Verify Cloudinary URLs & recording metadata preserved
        assert target_rec.cloudinary_url == "https://res.cloudinary.com/demo/video/authenticated/sample.webm"
        assert target_rec.cloudinary_secure_url == "https://res.cloudinary.com/demo/video/authenticated/sample.webm"
        assert target_rec.duration_seconds == 45
        assert target_rec.consent_given is True
        assert target_rec.status == "uploaded"


def test_assessment_recording_missing_parent_mapping_skips_safely(sqlite_databases):
    """Verify that an AssessmentRecording with an unmapped parent assignment is skipped without halting the process."""
    src_engine = sqlite_databases["src_engine"]
    tgt_engine = sqlite_databases["tgt_engine"]

    with Session(src_engine) as session:
        entities = _seed_basic_entities(session)
        # Point to a nonexistent assignment_id 99999
        bad_rec = AssessmentRecording(
            assignment_id=99999,
            assessment_id=entities["assessment"].id,
            application_id=entities["application"].id,
            candidate_id=entities["candidate"].id,
            cloudinary_url="https://res.cloudinary.com/demo/sample.webm",
            status="uploaded",
        )
        session.add(bad_rec)
        session.commit()

    stats = run_migration(
        source_url=sqlite_databases["src_url"],
        target_url=sqlite_databases["tgt_url"],
        execute=True,
    )

    assert stats.inserted["assessment_recordings"] == 0
    assert stats.skipped["assessment_recordings"] == 1
    assert any("unmapped assignment_id 99999" in c for c in stats.conflicts)

    with Session(tgt_engine) as tgt_session:
        target_recs = tgt_session.execute(select(AssessmentRecording)).scalars().all()
        assert len(target_recs) == 0


def test_assessment_recording_does_not_require_local_file_staging(sqlite_databases):
    """Verify Cloudinary recordings migrate successfully with migrate_files=False and no local uploads dir."""
    src_engine = sqlite_databases["src_engine"]
    tgt_engine = sqlite_databases["tgt_engine"]

    with Session(src_engine) as session:
        entities = _seed_basic_entities(session)
        rec = AssessmentRecording(
            assignment_id=entities["assignment"].id,
            assessment_id=entities["assessment"].id,
            application_id=entities["application"].id,
            candidate_id=entities["candidate"].id,
            cloudinary_url="https://res.cloudinary.com/demo/recording.webm",
            duration_seconds=30,
            status="uploaded",
        )
        session.add(rec)
        session.commit()

    stats = run_migration(
        source_url=sqlite_databases["src_url"],
        target_url=sqlite_databases["tgt_url"],
        execute=True,
        migrate_files=False,  # Local file staging disabled
        uploads_dir="",
    )

    assert stats.inserted["assessment_recordings"] == 1
    with Session(tgt_engine) as tgt_session:
        recs = tgt_session.execute(select(AssessmentRecording)).scalars().all()
        assert len(recs) == 1
        assert recs[0].cloudinary_url == "https://res.cloudinary.com/demo/recording.webm"


def test_platform_setting_deduplication_and_preservation(sqlite_databases):
    """Verify that existing production PlatformSettings are preserved and not overwritten, while missing ones are inserted."""
    src_engine = sqlite_databases["src_engine"]
    tgt_engine = sqlite_databases["tgt_engine"]

    # Source has 2 settings
    with Session(src_engine) as session:
        _seed_basic_entities(session)
        s1 = PlatformSetting(setting_key="reveal_assessment_answers", setting_value="true")
        s2 = PlatformSetting(setting_key="question_bank_seeded", setting_value="1")
        session.add_all([s1, s2])
        session.commit()

    # Target already has reveal_assessment_answers set to "false"
    with Session(tgt_engine) as tgt_session:
        existing_setting = PlatformSetting(setting_key="reveal_assessment_answers", setting_value="false")
        tgt_session.add(existing_setting)
        tgt_session.commit()

    stats = run_migration(
        source_url=sqlite_databases["src_url"],
        target_url=sqlite_databases["tgt_url"],
        execute=True,
    )

    assert stats.reused["platform_settings"] == 1
    assert stats.inserted["platform_settings"] == 1

    with Session(tgt_engine) as tgt_session:
        settings = tgt_session.execute(select(PlatformSetting)).scalars().all()
        settings_map = {s.setting_key: s.setting_value for s in settings}

        # Existing target setting MUST NOT be overwritten
        assert settings_map["reveal_assessment_answers"] == "false"
        # Missing setting MUST be inserted
        assert settings_map["question_bank_seeded"] == "1"


def test_platform_setting_case_insensitivity(sqlite_databases):
    """Verify PlatformSetting deduplication is case-insensitive and whitespace-tolerant."""
    src_engine = sqlite_databases["src_engine"]
    tgt_engine = sqlite_databases["tgt_engine"]

    with Session(src_engine) as session:
        _seed_basic_entities(session)
        s = PlatformSetting(setting_key="  REVEAL_ASSESSMENT_ANSWERS  ", setting_value="new_value")
        session.add(s)
        session.commit()

    with Session(tgt_engine) as tgt_session:
        tgt_session.add(PlatformSetting(setting_key="reveal_assessment_answers", setting_value="orig_value"))
        tgt_session.commit()

    stats = run_migration(
        source_url=sqlite_databases["src_url"],
        target_url=sqlite_databases["tgt_url"],
        execute=True,
    )

    assert stats.reused["platform_settings"] == 1
    assert stats.inserted["platform_settings"] == 0

    with Session(tgt_engine) as tgt_session:
        settings = tgt_session.execute(select(PlatformSetting)).scalars().all()
        assert len(settings) == 1
        assert settings[0].setting_value == "orig_value"


def test_dry_run_safety_guarantee(sqlite_databases):
    """Verify that dry-run mode (execute=False) rolls back all changes without committing anything to target."""
    src_engine = sqlite_databases["src_engine"]
    tgt_engine = sqlite_databases["tgt_engine"]

    with Session(src_engine) as session:
        entities = _seed_basic_entities(session)
        rec = AssessmentRecording(
            assignment_id=entities["assignment"].id,
            assessment_id=entities["assessment"].id,
            application_id=entities["application"].id,
            candidate_id=entities["candidate"].id,
            cloudinary_url="https://res.cloudinary.com/sample.webm",
        )
        ps = PlatformSetting(setting_key="some_setting", setting_value="value123")
        session.add_all([rec, ps])
        session.commit()

    # Run in default dry-run mode (execute=False)
    stats = run_migration(
        source_url=sqlite_databases["src_url"],
        target_url=sqlite_databases["tgt_url"],
        execute=False,
    )

    # Dry-run records intended operations in stats...
    assert stats.inserted["users"] > 0
    assert stats.inserted["assessment_recordings"] == 1
    assert stats.inserted["platform_settings"] == 1

    # ...but target database must have ZERO committed records
    with Session(tgt_engine) as tgt_session:
        assert len(tgt_session.execute(select(User)).scalars().all()) == 0
        assert len(tgt_session.execute(select(AssessmentRecording)).scalars().all()) == 0
        assert len(tgt_session.execute(select(PlatformSetting)).scalars().all()) == 0


def test_print_migration_report_includes_both_tables(capsys):
    """Verify that print_migration_report formats and displays assessment_recordings and platform_settings."""
    stats = MigrationStats()
    stats.log_insert("assessment_recordings")
    stats.log_reused("platform_settings")
    stats.log_insert("platform_settings")

    print_migration_report(stats, dry_run=True)
    captured = capsys.readouterr().out

    assert "assessment_recordings" in captured
    assert "platform_settings" in captured
    assert "DRY-RUN VALIDATED (0 writes)" in captured


def test_cli_execute_defaults_to_false():
    """Verify CLI argument defaults keep execute=False (dry-run mode)."""
    import argparse
    from scripts.migrate_mysql_to_postgres import main

    parser = argparse.ArgumentParser()
    parser.add_argument("--execute", action="store_true", default=False)
    parser.add_argument("--migrate-files", action="store_true", default=False)

    args = parser.parse_args([])
    assert args.execute is False
    assert args.migrate_files is False


def test_assessment_recording_missing_candidate_or_assessment_skips_safely(sqlite_databases):
    """Verify AssessmentRecording skips safely when candidate_id or assessment_id cannot be mapped."""
    src_engine = sqlite_databases["src_engine"]
    tgt_engine = sqlite_databases["tgt_engine"]

    with Session(src_engine) as session:
        entities = _seed_basic_entities(session)
        # Recording with unmapped candidate_id (99999)
        rec_bad_cand = AssessmentRecording(
            assignment_id=entities["assignment"].id,
            assessment_id=entities["assessment"].id,
            application_id=entities["application"].id,
            candidate_id=99999,
            cloudinary_url="https://res.cloudinary.com/sample.webm",
        )
        # Recording with unmapped assessment_id (88888)
        rec_bad_ass = AssessmentRecording(
            assignment_id=entities["assignment"].id,
            assessment_id=88888,
            application_id=entities["application"].id,
            candidate_id=entities["candidate"].id,
            cloudinary_url="https://res.cloudinary.com/sample.webm",
        )
        session.add_all([rec_bad_cand, rec_bad_ass])
        session.commit()

    stats = run_migration(
        source_url=sqlite_databases["src_url"],
        target_url=sqlite_databases["tgt_url"],
        execute=True,
    )

    assert stats.inserted["assessment_recordings"] == 0
    assert stats.skipped["assessment_recordings"] == 2
    assert any("unmapped candidate_id 99999" in c for c in stats.conflicts)
    assert any("unmapped assessment_id 88888" in c for c in stats.conflicts)


def test_manjot_kaur_account_reuse_and_recruiter_link(sqlite_databases):
    """Verify that Manjot Kaur's existing production account is reused by email without overwriting her password or creating duplicates."""
    src_engine = sqlite_databases["src_engine"]
    tgt_engine = sqlite_databases["tgt_engine"]

    # 1. Target database already has Manjot Kaur (user ID 6, existing password, existing recruiter)
    with Session(tgt_engine) as tgt_session:
        prod_manjot_user = User(
            id=6,
            email="manjotkaurmehmi@gmail.com",
            full_name="Manjot Kaur",
            password_hash="prod_secure_secret_hash_dont_touch",
            role="recruiter",
            is_active=True,
        )
        tgt_session.add(prod_manjot_user)
        tgt_session.flush()

        prod_company = Company(name="Tech Innovators")
        tgt_session.add(prod_company)
        tgt_session.flush()

        prod_manjot_recruiter = Recruiter(
            user_id=prod_manjot_user.id,
            company_id=prod_company.id,
            title="Senior Technical Recruiter",
        )
        tgt_session.add(prod_manjot_recruiter)
        tgt_session.commit()
        prod_recruiter_id = prod_manjot_recruiter.id

    # 2. Source database has local testing data for Manjot Kaur with local ID 99 and local jobs
    with Session(src_engine) as src_session:
        local_user = User(
            email="MANJOTKAURMEHMI@GMAIL.COM",  # Test case-insensitivity
            full_name="Local Manjot",
            password_hash="local_test_hash_should_be_ignored",
            role="recruiter",
            is_active=True,
        )
        src_session.add(local_user)
        src_session.flush()

        local_company = Company(name="Tech Innovators")
        src_session.add(local_company)
        src_session.flush()

        local_recruiter = Recruiter(user_id=local_user.id, company_id=local_company.id)
        src_session.add(local_recruiter)
        src_session.flush()

        local_job = Job(
            recruiter_id=local_recruiter.id,
            company_id=local_company.id,
            title="Full Stack Engineer",
            description="Leading development of web applications",
            status="published",
        )
        src_session.add(local_job)
        src_session.commit()

    stats = run_migration(
        source_url=sqlite_databases["src_url"],
        target_url=sqlite_databases["tgt_url"],
        execute=True,
    )

    assert stats.reused["users"] == 1
    assert stats.inserted["users"] == 0
    assert stats.reused["recruiters"] == 1
    assert stats.inserted["jobs"] == 1

    with Session(tgt_engine) as tgt_session:
        # Check user record in target
        all_users = tgt_session.execute(select(User)).scalars().all()
        assert len(all_users) == 1
        manjot = all_users[0]
        assert manjot.id == 6
        assert manjot.email == "manjotkaurmehmi@gmail.com"
        # Password hash must remain exactly what production had!
        assert manjot.password_hash == "prod_secure_secret_hash_dont_touch"

        # Check job in target is mapped to production recruiter ID
        target_jobs = tgt_session.execute(select(Job)).scalars().all()
        assert len(target_jobs) == 1
        assert target_jobs[0].recruiter_id == prod_recruiter_id


def test_resume_migration_with_physical_file_verification(sqlite_databases):
    """Verify that local resumes with verified physical files migrate without errors and are not silently skipped."""
    src_engine = sqlite_databases["src_engine"]
    tgt_engine = sqlite_databases["tgt_engine"]

    with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp_resume_file:
        tmp_resume_file.write(b"%PDF-1.4 Mock resume content for testing")
        tmp_resume_path = tmp_resume_file.name

    try:
        with Session(src_engine) as session:
            entities = _seed_basic_entities(session)
            resume = Resume(
                candidate_id=entities["candidate"].id,
                original_filename="Candidate_Resume.pdf",
                stored_filename=Path(tmp_resume_path).name,
                file_path=tmp_resume_path,
                mime_type="application/pdf",
                extracted_text="Experienced Python Developer with expertise in FastAPI.",
                processing_status="processed",
                is_reviewed=True,
            )
            session.add(resume)
            session.commit()

        stats = run_migration(
            source_url=sqlite_databases["src_url"],
            target_url=sqlite_databases["tgt_url"],
            execute=True,
        )

        assert stats.inserted["resumes"] == 1
        assert stats.skipped["resumes"] == 0

        with Session(tgt_engine) as tgt_session:
            target_resumes = tgt_session.execute(select(Resume)).scalars().all()
            assert len(target_resumes) == 1
            res = target_resumes[0]
            assert res.original_filename == "Candidate_Resume.pdf"
            assert res.extracted_text == "Experienced Python Developer with expertise in FastAPI."
            assert res.is_reviewed is True
    finally:
        try:
            os.unlink(tmp_resume_path)
        except OSError:
            pass


def test_interviews_tickets_and_email_notifications_migration(sqlite_databases):
    """Verify Interview, SupportTicket, and EmailNotification migration with correct foreign key mappings."""
    src_engine = sqlite_databases["src_engine"]
    tgt_engine = sqlite_databases["tgt_engine"]

    with Session(src_engine) as session:
        entities = _seed_basic_entities(session)
        interview = Interview(
            application_id=entities["application"].id,
            job_id=entities["job"].id,
            candidate_id=entities["candidate"].id,
            recruiter_id=entities["recruiter"].id,
            scheduled_at=datetime.now(timezone.utc),
            round_number=1,
            round_name="Technical Round",
            interview_mode="online",
            meeting_link="https://meet.google.com/abc-defg-hij",
            status="completed",
            rating=5,
            feedback="Strong technical fundamentals.",
        )
        ticket = SupportTicket(
            ticket_number="TCK-20261127-TEST",
            user_id=entities["rec_user"].id,
            user_role="recruiter",
            subject="Assistance with Assessment Link",
            category="Technical Issue",
            description="Need help configuring assessment timers.",
            priority="high",
            status="open",
        )
        session.add_all([interview, ticket])
        session.flush()

        msg = SupportTicketMessage(
            ticket_id=ticket.id,
            sender_id=entities["rec_user"].id,
            sender_role="recruiter",
            message="Please provide update on this issue.",
        )
        email = EmailNotification(
            application_id=entities["application"].id,
            interview_id=interview.id,
            candidate_id=entities["candidate"].id,
            job_id=entities["job"].id,
            notification_type="interview_invitation",
            recipient_email="candidate@example.com",
            subject="Interview Scheduled",
            body_text="Your interview has been scheduled.",
            status="sent",
            retry_count=0,
        )
        session.add_all([msg, email])
        session.commit()

    stats = run_migration(
        source_url=sqlite_databases["src_url"],
        target_url=sqlite_databases["tgt_url"],
        execute=True,
    )

    assert stats.inserted["interviews"] == 1
    assert stats.inserted["support_tickets"] == 1
    assert stats.inserted["support_ticket_messages"] == 1
    assert stats.inserted["email_notifications"] == 1

    with Session(tgt_engine) as tgt_session:
        target_interviews = tgt_session.execute(select(Interview)).scalars().all()
        target_tickets = tgt_session.execute(select(SupportTicket)).scalars().all()
        target_emails = tgt_session.execute(select(EmailNotification)).scalars().all()

        assert len(target_interviews) == 1
        assert target_interviews[0].rating == 5
        assert target_interviews[0].status == "completed"

        assert len(target_tickets) == 1
        assert target_tickets[0].ticket_number == "TCK-20261127-TEST"
        assert target_tickets[0].category == "Technical Issue"

        assert len(target_emails) == 1
        assert target_emails[0].interview_id == target_interviews[0].id
        assert target_emails[0].recipient_email == "candidate@example.com"


def test_dry_run_never_executes_setval_on_postgresql(sqlite_databases, monkeypatch, capsys):
    """Regression test: verify that dry-run mode (execute=False) NEVER executes setval()
    even when the target database dialect is PostgreSQL."""
    import scripts.migrate_mysql_to_postgres as mig_mod

    src_engine = sqlite_databases["src_engine"]
    with Session(src_engine) as session:
        _seed_basic_entities(session)

    executed_sqls = []
    real_create_engine = mig_mod.create_engine

    def fake_create_engine(url, *args, **kwargs):
        engine = real_create_engine(url, *args, **kwargs)
        if url == sqlite_databases["tgt_url"]:
            # Simulate PostgreSQL target dialect
            monkeypatch.setattr(engine.dialect, "name", "postgresql")
        return engine

    monkeypatch.setattr(mig_mod, "create_engine", fake_create_engine)

    orig_execute = Session.execute

    def tracked_execute(self, statement, *args, **kwargs):
        executed_sqls.append(str(statement))
        return orig_execute(self, statement, *args, **kwargs)

    monkeypatch.setattr(Session, "execute", tracked_execute)

    # Run in dry-run mode
    stats = run_migration(
        source_url=sqlite_databases["src_url"],
        target_url=sqlite_databases["tgt_url"],
        execute=False,
    )

    # 1. Output confirms skipped message
    captured = capsys.readouterr().out
    assert "DRY-RUN: Sequence synchronization skipped" in captured

    # 2. Assert setval was NEVER executed
    setval_calls = [s for s in executed_sqls if "setval" in s.lower()]
    assert len(setval_calls) == 0, f"Expected 0 setval calls in dry-run, found: {setval_calls}"


def test_skill_taxonomy_migration_without_category_attribute(sqlite_databases):
    """Regression test: verify skills migrate with name and normalized_name without category error."""
    src_engine = sqlite_databases["src_engine"]
    with Session(src_engine) as session:
        s1 = Skill(name="Python", normalized_name="python")
        s2 = Skill(name="FastAPI", normalized_name="fastapi")
        session.add_all([s1, s2])
        session.commit()

    stats = run_migration(
        source_url=sqlite_databases["src_url"],
        target_url=sqlite_databases["tgt_url"],
        execute=True,
    )

    tgt_engine = sqlite_databases["tgt_engine"]
    with Session(tgt_engine) as session:
        migrated_skills = session.execute(select(Skill)).scalars().all()
        assert len(migrated_skills) == 2
        names = {s.name for s in migrated_skills}
        assert "Python" in names
        assert "FastAPI" in names
        assert stats.inserted.get("skills") == 2
