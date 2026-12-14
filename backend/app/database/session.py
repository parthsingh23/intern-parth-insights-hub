import os

from dotenv import load_dotenv
from sqlalchemy import URL, create_engine
from sqlalchemy.orm import sessionmaker

load_dotenv()

database_url = URL.create(
    drivername="postgresql+psycopg",
    username=os.getenv("DB_USER"),
    password=os.getenv("DB_PASSWORD"),
    host=os.getenv("DB_HOST", "localhost"),
    port=int(os.getenv("DB_PORT", "5432")),
    database=os.getenv("DB_NAME", "emami_sales"),
)

engine = create_engine(
    database_url,
    echo=False,
    pool_pre_ping=True,
)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
)

readonly_database_url = URL.create(
    drivername="postgresql+psycopg",
    username=os.getenv("READONLY_DB_USER", "readonly_app"),
    password=os.getenv("READONLY_DB_PASSWORD"),
    host=os.getenv("DB_HOST", "localhost"),
    port=int(os.getenv("DB_PORT", "5432")),
    database=os.getenv("DB_NAME", "emami_sales"),
)

readonly_engine = create_engine(
    readonly_database_url,
    echo=False,
    pool_pre_ping=True,
)

ReadonlySessionLocal = sessionmaker(
    bind=readonly_engine,
    autoflush=False,
    autocommit=False,
)


def is_readonly_db_configured() -> bool:
    return bool(os.getenv("READONLY_DB_PASSWORD", "").strip())


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_readonly_db():
    db = ReadonlySessionLocal()
    try:
        yield db
    finally:
        db.close()
