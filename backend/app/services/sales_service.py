from datetime import date
from typing import Any

import pandas as pd
from fastapi import HTTPException

from ..models.user import User
from ..repositories.sales_repository import SalesRepository


class SalesService:
    def __init__(self, repository: SalesRepository) -> None:
        self.repository = repository

    @staticmethod
    def _apply_user_scope(
        user: User,
        filters: dict[str, Any],
    ) -> dict[str, Any]:
        """
        Validate explicit filters against the user's assigned scopes,
        then return the effective filters used for repository queries.
        """
        effective_filters = {
            key: value for key, value in filters.items() if value is not None
        }

        requested_region = effective_filters.get("region")
        requested_brand = effective_filters.get("brand")

        if (
            user.region_scope is not None
            and requested_region is not None
            and requested_region != user.region_scope
        ):
            raise HTTPException(
                status_code=403,
                detail="You cannot access sales outside your assigned region.",
            )

        if (
            user.brand_scope is not None
            and requested_brand is not None
            and requested_brand != user.brand_scope
        ):
            raise HTTPException(
                status_code=403,
                detail="You cannot access sales outside your assigned brand.",
            )

        if user.region_scope is not None:
            effective_filters["region"] = user.region_scope

        if user.brand_scope is not None:
            effective_filters["brand"] = user.brand_scope

        return effective_filters

    def get_sales(
        self,
        user: User,
        region: str | None = None,
        state: str | None = None,
        brand: str | None = None,
        sku_code: str | None = None,
        channel: str | None = None,
        date_from: date | None = None,
        date_to: date | None = None,
        is_return: bool | None = None,
        page: int = 1,
        page_size: int = 50,
        sort_by: str | None = None,
        sort_order: str = "desc",
    ) -> dict[str, Any]:

        filters = self._apply_user_scope(
            user,
            {
                "region": region,
                "state": state,
                "brand": brand,
                "sku_code": sku_code,
                "channel": channel,
                "date_from": date_from,
                "date_to": date_to,
                "is_return": is_return,
            },
        )

        filtered_data = self.repository.filter(**filters)

        sort_columns = {
            "date": "Invoice Date",
            "distributor": "Distributor Name",
            "sku": "SKU Code",
            "brand": "Brand",
            "channel": "Channel",
            "quantity": "Qty",
            "net_value": "Net Value (INR)",
        }

        if sort_by is not None:
            column = sort_columns.get(sort_by)

            if column is None:
                raise ValueError(f"Unsupported sort field: {sort_by}")

            filtered_data = filtered_data.sort_values(
                by=column,
                ascending=(sort_order == "asc"),
                kind="mergesort",
                na_position="last",
            )

        total = len(filtered_data)

        start = (page - 1) * page_size
        end = start + page_size

        page_data = filtered_data.iloc[start:end]

        items = page_data.copy()
        items["Invoice Date"] = pd.to_datetime(items["Invoice Date"]).dt.strftime(
            "%Y-%m-%d"
        )

        items = items.astype(object).where(items.notna(), None)

        return {
            "items": items.to_dict(orient="records"),
            "page": page,
            "page_size": page_size,
            "total": total,
        }

    def get_sales_export(
        self,
        user: User,
        region: str | None = None,
        state: str | None = None,
        brand: str | None = None,
        sku_code: str | None = None,
        channel: str | None = None,
        date_from: date | None = None,
        date_to: date | None = None,
        is_return: bool | None = None,
    ) -> pd.DataFrame:
        filters = self._apply_user_scope(
            user,
            {
                "region": region,
                "state": state,
                "brand": brand,
                "sku_code": sku_code,
                "channel": channel,
                "date_from": date_from,
                "date_to": date_to,
                "is_return": is_return,
            },
        )

        return self.repository.filter(**filters)

    def get_summary(
        self,
        user: User,
        region: str | None = None,
        state: str | None = None,
        brand: str | None = None,
        sku_code: str | None = None,
        channel: str | None = None,
        date_from: date | None = None,
        date_to: date | None = None,
        is_return: bool | None = None,
        group_by: str | None = None,
        limit: int | None = None,
        order: str = "desc",
    ) -> dict[str, Any]:

        filters = self._apply_user_scope(
            user,
            {
                "region": region,
                "state": state,
                "brand": brand,
                "sku_code": sku_code,
                "channel": channel,
                "date_from": date_from,
                "date_to": date_to,
                "is_return": is_return,
            },
        )

        return self.repository.aggregate(
            filters=filters,
            group_by=group_by,
            limit=limit,
            order=order,
        )

    def get_kpis(
        self,
        user: User,
        region: str | None = None,
        state: str | None = None,
        brand: str | None = None,
        sku_code: str | None = None,
        channel: str | None = None,
        date_from: date | None = None,
        date_to: date | None = None,
        is_return: bool | None = None,
    ) -> dict[str, Any]:

        filters = self._apply_user_scope(
            user,
            {
                "region": region,
                "state": state,
                "brand": brand,
                "sku_code": sku_code,
                "channel": channel,
                "date_from": date_from,
                "date_to": date_to,
                "is_return": is_return,
            },
        )

        return self.repository.aggregate_kpis(filters=filters)

    def get_regions(self, user: User) -> list[str]:
        filters = self._apply_user_scope(user, {})
        data = self.repository.filter(**filters)

        return sorted(data["Region"].dropna().unique().tolist())

    def get_brands(self, user: User) -> list[str]:
        filters = self._apply_user_scope(user, {})
        data = self.repository.filter(**filters)

        return sorted(data["Brand"].dropna().unique().tolist())

    def get_skus(self, user: User) -> list[dict[str, str]]:
        filters = self._apply_user_scope(user, {})
        data = self.repository.filter(**filters)

        skus = data[["SKU Code", "SKU Name"]].drop_duplicates().sort_values("SKU Code")

        return skus.to_dict(orient="records")

    def get_distributors(self, user: User) -> list[dict[str, str]]:
        filters = self._apply_user_scope(user, {})
        data = self.repository.filter(**filters)

        distributors = (
            data[["Dist Code", "Distributor Name"]]
            .drop_duplicates()
            .sort_values("Dist Code")
        )

        return distributors.to_dict(orient="records")

    def has_sku(
        self,
        sku_code: str,
        user: User,
        region: str | None = None,
        brand: str | None = None,
    ) -> bool:
        filters = self._apply_user_scope(
            user,
            {
                "region": region,
                "brand": brand,
                "sku_code": sku_code,
            },
        )

        return not self.repository.filter(**filters).empty
