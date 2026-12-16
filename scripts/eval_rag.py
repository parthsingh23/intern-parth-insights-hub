import argparse
import json
import logging
import re
import sys
import time
from pathlib import Path
from typing import Any

import openpyxl

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.database.session import SessionLocal  # noqa: E402
from backend.app.llm.client import LLMClient  # noqa: E402
from backend.app.models.user import User  # noqa: E402
from backend.app.repositories.postgres_sales_repository import (  # noqa: E402
    PostgresSalesRepository,
)
from backend.app.schemas.chat import ChatMessage  # noqa: E402
from backend.app.services.chat_service import stream_chat_events  # noqa: E402
from backend.app.services.rag_service import (  # noqa: E402
    get_embedding_model,
    search_docs,
)
from backend.app.services.sales_service import SalesService  # noqa: E402

DEFAULT_EVAL_WORKBOOK = Path("D:/week10-inputs/week10_rag_eval_set.xlsx")
VALID_DOCS = {
    "distributor_trade_policy.md",
    "returns_and_claims_policy.md",
    "product_catalogue.md",
    "scheme_calendar_fy2026_27.md",
    "field_sales_handbook.md",
}

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
)
logger = logging.getLogger(__name__)


def load_eval_workbook(
    workbook_path: Path,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    wb = openpyxl.load_workbook(workbook_path, data_only=True)
    eval_ws = wb["eval_questions"]
    eval_headers = [
        c for c in next(eval_ws.iter_rows(min_row=1, max_row=1, values_only=True))
    ]
    eval_rows = []
    for row in eval_ws.iter_rows(min_row=2, values_only=True):
        if any(v is not None for v in row):
            eval_rows.append(dict(zip(eval_headers, row, strict=True)))

    mixed_ws = wb["mixed_tool_questions"]
    mixed_headers = [
        c for c in next(mixed_ws.iter_rows(min_row=1, max_row=1, values_only=True))
    ]
    mixed_rows = []
    for row in mixed_ws.iter_rows(min_row=2, values_only=True):
        if any(v is not None for v in row):
            mixed_rows.append(dict(zip(mixed_headers, row, strict=True)))

    return eval_rows, mixed_rows


def _split_semicolon(value: str | None) -> list[str]:
    if not value:
        return []
    return [part.strip() for part in str(value).split(";") if part.strip()]


def _normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", text.lower()).strip()


def _check_key_facts(
    question_id: str,
    qtype: str,
    answer: str,
    key_facts_raw: str | None,
) -> bool:
    norm = _normalize_text(answer)
    if qtype == "not_in_docs":
        has_abstention = "could not find" in norm
        if not has_abstention:
            return False
        if question_id == "R24" and re.search(r"rs\.?\s*\d{3,}", norm):
            return False
        if question_id == "R25" and re.search(r"rs\.?\s*\d+", norm):
            return False
        return True

    facts = _split_semicolon(key_facts_raw)
    if not facts:
        return bool(norm)

    for fact in facts:
        tokens = [
            tok
            for tok in re.split(r"[^a-z0-9,%.]+", fact.lower())
            if tok and tok not in {"a", "an", "the", "of", "and", "or", "over"}
        ]
        if not tokens:
            continue
        matched = sum(1 for tok in tokens if tok in norm)
        if matched < max(1, (len(tokens) + 1) // 2):
            return False
    return True


def _check_citations(
    qtype: str,
    answer: str,
    retrieved_citations: list[dict[str, Any]],
    expected_docs: list[str],
) -> bool:
    if qtype == "not_in_docs":
        return True

    inline_docs = set(re.findall(r"([a-z0-9_]+\.md)", answer.lower()))
    retrieved_docs = {str(c.get("document", "")).lower() for c in retrieved_citations}
    all_cited = inline_docs | retrieved_docs

    if any(doc not in VALID_DOCS for doc in inline_docs):
        return False

    return any(exp.lower() in all_cited for exp in expected_docs)


def _llm_judge_answer(
    llm_client: LLMClient,
    question: str,
    expected_answer: str,
    key_facts: str | None,
    actual_answer: str,
) -> bool:
    prompt = (
        "You are grading a RAG assistant's answer against an expected answer.\n"
        f"Question: {question}\n"
        f"Expected answer: {expected_answer}\n"
        f"Required key facts: {key_facts or 'N/A'}\n"
        f"Assistant answer: {actual_answer}\n\n"
        'Return JSON only: {"correct": true} or {"correct": false}. '
        "Mark true only if all required key facts or abstention match."
    )
    resp = llm_client.chat(
        messages=[{"role": "user", "content": prompt}],
        task="chat",
        temperature=0.0,
        format="json",
    )
    try:
        parsed = json.loads(resp.content)
        return bool(parsed.get("correct", False))
    except Exception:
        return False


def _run_chat_question(
    question: str,
    user: User,
    sales_service: SalesService,
    llm_client: LLMClient,
    db: Any,
) -> dict[str, Any]:
    start = time.perf_counter()
    tokens: list[str] = []
    tools_used: list[str] = []
    citations: list[dict[str, Any]] = []
    sql_queries: list[str] = []
    errors: list[str] = []

    for chunk in stream_chat_events(
        user=user,
        messages=[ChatMessage(role="user", content=question)],
        sales_service=sales_service,
        llm_client=llm_client,
        db=db,
        readonly_session_factory=SessionLocal,
    ):
        for line in chunk.splitlines():
            if not line.startswith("data: "):
                continue
            event = json.loads(line[6:])
            etype = event.get("type")
            if etype == "token":
                tokens.append(event.get("content", ""))
            elif etype == "tool":
                tools_used.append(str(event.get("name", "")))
            elif etype == "citations":
                citations = event.get("citations", [])
            elif etype == "sql":
                sql_queries.append(str(event.get("sql", "")))
            elif etype == "error":
                errors.append(str(event.get("message", "")))

    latency_ms = round((time.perf_counter() - start) * 1000, 1)
    return {
        "answer": "".join(tokens).strip(),
        "tools_used": tools_used,
        "citations": citations,
        "sql_queries": sql_queries,
        "errors": errors,
        "latency_ms": latency_ms,
    }


def evaluate_retrieval(
    eval_rows: list[dict[str, Any]],
    k: int,
    db: Any,
    model: Any,
) -> dict[str, Any]:
    answerable = [r for r in eval_rows if r["type"] != "not_in_docs"]
    doc_hits = 0
    all_doc_hits = 0
    latencies: list[float] = []
    details: list[dict[str, Any]] = []

    for row in answerable:
        expected_docs = _split_semicolon(row.get("source_doc"))
        start = time.perf_counter()
        results = search_docs(str(row["question"]), k=k, db=db, model=model)
        lat_ms = round((time.perf_counter() - start) * 1000, 2)
        latencies.append(lat_ms)

        retrieved_docs = [r["document"] for r in results]
        any_hit = any(doc in retrieved_docs for doc in expected_docs)
        all_hit = all(doc in retrieved_docs for doc in expected_docs)
        if any_hit:
            doc_hits += 1
        if all_hit:
            all_doc_hits += 1

        details.append(
            {
                "question_id": row["question_id"],
                "expected_docs": expected_docs,
                "retrieved_docs": retrieved_docs,
                "any_doc_hit": any_hit,
                "all_docs_hit": all_hit,
                "latency_ms": lat_ms,
            }
        )

    total = len(answerable)
    return {
        "k": k,
        "total_answerable": total,
        "doc_hits": doc_hits,
        "hit_rate": round(doc_hits / total, 4) if total else 0.0,
        "all_docs_hit_rate": round(all_doc_hits / total, 4) if total else 0.0,
        "avg_latency_ms": (
            round(sum(latencies) / len(latencies), 2) if latencies else 0.0
        ),
        "details": details,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate Week 10 RAG pipeline.")
    parser.add_argument("--workbook", type=Path, default=DEFAULT_EVAL_WORKBOOK)
    parser.add_argument("--k", type=int, default=4)
    parser.add_argument("--retrieval-only", action="store_true")
    parser.add_argument("--skip-mixed", action="store_true")
    parser.add_argument("--output-json", type=Path, default=None)
    args = parser.parse_args()

    eval_rows, mixed_rows = load_eval_workbook(args.workbook)
    model = get_embedding_model()

    with SessionLocal() as db:
        retrieval_summary = evaluate_retrieval(
            eval_rows=eval_rows, k=args.k, db=db, model=model
        )
        logger.info(
            "Retrieval (k=%d): %d/%d (%.1f%%) avg_latency=%.2fms",
            args.k,
            retrieval_summary["doc_hits"],
            retrieval_summary["total_answerable"],
            retrieval_summary["hit_rate"] * 100,
            retrieval_summary["avg_latency_ms"],
        )

        report: dict[str, Any] = {"retrieval": retrieval_summary}

        if not args.retrieval_only:
            admin_user = db.query(User).filter(User.role == "admin").first()
            if admin_user is None:
                raise RuntimeError("No admin user found in database.")
            sales_service = SalesService(PostgresSalesRepository())
            llm_client = LLMClient()

            e2e_results: list[dict[str, Any]] = []
            manual_correct = 0
            judge_correct = 0
            agreements = 0
            citation_correct = 0
            abstention_correct = 0

            for row in eval_rows:
                qid = str(row["question_id"])
                qtype = str(row["type"])
                expected_docs = _split_semicolon(row.get("source_doc"))
                chat_out = _run_chat_question(
                    question=str(row["question"]),
                    user=admin_user,
                    sales_service=sales_service,
                    llm_client=llm_client,
                    db=db,
                )
                m_ok = _check_key_facts(
                    qid, qtype, chat_out["answer"], row.get("key_facts")
                )
                j_ok = _llm_judge_answer(
                    llm_client=llm_client,
                    question=str(row["question"]),
                    expected_answer=str(row["expected_answer"]),
                    key_facts=row.get("key_facts"),
                    actual_answer=chat_out["answer"],
                )
                c_ok = _check_citations(
                    qtype, chat_out["answer"], chat_out["citations"], expected_docs
                )

                if qtype == "not_in_docs":
                    if m_ok:
                        abstention_correct += 1
                else:
                    if m_ok:
                        manual_correct += 1
                    if j_ok:
                        judge_correct += 1
                    if c_ok:
                        citation_correct += 1
                if m_ok == j_ok:
                    agreements += 1

                logger.info(
                    "%s (%s) | manual=%s judge=%s cite=%s tools=%s | ans=%s",
                    qid,
                    qtype,
                    m_ok,
                    j_ok,
                    c_ok,
                    chat_out["tools_used"],
                    chat_out["answer"][:90].replace("\n", " "),
                )
                e2e_results.append(
                    {
                        "question_id": qid,
                        "type": qtype,
                        "manual_correct": m_ok,
                        "judge_correct": j_ok,
                        "citation_correct": c_ok,
                        **chat_out,
                    }
                )

            answerable_count = sum(1 for r in eval_rows if r["type"] != "not_in_docs")
            not_in_docs_count = sum(1 for r in eval_rows if r["type"] == "not_in_docs")
            report["end_to_end"] = {
                "answerable_count": answerable_count,
                "manual_accuracy": round(manual_correct / answerable_count, 4),
                "manual_correct": manual_correct,
                "judge_accuracy": round(judge_correct / answerable_count, 4),
                "judge_correct": judge_correct,
                "judge_agreement_rate": round(agreements / len(eval_rows), 4),
                "citation_accuracy": round(citation_correct / answerable_count, 4),
                "citation_correct": citation_correct,
                "abstention_correct": abstention_correct,
                "abstention_total": not_in_docs_count,
                "results": e2e_results,
            }

            if not args.skip_mixed:
                mixed_results: list[dict[str, Any]] = []
                for row in mixed_rows:
                    chat_out = _run_chat_question(
                        question=str(row["question"]),
                        user=admin_user,
                        sales_service=sales_service,
                        llm_client=llm_client,
                        db=db,
                    )
                    logger.info(
                        "%s (expected=%s) | tools=%s | ans=%s",
                        row["question_id"],
                        row["expected_tools"],
                        chat_out["tools_used"],
                        chat_out["answer"][:110].replace("\n", " "),
                    )
                    mixed_results.append(
                        {
                            "question_id": row["question_id"],
                            "question": row["question"],
                            "expected_answer": row["expected_answer"],
                            "expected_tools": row["expected_tools"],
                            **chat_out,
                        }
                    )
                report["mixed_tools"] = mixed_results

    if args.output_json:
        args.output_json.parent.mkdir(parents=True, exist_ok=True)
        args.output_json.write_text(json.dumps(report, indent=2), encoding="utf-8")
        logger.info("Saved evaluation report to %s", args.output_json)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
