from sqlalchemy import Boolean, String
from sqlalchemy.orm import Mapped, mapped_column

from backend.app.database.base import Base


class RolePermission(Base):
    __tablename__ = "role_permissions"

    role: Mapped[str] = mapped_column(String(50), primary_key=True)

    view_dashboard: Mapped[bool] = mapped_column(Boolean, nullable=False)
    view_sales: Mapped[bool] = mapped_column(Boolean, nullable=False)
    export_data: Mapped[bool] = mapped_column(Boolean, nullable=False)
    use_ai_chat: Mapped[bool] = mapped_column(Boolean, nullable=False)
    manage_users: Mapped[bool] = mapped_column(Boolean, nullable=False)

    description: Mapped[str] = mapped_column(String(255), nullable=False)
