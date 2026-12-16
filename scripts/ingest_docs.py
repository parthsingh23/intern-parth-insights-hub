import argparse
import logging
import sys
from pathlib import Path
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.database.session import SessionLocal  # noqa: E402
from backend.app.models.doc_chunk import DocChunk  # noqa: E402
from backend.app.services.rag_service import (  # noqa: E402
    ChunkRecord,
    chunk_markdown_by_heading,
    chunk_markdown_fixed,
    embed_texts,
    get_embedding_model,
)

DEFAULT_DOCS_DIR = Path("D:/week10-inputs/week10_documents")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
)
logger = logging.getLogger(__name__)


def build_chunks_for_directory(
    docs_dir: Path,
    strategy: str = "heading",
    max_tokens: int = 300,
    model: Any | None = None,
) -> tuple[list[str], list[ChunkRecord]]:
    if not docs_dir.is_dir():
        raise FileNotFoundError(f"Documents directory not found: {docs_dir}")

    md_files = sorted(docs_dir.glob("*.md"))
    if not md_files:
        raise FileNotFoundError(f"No Markdown files found in: {docs_dir}")

    doc_names: list[str] = []
    all_chunks: list[ChunkRecord] = []

    for md_path in md_files:
        doc_name = md_path.name
        doc_names.append(doc_name)
        content = md_path.read_text(encoding="utf-8")
        if not content.strip():
            logger.warning("Skipping empty document: %s", doc_name)
            continue

        if strategy == "heading":
            chunks = chunk_markdown_by_heading(
                doc_name=doc_name,
                content=content,
                max_tokens=max_tokens,
                model=model,
            )
        elif strategy == "fixed":
            chunks = chunk_markdown_fixed(
                doc_name=doc_name,
                content=content,
                chunk_size=max_tokens,
                model=model,
            )
        else:
            raise ValueError(f"Unsupported chunking strategy: {strategy}")

        logger.info(
            "Parsed document=%s strategy=%s chunks=%d",
            doc_name,
            strategy,
            len(chunks),
        )
        all_chunks.extend(chunks)

    return doc_names, all_chunks


def ingest_chunks(
    doc_names: list[str],
    chunks: list[ChunkRecord],
    db: Session,
    model: Any | None = None,
    replace_all: bool = False,
) -> dict[str, int]:
    if replace_all:
        db.execute(delete(DocChunk))

    existing_rows = db.execute(
        select(DocChunk.chunk_id, DocChunk.content_hash).where(
            DocChunk.doc_name.in_(doc_names)
        )
    ).all()
    existing_hashes = {row.chunk_id: row.content_hash for row in existing_rows}

    to_embed: list[ChunkRecord] = []
    unchanged_count = 0
    for chunk in chunks:
        if existing_hashes.get(chunk.chunk_id) == chunk.content_hash:
            unchanged_count += 1
        else:
            to_embed.append(chunk)

    if to_embed:
        embed_inputs = [f"{c.heading}\n\n{c.text}" for c in to_embed]
        embeddings = embed_texts(embed_inputs, model=model)
        for chunk, embedding in zip(to_embed, embeddings, strict=True):
            stmt = (
                pg_insert(DocChunk)
                .values(
                    chunk_id=chunk.chunk_id,
                    doc_name=chunk.doc_name,
                    heading=chunk.heading,
                    text=chunk.text,
                    token_count=chunk.token_count,
                    content_hash=chunk.content_hash,
                    embedding=embedding,
                )
                .on_conflict_do_update(
                    index_elements=[DocChunk.chunk_id],
                    set_={
                        "doc_name": chunk.doc_name,
                        "heading": chunk.heading,
                        "text": chunk.text,
                        "token_count": chunk.token_count,
                        "content_hash": chunk.content_hash,
                        "embedding": embedding,
                    },
                )
            )
            db.execute(stmt)

    current_ids = {c.chunk_id for c in chunks}
    stale_ids = [cid for cid in existing_hashes if cid not in current_ids]
    if stale_ids:
        db.execute(delete(DocChunk).where(DocChunk.chunk_id.in_(stale_ids)))

    db.commit()
    return {
        "total_chunks": len(chunks),
        "embedded_and_upserted": len(to_embed),
        "unchanged": unchanged_count,
        "stale_deleted": len(stale_ids),
    }


def delete_document_chunks(doc_name: str, db: Session) -> int:
    result = db.execute(delete(DocChunk).where(DocChunk.doc_name == doc_name))
    db.commit()
    return int(result.rowcount or 0)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Ingest Week 10 Markdown documents into PostgreSQL pgvector."
    )
    parser.add_argument(
        "--docs-dir",
        type=Path,
        default=DEFAULT_DOCS_DIR,
        help="Directory containing Markdown documents.",
    )
    parser.add_argument(
        "--strategy",
        choices=["heading", "fixed"],
        default="heading",
        help="Chunking strategy (default: heading).",
    )
    parser.add_argument(
        "--max-tokens",
        type=int,
        default=300,
        help="Target maximum tokens per chunk (default: 300).",
    )
    parser.add_argument(
        "--replace-all",
        action="store_true",
        help="Clear all existing doc_chunks before ingesting.",
    )
    parser.add_argument(
        "--delete-doc",
        type=str,
        default=None,
        help="Delete all chunks for a specific doc_name and exit.",
    )
    args = parser.parse_args()

    with SessionLocal() as db:
        if args.delete_doc:
            deleted = delete_document_chunks(args.delete_doc, db)
            logger.info("Deleted %d chunks for doc_name=%s", deleted, args.delete_doc)
            return 0

        model = get_embedding_model()
        doc_names, chunks = build_chunks_for_directory(
            docs_dir=args.docs_dir,
            strategy=args.strategy,
            max_tokens=args.max_tokens,
            model=model,
        )
        stats = ingest_chunks(
            doc_names=doc_names,
            chunks=chunks,
            db=db,
            model=model,
            replace_all=args.replace_all,
        )
        logger.info("Ingestion complete: %s", stats)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
