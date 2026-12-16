from datetime import date
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Query, Response, UploadFile
from starlette.concurrency import run_in_threadpool

from business_setup.utils import get_catalog as business_catalog
from validation import flow, utils

# Every request first makes sure the record-edit, comment and audit tables exist (a no-op after the first time).
router = APIRouter(prefix="/validation", tags=["Validation"], dependencies=[Depends(utils.ensure_tables)])


@router.get("/catalog")
def get_catalog(user=Depends(utils.validation_viewer)):
    return business_catalog()


@router.get("/fields")
def get_fields(user=Depends(utils.validation_viewer)):
    return utils.get_fields()


@router.post("/runs", status_code=201)
async def create_run(file: UploadFile = File(...), gpo: str | None = Form(default=None),
                     mode: Literal["Validate all", "Step by step"] = Form(default="Validate all"),
                     user=Depends(utils.validation_runner)):
    content = await file.read(utils.MAX_FILE_BYTES + 1)
    return await run_in_threadpool(utils.create_run, file.filename, content, gpo, user, mode)


RunSort = Literal["batch", "file", "gpo", "user", "date", "rows"]


def run_filters(q: str | None = Query(None, max_length=100), filters: str | None = Query(None, max_length=4000),
                date_from: date | None = None, date_to: date | None = None):
    return utils.RunFilters(q=q, columns=utils.parse_run_filters(filters), date_from=date_from, date_to=date_to)


@router.get("/runs")
def list_runs(page: int = Query(1, ge=1), size: int = Query(25, ge=1, le=100), sort: RunSort = "batch", desc: bool = True,
              f: utils.RunFilters = Depends(run_filters), user=Depends(utils.validation_viewer)):
    return utils.list_runs(page, size, f, sort, desc)


@router.get("/runs/export")
def export_runs(fmt: Literal["xlsx", "csv"] = Query("xlsx", alias="format"), sort: RunSort = "batch", desc: bool = True,
                f: utils.RunFilters = Depends(run_filters), user=Depends(utils.validation_viewer)):
    name, content = utils.export_runs(fmt, user, f, sort, desc)
    return file_response(name, content, fmt)


def file_response(name, content, fmt):
    media = "text/csv; charset=utf-8" if fmt == "csv" else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    return Response(content, media_type=media, headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/unfinished")
def unfinished_batch(user=Depends(utils.validation_runner)):
    """The signed-in person's latest batch that isn't staged yet, to resume where they left off."""
    return flow.unfinished(user)


@router.get("/gpos")
def list_gpos(user=Depends(utils.validation_viewer)):
    """GPOs for the upload step: the ones set up in Business setup plus any used on an earlier batch."""
    from business_setup.utils import list_gpos as business_gpos
    return business_gpos()


@router.get("/template")
def roster_template(user=Depends(utils.validation_viewer)):
    name, content = flow.roster_template()
    return file_response(name, content, "xlsx")


@router.get("/runs/{run_id}/flow")
def get_flow(run_id: int, user=Depends(utils.validation_viewer)):
    return flow.get_flow(run_id)


@router.post("/runs/{run_id}/checks", status_code=202)
def run_checks(run_id: int, body: flow.ChecksIn, background: BackgroundTasks, user=Depends(utils.validation_runner)):
    if flow.run_checks(run_id, body, user):
        background.add_task(utils.execute_run, run_id)
    return flow.get_flow(run_id)


@router.post("/runs/{run_id}/checks/{key}/rerun", status_code=202)
def rerun_check(run_id: int, key: str, background: BackgroundTasks, user=Depends(utils.validation_runner)):
    if flow.rerun_check(run_id, key, user):
        background.add_task(utils.execute_run, run_id)
    return flow.get_flow(run_id)


@router.get("/runs/{run_id}/review")
def get_review(run_id: int, user=Depends(utils.validation_viewer)):
    return flow.get_review(run_id)


@router.put("/runs/{run_id}/review")
def decide(run_id: int, body: flow.DecisionsIn, user=Depends(utils.validation_editor)):
    return flow.decide(run_id, body, user)


@router.post("/runs/{run_id}/stage")
def stage(run_id: int, user=Depends(utils.validation_runner)):
    return flow.stage(run_id, user)


@router.put("/runs/{run_id}/gpo-mapping")
def save_gpo_mapping(run_id: int, body: utils.MappingIn, user=Depends(utils.validation_runner)):
    return flow.save_run_gpo_mapping(run_id, body, user)


@router.get("/runs/{run_id}")
def get_run(run_id: int, user=Depends(utils.validation_viewer)):
    return utils.get_run(run_id)


@router.put("/runs/{run_id}/mapping")
def save_mapping(run_id: int, body: utils.MappingIn, user=Depends(utils.validation_runner)):
    return utils.save_mapping(run_id, body, user)


@router.post("/runs/{run_id}/start", status_code=202)
def start_run(run_id: int, background: BackgroundTasks, user=Depends(utils.validation_runner)):
    run = utils.start_run(run_id, user)
    background.add_task(utils.execute_run, run_id)
    return run


@router.post("/runs/{run_id}/rerun", status_code=202)
def rerun(run_id: int, background: BackgroundTasks, user=Depends(utils.validation_runner)):
    run = utils.rerun(run_id, user)
    background.add_task(utils.execute_run, run["run_id"])
    return run


RowTag = Literal["valid", "needs", "updated", "cotover", "excluded", "skipped", "errors", "pending"]


@router.get("/runs/{run_id}/rows")
def list_rows(run_id: int, page: int = Query(1, ge=1), size: int = Query(100, ge=1, le=500), match: str | None = None,
              cot: str | None = None, status: Literal["Pending", "Skipped", "Done", "Error"] | None = None,
              review: bool | None = None, q: str | None = Query(None, max_length=100), changed: bool | None = None,
              tag: RowTag | None = None, user=Depends(utils.validation_viewer)):
    return utils.list_rows(run_id, page, size, match, cot, status, review, q, changed, tag)


@router.get("/runs/{run_id}/export")
def export_rows(run_id: int, fmt: Literal["xlsx", "csv"] = Query("xlsx", alias="format"), match: str | None = None,
                cot: str | None = None, status: Literal["Pending", "Skipped", "Done", "Error"] | None = None,
                review: bool | None = None, q: str | None = Query(None, max_length=100), changed: bool | None = None,
                user=Depends(utils.validation_viewer)):
    name, content = utils.export_rows(run_id, fmt, user, match, cot, status, review, q, changed)
    return file_response(name, content, fmt)


RecordResult = Literal["all", "review", "auto", "changed", "valid", "needs", "updated", "cotover", "excluded", "skipped", "errors",
                       "pending", "Skipped", "Error", "Pending"]


def record_query(sort: str | None = Query(None, max_length=80), desc: bool = False, result: RecordResult = "all",
                 q: str | None = Query(None, max_length=100), filters: str | None = Query(None, max_length=4000)):
    return utils.RecordQuery(sort=sort, desc=desc, result=result, q=q, filters=utils.parse_filters(filters))


@router.get("/runs/{run_id}/records/columns")
def record_columns(run_id: int, user=Depends(utils.validation_viewer)):
    return utils.get_record_columns(run_id)


@router.get("/runs/{run_id}/records/export")
def export_records(run_id: int, fmt: Literal["xlsx", "csv"] = Query("xlsx", alias="format"),
                   query: utils.RecordQuery = Depends(record_query), user=Depends(utils.validation_viewer)):
    name, content = utils.export_records(run_id, fmt, user, query)
    return file_response(name, content, fmt)


@router.get("/runs/{run_id}/records")
def list_records(run_id: int, page: int = Query(1, ge=1), size: int = Query(50, ge=1, le=200),
                 query: utils.RecordQuery = Depends(record_query), user=Depends(utils.validation_viewer)):
    return utils.list_records(run_id, page, size, query)


@router.get("/runs/{run_id}/rows/{row_no}")
def get_row(run_id: int, row_no: int, user=Depends(utils.validation_viewer)):
    return utils.get_row(run_id, row_no)


@router.patch("/runs/{run_id}/rows/{row_no}")
def edit_row(run_id: int, row_no: int, body: utils.RowEditIn, user=Depends(utils.validation_editor)):
    return utils.edit_row(run_id, row_no, body, user)


@router.post("/runs/{run_id}/rows/{row_no}/comments", status_code=201)
def add_comment(run_id: int, row_no: int, body: utils.CommentIn, user=Depends(utils.validation_viewer)):
    return utils.add_comment(run_id, row_no, body, user)


@router.put("/runs/{run_id}/rows/{row_no}/comments/{comment_id}")
def edit_comment(run_id: int, row_no: int, comment_id: int, body: utils.CommentIn, user=Depends(utils.validation_viewer)):
    return utils.edit_comment(run_id, row_no, comment_id, body, user)


@router.delete("/runs/{run_id}/rows/{row_no}/comments/{comment_id}")
def delete_comment(run_id: int, row_no: int, comment_id: int, user=Depends(utils.validation_viewer)):
    return utils.delete_comment(run_id, row_no, comment_id, user)


@router.get("/runs/{run_id}/audit")
def run_audit(run_id: int, user=Depends(utils.validation_viewer)):
    return utils.run_audit(run_id)


@router.post("/test-record")
def test_record(body: utils.TestRecordIn, user=Depends(utils.admin_viewer)):
    return utils.test_record(body)
