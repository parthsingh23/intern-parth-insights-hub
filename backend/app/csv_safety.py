import pandas as pd

FORMULA_PREFIXES = ("=", "+", "-", "@")


def sanitize_csv_for_spreadsheet(data: pd.DataFrame) -> pd.DataFrame:
    safe_data = data.copy()

    text_columns = safe_data.select_dtypes(include=["object", "string"]).columns

    def sanitize_value(value):
        if not isinstance(value, str):
            return value

        stripped_value = value.lstrip()

        if stripped_value.startswith(FORMULA_PREFIXES):
            return f"'{value}"

        return value

    for column in text_columns:
        safe_data[column] = safe_data[column].map(sanitize_value)

    return safe_data
