from backend.llm_lab.classifier import NoteClassifier

note_id = "N001"
note_text = (
    "Navratna Cool Oil 200 ml out of stock at 14 outlets in "
    "Karol Bagh since Monday. Retailers say heat still high, "
    "customers ask daily. Need urgent replenishment."
)

for version in ("v1", "v2"):
    print(f"\n{'=' * 15} {version.upper()} {'=' * 15}")

    classifier = NoteClassifier(prompt_version=version)
    outcome = classifier.classify(note_id, note_text)

    print("Attempts:", outcome.attempts)
    print("Input tokens:", outcome.input_tokens)
    print("Output tokens:", outcome.output_tokens)
    print("Duration:", outcome.duration_seconds)

    if outcome.result:
        print("Classification:")
        print(outcome.result.model_dump_json(indent=2))
    else:
        print("Validation failed:", outcome.error)
