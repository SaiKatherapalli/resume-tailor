"""
Tailoring jobs.

Tailoring takes 20-60 seconds, too long to keep an HTTP request waiting. So:
  POST /jobs/read-link  -> read the job description from a job link (the user checks it first)
  POST /jobs            -> 202 + job id, right away. The work starts in the background.
  GET  /jobs/{id}       -> poll until status is "done" or "failed"
  GET  /jobs/{id}/tex   -> download the LaTeX
  GET  /jobs/{id}/pdf   -> download the PDF (if the server has a LaTeX compiler)
  GET  /jobs            -> your recent jobs
  GET  /jobs/usage      -> how many jobs you have used today, and your limits
  DELETE /jobs/{id}
"""

from datetime import UTC, timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from sqlalchemy import case, func, select

from api.deps import DB, CurrentUser, GroqKey, get_current_user
from api.models import CareerBankRecord, JobStatus, TailorJob, now
from api.schemas import JobCreate, JobLinkOut, JobLinkRequest, JobOut, JobSummary, UsageOut
from api.worker import run_tailor_job
from core.config import get_settings
from core.job_page import JobPageError, fetch_job_posting
from core.latex import compile_pdf, find_compiler

router = APIRouter(prefix="/jobs", tags=["tailor jobs"])

USAGE_WINDOW = timedelta(days=1)  # the daily limit counts the last 24 hours, not "since midnight"


@router.post("/read-link", dependencies=[Depends(get_current_user)])
def read_job_link(body: JobLinkRequest) -> JobLinkOut:
    """Job link -> job description text (nothing is saved). Login is required, so strangers can't use
    the server to open web pages."""
    try:
        posting = fetch_job_posting(body.url)
    except JobPageError as e:
        raise HTTPException(422, str(e)) from None
    return JobLinkOut(job_description=posting.text, job_title=posting.title, company=posting.company)


@router.post("", status_code=status.HTTP_202_ACCEPTED)
def create_job(
    body: JobCreate, user: CurrentUser, db: DB, api_key: GroqKey, request: Request, tasks: BackgroundTasks
) -> JobOut:
    if db.scalar(select(CareerBankRecord.id).where(CareerBankRecord.user_id == user.id)) is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Save your career bank first (PUT /career-bank).")
    check_limits(db, user.id)

    job = TailorJob(user_id=user.id, job_description=body.job_description)
    db.add(job)
    db.commit()
    db.refresh(job)
    # Runs AFTER the response is sent. The user's key goes to the task in memory, never to the database.
    tasks.add_task(run_tailor_job, request.app.state.engine, job.id, api_key)
    return JobOut.model_validate(job)


@router.get("")
def list_jobs(user: CurrentUser, db: DB, limit: int = 20) -> list[JobSummary]:
    query = (
        select(TailorJob)
        .where(TailorJob.user_id == user.id)
        .order_by(TailorJob.created_at.desc())
        .limit(min(max(limit, 1), 100))
    )
    return [JobSummary.model_validate(j) for j in db.scalars(query)]


@router.get("/usage")  # must stay above "/{job_id}", or "usage" would be read as a job id
def usage(user: CurrentUser, db: DB) -> UsageOut:
    return get_usage(db, user.id)


@router.get("/{job_id}")
def get_job(job_id: str, user: CurrentUser, db: DB) -> JobOut:
    return JobOut.model_validate(own_job(db, job_id, user.id))


@router.get("/{job_id}/tex")
def download_tex(job_id: str, user: CurrentUser, db: DB) -> Response:
    job = finished_job(db, job_id, user.id)
    return Response(
        job.tex,
        media_type="application/x-tex",
        headers={"Content-Disposition": f'attachment; filename="resume-{job.id[:8]}.tex"'},
    )


@router.get("/{job_id}/pdf")
def download_pdf(job_id: str, user: CurrentUser, db: DB) -> Response:
    job = finished_job(db, job_id, user.id)
    if find_compiler() is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "PDF is not available. Download the .tex.")
    return Response(
        compile_pdf(job.tex),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="resume-{job.id[:8]}.pdf"'},
    )


@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_job(job_id: str, user: CurrentUser, db: DB) -> None:
    db.delete(own_job(db, job_id, user.id))
    db.commit()


# ------------------------------------------------------------------ helpers


def own_job(db: DB, job_id: str, user_id: str) -> TailorJob:
    """Another user's job gives 404, not 403: we don't even admit it exists."""
    job = db.get(TailorJob, job_id)
    if job is None or job.user_id != user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found.")
    return job


def finished_job(db: DB, job_id: str, user_id: str) -> TailorJob:
    job = own_job(db, job_id, user_id)
    if job.status != JobStatus.DONE:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Job is {job.status}, not done.")
    return job


def get_usage(db: DB, user_id: str) -> UsageOut:
    """The user's job counts against the limits, from a single query."""
    settings = get_settings()
    in_window = TailorJob.created_at >= now() - USAGE_WINDOW
    running = TailorJob.status.in_([JobStatus.QUEUED, JobStatus.RUNNING])
    used, active, oldest = db.execute(
        select(
            func.count(case((in_window, 1))),
            func.count(case((running, 1))),
            func.min(case((in_window, TailorJob.created_at))),
        ).where(TailorJob.user_id == user_id)
    ).one()

    next_slot_at = None
    if used >= settings.max_jobs_per_day and oldest is not None:
        # The window is rolling: a slot frees up when the oldest counted job turns 24 hours old.
        next_slot_at = oldest.replace(tzinfo=oldest.tzinfo or UTC) + USAGE_WINDOW
    return UsageOut(
        used_today=used,
        daily_limit=settings.max_jobs_per_day,
        active=active,
        max_active=settings.max_active_jobs_per_user,
        next_slot_at=next_slot_at,
    )


def check_limits(db: DB, user_id: str) -> None:
    """Each job costs LLM calls from a free quota, so every user gets a fair share."""
    usage = get_usage(db, user_id)
    if usage.active >= usage.max_active:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Wait for your running jobs to finish.")
    if usage.used_today >= usage.daily_limit:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Daily limit reached. Try again tomorrow.")
