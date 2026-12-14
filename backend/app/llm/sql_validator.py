from dataclasses import dataclass

import sqlglot
from sqlglot import exp
from sqlglot.errors import ParseError, TokenError

DEFAULT_ROW_LIMIT = 200
ALLOWED_RELATION = "v_sales_scoped"

ALLOWED_FUNC_CLASSES: tuple[type[exp.Func], ...] = (
    exp.Sum,
    exp.Count,
    exp.Avg,
    exp.Min,
    exp.Max,
    exp.Round,
    exp.Abs,
    exp.Ceil,
    exp.Floor,
    exp.Cast,
    exp.TryCast,
    exp.Coalesce,
    exp.Nullif,
    exp.Greatest,
    exp.Least,
    exp.Case,
    exp.If,
    exp.Extract,
    exp.DateTrunc,
    exp.TimestampTrunc,
    exp.TimeToStr,
    exp.StrToTime,
    exp.DateAdd,
    exp.DateSub,
    exp.DateDiff,
    exp.Lower,
    exp.Upper,
    exp.Trim,
    exp.Length,
    exp.Substring,
    exp.Concat,
    exp.DPipe,
    exp.Replace,
    exp.Left,
    exp.Right,
    exp.RowNumber,
    exp.Rank,
    exp.DenseRank,
    exp.Lag,
    exp.Lead,
    exp.FirstValue,
    exp.LastValue,
    exp.CountIf,
    exp.Connector,
)

ALLOWED_ANONYMOUS_FUNCTIONS: frozenset[str] = frozenset(
    {
        "btrim",
        "char_length",
        "date_part",
        "ltrim",
        "rtrim",
        "split_part",
        "to_date",
        "to_number",
    }
)

FORBIDDEN_NODES: tuple[type[exp.Expression], ...] = (
    exp.Insert,
    exp.Update,
    exp.Delete,
    exp.Drop,
    exp.Alter,
    exp.Create,
    exp.Command,
    exp.Set,
    exp.Transaction,
    exp.Commit,
    exp.Rollback,
    exp.Into,
    exp.Lock,
)


class SQLValidationError(ValueError):
    pass


@dataclass(frozen=True)
class ValidatedSQL:
    sql: str
    limit_added: bool


def _collect_cte_names(tree: exp.Expression) -> set[str]:
    names: set[str] = set()
    for cte in tree.find_all(exp.CTE):
        alias = cte.alias_or_name
        if alias:
            names.add(alias.lower())
    return names


def _validate_root_statement(tree: exp.Expression) -> None:
    if isinstance(tree, exp.Select):
        return
    if isinstance(tree, exp.SetOperation):
        _validate_root_statement(tree.left)
        _validate_root_statement(tree.right)
        return
    raise SQLValidationError(
        f"Only SELECT queries are allowed; got {type(tree).__name__}."
    )


def _validate_tables(tree: exp.Expression, cte_names: set[str]) -> None:
    for table in tree.find_all(exp.Table):
        if table.catalog or table.db:
            raise SQLValidationError(
                f"Qualified table references are not allowed: '{table.sql(dialect='postgres')}'."
            )
        table_name = table.name.lower()
        if table_name in cte_names:
            continue
        if table_name != ALLOWED_RELATION:
            raise SQLValidationError(
                f"Access to relation '{table.name}' is forbidden. Only '{ALLOWED_RELATION}' may be queried."
            )


def _validate_functions(tree: exp.Expression) -> None:
    for func in tree.find_all(exp.Func):
        if isinstance(func, exp.Anonymous):
            func_name = func.name.lower()
            if func_name not in ALLOWED_ANONYMOUS_FUNCTIONS:
                raise SQLValidationError(f"Function '{func.name}' is not allowed.")
            continue
        if not isinstance(func, ALLOWED_FUNC_CLASSES):
            raise SQLValidationError(f"Function '{func.sql_name()}' is not allowed.")


def _apply_top_level_limit(
    tree: exp.Select | exp.SetOperation,
) -> tuple[exp.Select | exp.SetOperation, bool]:
    if tree.find(exp.Fetch) is not None:
        raise SQLValidationError(
            "FETCH FIRST/NEXT clauses are not supported; use LIMIT with an integer literal."
        )
    existing_limit = tree.args.get("limit")
    if existing_limit is None:
        return tree.limit(DEFAULT_ROW_LIMIT), True
    if not isinstance(existing_limit, exp.Limit):
        raise SQLValidationError("Unsupported LIMIT clause.")
    limit_expr = existing_limit.expression
    if not (isinstance(limit_expr, exp.Literal) and limit_expr.is_int):
        raise SQLValidationError("LIMIT must be a non-negative integer literal.")
    limit_val = int(limit_expr.this)
    if limit_val < 0:
        raise SQLValidationError("LIMIT cannot be negative.")
    if limit_val > DEFAULT_ROW_LIMIT:
        return tree.limit(DEFAULT_ROW_LIMIT), True
    return tree, False


def validate_sql(raw_sql: str) -> ValidatedSQL:
    if not raw_sql or not raw_sql.strip():
        raise SQLValidationError("SQL query cannot be empty.")

    try:
        statements = sqlglot.parse(raw_sql, read="postgres")
    except (ParseError, TokenError) as exc:
        raise SQLValidationError(f"Invalid SQL syntax: {exc}") from exc

    non_empty = [stmt for stmt in statements if stmt is not None]
    if len(non_empty) != 1:
        raise SQLValidationError(
            f"Exactly one SQL statement is required; received {len(non_empty)}."
        )

    tree = non_empty[0]

    for forbidden_type in FORBIDDEN_NODES:
        if isinstance(tree, forbidden_type) or tree.find(forbidden_type) is not None:
            raise SQLValidationError(
                f"Forbidden SQL construct detected: {forbidden_type.__name__}."
            )

    _validate_root_statement(tree)

    cte_names = _collect_cte_names(tree)
    _validate_tables(tree, cte_names)
    _validate_functions(tree)

    assert isinstance(tree, (exp.Select, exp.SetOperation))
    limited_tree, limit_added = _apply_top_level_limit(tree)

    return ValidatedSQL(
        sql=limited_tree.sql(dialect="postgres"),
        limit_added=limit_added,
    )
