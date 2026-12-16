import hashlib
import logging
import math
import re
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.config import get_settings
from backend.app.database.session import SessionLocal
from backend.app.models.doc_chunk import DocChunk

logger = logging.getLogger(__name__)

_HEADING_RE = re.compile(r"^##\s+(.+?)\s*$")
_DOC_TITLE_RE = re.compile(r"^#\s+(.+?)\s*$")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")


@dataclass(frozen=True)
class ChunkRecord:
    chunk_id: str
    doc_name: str
    heading: str
    text: str
    token_count: int
    content_hash: str


@lru_cache(maxsize=2)
def _load_sentence_transformer(model_name: str) -> Any:
    from sentence_transformers import SentenceTransformer

    logger.info("Loading SentenceTransformer model: %s", model_name)
    return SentenceTransformer(model_name)


def get_embedding_model(model_name: str | None = None) -> Any:
    settings = get_settings()
    target = model_name or settings.embedding_model
    return _load_sentence_transformer(target)


def count_tokens(text: str, model: Any | None = None) -> int:
    stripped = text.strip()
    if not stripped:
        return 0
    if model is not None:
        tokenizer = getattr(model, "tokenizer", None)
        if tokenizer is not None and hasattr(tokenizer, "encode"):
            return len(tokenizer.encode(stripped, add_special_tokens=False))
    return max(1, math.ceil(len(stripped.split()) * 1.3))


def split_into_sentences(text: str) -> list[str]:
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text.strip()) if p.strip()]
    units: list[str] = []
    for para in paragraphs:
        lines = [line.strip() for line in para.splitlines() if line.strip()]
        if len(lines) > 1 and all(line.startswith("- ") for line in lines):
            units.extend(lines)
            continue
        sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(para) if s.strip()]
        units.extend(sentences)
    return units


def _make_chunk_id(doc_name: str, heading: str, part_index: int) -> str:
    heading_hash = hashlib.sha256(heading.encode("utf-8")).hexdigest()[:12]
    safe_doc = re.sub(r"[^a-zA-Z0-9._-]+", "_", doc_name)[:64]
    return f"{safe_doc}::{heading_hash}::{part_index:03d}"


def _make_content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _split_long_section(
    doc_name: str,
    heading: str,
    body: str,
    max_tokens: int,
    model: Any | None = None,
) -> list[ChunkRecord]:
    if count_tokens(body, model=model) <= max_tokens:
        return [
            ChunkRecord(
                chunk_id=_make_chunk_id(doc_name, heading, 0),
                doc_name=doc_name,
                heading=heading,
                text=body.strip(),
                token_count=count_tokens(body, model=model),
                content_hash=_make_content_hash(body.strip()),
            )
        ]

    units = split_into_sentences(body)
    chunks: list[ChunkRecord] = []
    current_parts: list[str] = []
    part_idx = 0

    for unit in units:
        candidate = "\n".join([*current_parts, unit]).strip()
        if current_parts and count_tokens(candidate, model=model) > max_tokens:
            chunk_text = "\n".join(current_parts).strip()
            chunks.append(
                ChunkRecord(
                    chunk_id=_make_chunk_id(doc_name, heading, part_idx),
                    doc_name=doc_name,
                    heading=heading,
                    text=chunk_text,
                    token_count=count_tokens(chunk_text, model=model),
                    content_hash=_make_content_hash(chunk_text),
                )
            )
            part_idx += 1
            current_parts = [unit]
        else:
            current_parts.append(unit)

    if current_parts:
        chunk_text = "\n".join(current_parts).strip()
        chunks.append(
            ChunkRecord(
                chunk_id=_make_chunk_id(doc_name, heading, part_idx),
                doc_name=doc_name,
                heading=heading,
                text=chunk_text,
                token_count=count_tokens(chunk_text, model=model),
                content_hash=_make_content_hash(chunk_text),
            )
        )

    return chunks


def chunk_markdown_by_heading(
    doc_name: str,
    content: str,
    max_tokens: int = 300,
    model: Any | None = None,
) -> list[ChunkRecord]:
    stripped = content.strip()
    if not stripped:
        return []

    doc_title = doc_name
    sections: list[tuple[str, list[str]]] = []
    current_heading: str | None = None
    current_lines: list[str] = []

    for line in stripped.splitlines():
        title_match = _DOC_TITLE_RE.match(line)
        if title_match and current_heading is None and not sections:
            doc_title = title_match.group(1).strip()
            continue

        heading_match = _HEADING_RE.match(line)
        if heading_match:
            if current_heading is not None:
                body = "\n".join(current_lines).strip()
                if body:
                    sections.append((current_heading, [body]))
            elif current_lines:
                intro_body = "\n".join(current_lines).strip()
                if intro_body and not intro_body.startswith("> Training document."):
                    sections.append((doc_title, [intro_body]))
            current_heading = heading_match.group(1).strip()
            current_lines = []
        else:
            current_lines.append(line)

    if current_heading is not None:
        body = "\n".join(current_lines).strip()
        if body:
            sections.append((current_heading, [body]))
    elif current_lines:
        body = "\n".join(current_lines).strip()
        if body:
            sections.append((doc_title, [body]))

    records: list[ChunkRecord] = []
    for heading, body_parts in sections:
        section_text = "\n".join(body_parts).strip()
        if not section_text:
            continue
        records.extend(
            _split_long_section(
                doc_name=doc_name,
                heading=heading,
                body=section_text,
                max_tokens=max_tokens,
                model=model,
            )
        )
    return records


def chunk_markdown_fixed(
    doc_name: str,
    content: str,
    chunk_size: int = 300,
    overlap: int = 30,
    model: Any | None = None,
) -> list[ChunkRecord]:
    stripped = content.strip()
    if not stripped:
        return []

    words = stripped.split()
    approx_words_per_chunk = max(1, int(chunk_size / 1.3))
    approx_overlap_words = max(0, int(overlap / 1.3))
    step = max(1, approx_words_per_chunk - approx_overlap_words)

    records: list[ChunkRecord] = []
    part_idx = 0
    for start in range(0, len(words), step):
        slice_words = words[start : start + approx_words_per_chunk]
        chunk_text = " ".join(slice_words).strip()
        if not chunk_text:
            continue
        heading = f"Fixed chunk {part_idx + 1}"
        records.append(
            ChunkRecord(
                chunk_id=_make_chunk_id(doc_name, "fixed", part_idx),
                doc_name=doc_name,
                heading=heading,
                text=chunk_text,
                token_count=count_tokens(chunk_text, model=model),
                content_hash=_make_content_hash(chunk_text),
            )
        )
        part_idx += 1
        if start + approx_words_per_chunk >= len(words):
            break
    return records


def embed_texts(texts: list[str], model: Any | None = None) -> list[list[float]]:
    if not texts:
        return []
    settings = get_settings()
    embedder = model or get_embedding_model(settings.embedding_model)
    vectors = embedder.encode(
        texts,
        normalize_embeddings=True,
        show_progress_bar=False,
    )
    result: list[list[float]] = []
    for vec in vectors:
        vec_list = vec.tolist() if hasattr(vec, "tolist") else list(vec)
        if len(vec_list) != settings.embedding_dimension:
            raise ValueError(
                f"Expected embedding dimension {settings.embedding_dimension}, "
                f"got {len(vec_list)}"
            )
        result.append([float(x) for x in vec_list])
    return result


_STOPWORDS = frozenset(
    {
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "by",
        "do",
        "does",
        "for",
        "from",
        "get",
        "how",
        "if",
        "in",
        "is",
        "it",
        "of",
        "on",
        "or",
        "that",
        "the",
        "this",
        "to",
        "what",
        "when",
        "where",
        "which",
        "who",
        "will",
        "with",
    }
)


def _stem_token(tok: str) -> str:
    return tok[:5] if len(tok) >= 6 else tok


def _lexical_overlap_score(query: str, heading: str, text: str) -> float:
    query_tokens = {
        _stem_token(tok)
        for tok in re.split(r"[^a-z0-9]+", query.lower())
        if len(tok) > 1 and tok not in _STOPWORDS
    }
    if not query_tokens:
        return 0.0
    heading_tokens = {
        _stem_token(tok)
        for tok in re.split(r"[^a-z0-9]+", heading.lower())
        if len(tok) > 1
    }
    body_tokens = {
        _stem_token(tok)
        for tok in re.split(r"[^a-z0-9]+", text.lower())
        if len(tok) > 1
    }
    heading_ratio = sum(1 for tok in query_tokens if tok in heading_tokens) / len(
        query_tokens
    )
    body_ratio = sum(1 for tok in query_tokens if tok in body_tokens) / len(
        query_tokens
    )
    return 0.15 * heading_ratio + 0.08 * body_ratio


def search_docs(
    query: str,
    k: int = 4,
    db: Session | None = None,
    model: Any | None = None,
) -> list[dict[str, Any]]:
    if k <= 0 or k > 50:
        raise ValueError(f"k must be between 1 and 50, got {k}")

    cleaned_query = query.strip()
    if not cleaned_query:
        return []

    query_embedding = embed_texts([cleaned_query], model=model)[0]

    owns_session = db is None
    session = db or SessionLocal()
    try:
        candidate_limit = max(k * 5, 20)
        distance_expr = DocChunk.embedding.cosine_distance(query_embedding)
        stmt = (
            select(DocChunk, distance_expr.label("distance"))
            .order_by(distance_expr.asc())
            .limit(candidate_limit)
        )
        rows = session.execute(stmt).all()
        scored_rows: list[tuple[float, dict[str, Any]]] = []
        for chunk, distance in rows:
            cosine_score = round(max(0.0, 1.0 - float(distance)), 4)
            lexical_boost = (
                _lexical_overlap_score(cleaned_query, chunk.heading, chunk.text)
                if cosine_score >= 0.40
                else 0.0
            )
            rank_score = cosine_score + lexical_boost
            scored_rows.append(
                (
                    rank_score,
                    {
                        "chunk_id": chunk.chunk_id,
                        "document": chunk.doc_name,
                        "heading": chunk.heading,
                        "text": chunk.text,
                        "score": cosine_score,
                    },
                )
            )
        scored_rows.sort(key=lambda item: item[0], reverse=True)
        return [item[1] for item in scored_rows[:k]]
    finally:
        if owns_session:
            session.close()
