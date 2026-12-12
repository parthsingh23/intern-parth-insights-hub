import argparse
import csv
import json
import logging
import time
from pathlib import Path
from typing import Any

from openpyxl import load_workbook

from backend.llm_lab.classifier import NoteClassifier

PROJECT_ROOT = Path(__file__).resolve().parents[2]

DEFAULT_LABELS = PROJECT_ROOT / "docs" / "week08-my-labels.csv"
DEFAULT_OUTPUT_DIR = PROJECT_ROOT / "docs" / "week08-results"

RESULT_FIELDS = [
    "note_id",
    "category",
    "sentiment",
    "urgency",
    "sku_codes",
    "attempts",
    "input_tokens",
    "output_tokens",
    "duration_seconds",
    "status",
    "error",
]

METRICS = ("category", "sentiment", "urgency", "sku_codes")


def read_notes(workbook_path: Path) -> list[dict[str, str]]:
    if not workbook_path.is_file():
        raise FileNotFoundError(f"Workbook not found: {workbook_path}")

    workbook = load_workbook(
        workbook_path,
        read_only=True,
        data_only=True,
    )

    if "notes" not in workbook.sheetnames:
        raise ValueError("Workbook does not contain a 'notes' sheet.")

    sheet = workbook["notes"]
    headers = [
        str(cell).strip() if cell is not None else ""
        for cell in next(sheet.iter_rows(values_only=True))
    ]

    required = {"note_id", "note_text"}
    missing = required - set(headers)

    if missing:
        raise ValueError(f"Missing required columns in notes sheet: {sorted(missing)}")

    id_index = headers.index("note_id")
    text_index = headers.index("note_text")

    notes = []

    for row_number, row in enumerate(
        sheet.iter_rows(min_row=2, values_only=True),
        start=2,
    ):
        note_id = row[id_index]
        note_text = row[text_index]

        if note_id is None and note_text is None:
            continue

        if not note_id or not note_text:
            raise ValueError(f"Incomplete note at Excel row {row_number}.")

        notes.append(
            {
                "note_id": str(note_id).strip(),
                "note_text": str(note_text).strip(),
            }
        )

    workbook.close()

    if len(notes) != 40:
        raise ValueError(f"Expected 40 notes, found {len(notes)}.")

    note_ids = [note["note_id"] for note in notes]

    if len(note_ids) != len(set(note_ids)):
        raise ValueError("Duplicate note IDs found in workbook.")

    return notes


def read_manual_labels(path: Path) -> dict[str, dict[str, Any]]:
    if not path.is_file():
        raise FileNotFoundError(f"Manual labels file not found: {path}")

    labels = {}

    with path.open("r", encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)

        required = {
            "note_id",
            "category",
            "sentiment",
            "urgency",
            "sku_codes",
        }

        if not required.issubset(reader.fieldnames or []):
            raise ValueError("Manual labels CSV is missing required columns.")

        for row in reader:
            note_id = row["note_id"].strip()

            if not note_id:
                continue

            try:
                sku_codes = json.loads(row["sku_codes"])
            except json.JSONDecodeError as exc:
                raise ValueError(f"Invalid SKU JSON for {note_id}: {exc}") from exc

            if not isinstance(sku_codes, list):
                raise ValueError(f"SKU codes for {note_id} must be a JSON array.")

            labels[note_id] = {
                "category": row["category"].strip(),
                "sentiment": row["sentiment"].strip(),
                "urgency": row["urgency"].strip(),
                "sku_codes": sorted(sku_codes),
            }

    if len(labels) != 10:
        raise ValueError(f"Expected 10 manual labels, found {len(labels)}.")

    return labels


def run_prompt(
    version: str,
    notes: list[dict[str, str]],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    classifier = NoteClassifier(prompt_version=version)

    results = []

    total_input_tokens = 0
    total_output_tokens = 0
    total_duration = 0.0
    successful = 0
    failed = 0
    retry_count = 0

    print(f"\nStarting {version.upper()} experiment...")
    print(f"Notes to process: {len(notes)}")

    for index, note in enumerate(notes, start=1):
        note_id = note["note_id"]

        print(
            f"[{index:02d}/{len(notes)}] " f"Classifying {note_id}...",
            end=" ",
            flush=True,
        )

        start = time.perf_counter()

        try:
            outcome = classifier.classify(
                note_id=note_id,
                note_text=note["note_text"],
            )

            duration = outcome.duration_seconds
            total_input_tokens += outcome.input_tokens
            total_output_tokens += outcome.output_tokens
            total_duration += duration
            retry_count += max(0, outcome.attempts - 1)

            if outcome.result is not None:
                prediction = outcome.result.model_dump()

                results.append(
                    {
                        "note_id": note_id,
                        "category": prediction["category"],
                        "sentiment": prediction["sentiment"],
                        "urgency": prediction["urgency"],
                        "sku_codes": json.dumps(
                            prediction["sku_codes"],
                            separators=(",", ":"),
                        ),
                        "attempts": outcome.attempts,
                        "input_tokens": outcome.input_tokens,
                        "output_tokens": outcome.output_tokens,
                        "duration_seconds": duration,
                        "status": "success",
                        "error": "",
                    }
                )

                successful += 1
                print("SUCCESS")

            else:
                results.append(
                    {
                        "note_id": note_id,
                        "category": "",
                        "sentiment": "",
                        "urgency": "",
                        "sku_codes": "",
                        "attempts": outcome.attempts,
                        "input_tokens": outcome.input_tokens,
                        "output_tokens": outcome.output_tokens,
                        "duration_seconds": duration,
                        "status": "validation_failed",
                        "error": outcome.error or "Unknown validation error",
                    }
                )

                failed += 1
                print("VALIDATION FAILED")

        except Exception as exc:
            duration = round(time.perf_counter() - start, 3)
            total_duration += duration

            results.append(
                {
                    "note_id": note_id,
                    "category": "",
                    "sentiment": "",
                    "urgency": "",
                    "sku_codes": "",
                    "attempts": 0,
                    "input_tokens": 0,
                    "output_tokens": 0,
                    "duration_seconds": duration,
                    "status": "execution_failed",
                    "error": str(exc),
                }
            )

            failed += 1
            print(f"FAILED: {exc}")

    summary = {
        "prompt_version": version,
        "model": classifier.llm_client.settings.llm_model_label,
        "total_notes": len(notes),
        "successful": successful,
        "failed": failed,
        "validation_or_execution_failures": failed,
        "validation_retries": retry_count,
        "input_tokens": total_input_tokens,
        "output_tokens": total_output_tokens,
        "total_tokens": total_input_tokens + total_output_tokens,
        "total_duration_seconds": round(total_duration, 3),
        "average_duration_per_note_seconds": round(total_duration / len(notes), 3),
        "estimated_duration_per_1000_notes_seconds": round(
            total_duration / len(notes) * 1000, 3
        ),
    }

    return results, summary


def save_results(
    results: list[dict[str, Any]],
    output_path: Path,
) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)

    with output_path.open(
        "w",
        encoding="utf-8-sig",
        newline="",
    ) as file:
        writer = csv.DictWriter(
            file,
            fieldnames=RESULT_FIELDS,
        )
        writer.writeheader()
        writer.writerows(results)


def calculate_accuracy(
    results: list[dict[str, Any]],
    manual_labels: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    predictions = {row["note_id"]: row for row in results}

    metrics = {
        metric: {"correct": 0, "total": 0, "accuracy_percent": 0.0}
        for metric in METRICS
    }

    for note_id, expected in manual_labels.items():
        predicted = predictions.get(note_id)

        if not predicted or predicted["status"] != "success":
            continue

        for metric in METRICS:
            actual = predicted[metric]

            if metric == "sku_codes":
                actual = sorted(json.loads(actual))

            metrics[metric]["total"] += 1

            if actual == expected[metric]:
                metrics[metric]["correct"] += 1

    for metric in METRICS:
        total = metrics[metric]["total"]
        correct = metrics[metric]["correct"]

        metrics[metric]["accuracy_percent"] = (
            round(correct / total * 100, 2) if total else 0.0
        )

    return metrics


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run the Week 8 V1 and V2 prompt experiment."
    )

    parser.add_argument(
        "--workbook",
        type=Path,
        required=True,
        help="Path to week08_prompt_practice.xlsx",
    )

    parser.add_argument(
        "--labels",
        type=Path,
        default=DEFAULT_LABELS,
        help="Path to your manual labels CSV.",
    )

    parser.add_argument(
        "--output-dir",
        type=Path,
        default=DEFAULT_OUTPUT_DIR,
        help="Directory for experiment results.",
    )

    args = parser.parse_args()

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )

    notes = read_notes(args.workbook)
    manual_labels = read_manual_labels(args.labels)

    note_ids = {note["note_id"] for note in notes}
    unknown_labels = set(manual_labels) - note_ids

    if unknown_labels:
        raise ValueError(
            f"Manual labels contain unknown note IDs: {sorted(unknown_labels)}"
        )

    print(f"Loaded {len(notes)} notes.")
    print(f"Loaded {len(manual_labels)} manual labels.")

    experiment_summary = {
        "workbook": str(args.workbook.resolve()),
        "manual_labels_file": str(args.labels.resolve()),
        "notes_count": len(notes),
        "manual_labels_count": len(manual_labels),
        "prompts": {},
    }

    for version in ("v1", "v2"):
        results, summary = run_prompt(version, notes)

        result_path = args.output_dir / f"week08-{version}-results.csv"

        save_results(results, result_path)

        summary["manual_label_accuracy"] = calculate_accuracy(
            results,
            manual_labels,
        )

        summary["results_file"] = str(result_path.resolve())

        experiment_summary["prompts"][version] = summary

        print(f"\n{version.upper()} summary:")
        print(json.dumps(summary, indent=2))

    summary_path = args.output_dir / "week08-experiment-summary.json"

    args.output_dir.mkdir(parents=True, exist_ok=True)

    summary_path.write_text(
        json.dumps(experiment_summary, indent=2),
        encoding="utf-8",
    )

    print("\nExperiment completed.")
    print(f"Results directory: {args.output_dir.resolve()}")
    print(f"Summary: {summary_path.resolve()}")


if __name__ == "__main__":
    main()
