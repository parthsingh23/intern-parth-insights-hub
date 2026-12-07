from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response

from ..csv_safety import sanitize_csv_for_spreadsheet
from ..dependencies import require_permission
from ..models.user import User
from ..schemas.sales import (
    DistributorItem,
    ErrorResponse,
    KpisQuery,
    SalesFilters,
    SalesKPI,
    SalesQuery,
    SalesResponse,
    SalesSummary,
    SalesSummaryQuery,
    SKUItem,
)
from ..services.sales_service import SalesService

router = APIRouter(tags=["Sales"])

SalesUser = Annotated[User, Depends(require_permission("view_sales"))]
ExportUser = Annotated[
    User,
    Depends(require_permission("export_data")),
]


def get_sales_service(request: Request) -> SalesService:
    return request.app.state.sales_service


def normalize_filters(filters: dict) -> dict:
    if filters.get("region") is not None:
        filters["region"] = filters["region"].value

    if filters.get("channel") is not None:
        filters["channel"] = filters["channel"].value

    return filters


@router.get(
    "/sales",
    response_model=SalesResponse,
    summary="Get sales records",
    description=(
        "Retrieve sales records with optional filters and pagination. "
        "The maximum page size is 200."
    ),
    responses={
        404: {
            "model": ErrorResponse,
            "description": (
                "The supplied SKU code does not exist within your accessible data."
            ),
        },
        422: {
            "model": ErrorResponse,
            "description": "Invalid query parameters.",
        },
    },
)
def get_sales(
    query: Annotated[SalesQuery, Query()],
    service: Annotated[SalesService, Depends(get_sales_service)],
    current_user: SalesUser,
) -> dict:
    filters = query.model_dump(exclude={"page", "page_size", "sort_by", "sort_order"})
    filters = normalize_filters(filters)

    if query.sku_code is not None and not service.has_sku(
        query.sku_code,
        current_user,
        region=filters.get("region"),
        brand=filters.get("brand"),
    ):
        raise HTTPException(
            status_code=404,
            detail=f"Unknown sku_code: {query.sku_code}",
        )

    return service.get_sales(
        user=current_user,
        **filters,
        page=query.page,
        page_size=query.page_size,
        sort_by=query.sort_by.value if query.sort_by else None,
        sort_order=query.sort_order.value,
    )


@router.get(
    "/sales/export.csv",
    summary="Export sales records",
    description=(
        "Download all sales records matching the supplied filters. "
        "Export permissions and user data scopes are enforced."
    ),
)
def export_sales(
    query: Annotated[SalesFilters, Query()],
    service: Annotated[SalesService, Depends(get_sales_service)],
    current_user: ExportUser,
) -> Response:
    filters = normalize_filters(query.model_dump())

    if query.sku_code is not None and not service.has_sku(
        query.sku_code,
        current_user,
        region=filters.get("region"),
        brand=filters.get("brand"),
    ):
        raise HTTPException(
            status_code=404,
            detail=f"Unknown sku_code: {query.sku_code}",
        )

    data = service.get_sales_export(
        user=current_user,
        **filters,
    )

    safe_data = sanitize_csv_for_spreadsheet(data)
    csv_content = safe_data.to_csv(index=False)

    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="sales_export.csv"'},
    )


@router.get(
    "/kpis",
    response_model=SalesKPI,
    summary="Get sales KPIs",
    description="Calculate sales KPIs using optional sales filters.",
    responses={
        404: {
            "model": ErrorResponse,
            "description": (
                "The supplied SKU code does not exist within your accessible data."
            ),
        },
        422: {
            "model": ErrorResponse,
            "description": "Invalid query parameters.",
        },
    },
)
def get_sales_kpis(
    query: Annotated[KpisQuery, Query()],
    service: Annotated[SalesService, Depends(get_sales_service)],
    current_user: SalesUser,
) -> dict:
    filters = query.model_dump(exclude={"compare_date_from", "compare_date_to"})
    filters = normalize_filters(filters)

    if query.sku_code is not None and not service.has_sku(
        query.sku_code,
        current_user,
        region=filters.get("region"),
        brand=filters.get("brand"),
    ):
        raise HTTPException(
            status_code=404,
            detail=f"Unknown sku_code: {query.sku_code}",
        )

    current_kpis = service.get_kpis(
        user=current_user,
        **filters,
    )
    current_kpis.pop("row_count", None)

    if query.compare_date_from is None:
        current_kpis["previous_period"] = None
        return current_kpis

    previous_filters = {
        **filters,
        "date_from": query.compare_date_from,
        "date_to": query.compare_date_to,
    }

    previous_kpis = service.get_kpis(
        user=current_user,
        **previous_filters,
    )

    if previous_kpis["row_count"] == 0:
        current_kpis["previous_period"] = None
    else:
        current_kpis["previous_period"] = {
            "net_sales": previous_kpis["net_sales"],
            "quantity": previous_kpis["quantity"],
            "return_pct": previous_kpis["return_pct"],
            "active_distributors": previous_kpis["active_distributors"],
        }

    return current_kpis


@router.get(
    "/sales/summary",
    response_model=SalesSummary,
    summary="Get sales summary",
    description=(
        "Calculate sales totals using optional filters. "
        "Results can optionally be grouped by region, state, brand, "
        "SKU, channel, or month."
    ),
    responses={
        404: {
            "model": ErrorResponse,
            "description": (
                "The supplied SKU code does not exist within your accessible data."
            ),
        },
        422: {
            "model": ErrorResponse,
            "description": "Invalid query parameters.",
        },
    },
)
def get_sales_summary(
    query: Annotated[SalesSummaryQuery, Query()],
    service: Annotated[SalesService, Depends(get_sales_service)],
    current_user: SalesUser,
) -> dict:
    filters = query.model_dump(exclude={"group_by", "limit", "order"})
    filters = normalize_filters(filters)

    if query.sku_code is not None and not service.has_sku(
        query.sku_code,
        current_user,
        region=filters.get("region"),
        brand=filters.get("brand"),
    ):
        raise HTTPException(
            status_code=404,
            detail=f"Unknown sku_code: {query.sku_code}",
        )

    group_by = query.group_by.value if query.group_by else None

    return service.get_summary(
        user=current_user,
        **filters,
        group_by=group_by,
        limit=query.limit,
        order=query.order,
    )


@router.get(
    "/regions",
    response_model=list[str],
    summary="List regions",
    description="Return regions available within the authenticated user's scope.",
)
def get_regions(
    service: Annotated[SalesService, Depends(get_sales_service)],
    current_user: SalesUser,
) -> list[str]:
    return service.get_regions(current_user)


@router.get(
    "/brands",
    response_model=list[str],
    summary="List brands",
    description="Return brands available within the authenticated user's scope.",
)
def get_brands(
    service: Annotated[SalesService, Depends(get_sales_service)],
    current_user: SalesUser,
) -> list[str]:
    return service.get_brands(current_user)


@router.get(
    "/skus",
    response_model=list[SKUItem],
    summary="List SKUs",
    description="Return SKUs available within the authenticated user's scope.",
)
def get_skus(
    service: Annotated[SalesService, Depends(get_sales_service)],
    current_user: SalesUser,
) -> list[dict[str, str]]:
    return service.get_skus(current_user)


@router.get(
    "/distributors",
    response_model=list[DistributorItem],
    summary="List distributors",
    description="Return distributors available within the authenticated user's scope.",
)
def get_distributors(
    service: Annotated[SalesService, Depends(get_sales_service)],
    current_user: SalesUser,
) -> list[dict[str, str]]:
    return service.get_distributors(current_user)
