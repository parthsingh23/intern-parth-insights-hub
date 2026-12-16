# Emami Analytics Insights Hub

An end-to-end sales analytics application built as an internship learning project around Emami's secondary-sales workflow. It combines a data pipeline, a scoped analytics API, a role-aware dashboard, and a local AI assistant that can answer questions using both structured sales data and internal training documents.

> **Data notice:** The supplied workbooks and policy documents are synthetic training materials. They are not real Emami business data or official company policies.

## What the application does

- Cleans and validates secondary-sales records before loading them into PostgreSQL.
- Exposes sales records, aggregations, master data, and dashboard metrics through a FastAPI backend.
- Presents dashboards and filtered sales views in a Next.js frontend.
- Authenticates users and enforces role permissions plus region- and brand-level data scope.
- Streams responses from a locally hosted Ollama model.
- Answers structured sales questions with a guarded Text-to-SQL tool.
- Answers policy and product questions with Retrieval-Augmented Generation (RAG), PostgreSQL `pgvector`, and source citations.
- Uses both SQL and document retrieval for questions that require sales figures and policy context together.

## Current AI architecture (Weeks 8–10)

```text
User
 │
 ▼
Next.js chat UI
 │  Server-Sent Events (SSE)
 ▼
FastAPI chat service
 │
 ├── run_sql
 │    └── SQLGlot AST validation
 │         └── readonly_app → v_sales_scoped
 │
 └── search_docs
      └── BAAI/bge-small-en-v1.5 embeddings
           └── PostgreSQL doc_chunks (pgvector)
                └── Retrieved passages + citations

Both tools can be used for mixed questions.
Ollama (llama3.1:8b) generates the streamed response.
```

### Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | Next.js, React, TypeScript, Tailwind CSS, Recharts |
| Backend | Python, FastAPI, Pydantic, SQLAlchemy |
| Database | PostgreSQL, Alembic, pgvector |
| AI inference | Ollama, `llama3.1:8b` |
| Embeddings | Sentence Transformers, `BAAI/bge-small-en-v1.5` (384 dimensions) |
| Text-to-SQL safety | SQLGlot AST validation, read-only database role, scoped view |
| Testing and quality | pytest, Vitest, TypeScript, ESLint, Ruff, Black, pre-commit |

## Repository layout

```text
intern-parth-insights-hub/
├── backend/
│   ├── app/
│   │   ├── llm/             # Ollama client, prompts, SQL validation
│   │   ├── models/          # SQLAlchemy models, including DocChunk
│   │   ├── routers/         # FastAPI endpoints
│   │   ├── services/        # Sales, chat, and document retrieval logic
│   │   └── ...
│   └── tests/               # Backend unit and integration tests
├── frontend/
│   └── src/                 # Next.js application and chat/dashboard UI
├── data_pipeline/           # Secondary-sales cleaning and SQLite exercises
├── datasets/                # Local training datasets (not tracked by Git)
├── alembic/                 # Database migrations
├── docs/                    # Weekly reports, evaluation and security notes
├── scripts/                 # Ingestion, evaluation, seeding and utility scripts
├── .env.example             # Environment variable template
├── requirements.txt
└── README.md
```

## Prerequisites

| Tool | Requirement |
| --- | --- |
| Git | Recent stable version |
| Python | 3.11+ |
| Node.js | 20+ |
| npm | Installed with Node.js |
| PostgreSQL | 18.x used in the Week 10 validation environment |
| pgvector | 1.0.0 used in the Week 10 validation environment |
| Ollama | Required for local AI chat and end-to-end RAG evaluation |

The project can be developed on Windows, Linux, or macOS. Commands below use PowerShell where Windows-specific activation or paths are involved. Run Python commands from the repository root unless stated otherwise.

## Getting started

### 1. Clone the repository

```powershell
git clone git@github.com:parthsingh23/intern-parth-insights-hub.git
cd intern-parth-insights-hub
```

HTTPS can be used instead of SSH:

```powershell
git clone https://github.com/parthsingh23/intern-parth-insights-hub.git
```

### 2. Create and activate a Python environment

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

On Linux, macOS, or WSL, activate with:

```bash
source .venv/bin/activate
```

### 3. Install frontend dependencies

```powershell
cd frontend
npm ci
cd ..
```

### 4. Configure environment variables

Copy the template and edit the local file:

```powershell
Copy-Item .env.example .env
```

Configure the PostgreSQL connection details, read-only database credentials, JWT secret, and Ollama settings. The embedding model and dimension default to `BAAI/bge-small-en-v1.5` and `384`.

The sample `.env.example` sets `REPOSITORY=file`. The file-backed mode is intended for the earlier sales API workflow. For the PostgreSQL-backed analytics, Text-to-SQL, and RAG workflows, set:

```env
REPOSITORY=postgres
```

Generate a strong, unique JWT secret for your local environment. Never commit `.env`, passwords, tokens, or production credentials. Do not expose backend secrets through `NEXT_PUBLIC_*` variables.

### 5. Prepare PostgreSQL

Create the application database and configure PostgreSQL credentials to match `.env`. Ensure the pgvector extension is installed in the PostgreSQL server. Apply the schema migrations:

```powershell
alembic upgrade head
```

Create or configure the restricted SQL execution role:

```powershell
python -m scripts.setup_readonly_role
```

The Text-to-SQL assistant uses the `readonly_app` role and `v_sales_scoped` view. Do not run generated SQL with an unrestricted database account. Complete the applicable dataset loading and user-seeding steps described in the weekly sections before expecting populated dashboards or authenticated test accounts.

### 6. Install and start Ollama

Install Ollama from [ollama.com](https://ollama.com), then pull the configured chat model:

```powershell
ollama pull llama3.1:8b
```

Ensure the Ollama service is running and that `OLLAMA_BASE_URL` in `.env` points to it (default: `http://localhost:11434`).

### 7. Start the backend and frontend

Run the backend from the repository root:

```powershell
.\.venv\Scripts\Activate.ps1
uvicorn backend.app.main:app --reload
```

In a second terminal:

```powershell
cd frontend
npm run dev
```

Open:

- Application: [http://localhost:3000](http://localhost:3000)
- FastAPI API: [http://127.0.0.1:8000](http://127.0.0.1:8000)
- Interactive API docs: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)

AI chat routes require a signed-in account with the relevant permission. Access remains subject to the user's assigned region or brand scope.

## Week 10: RAG document setup

The Week 10 corpus consists of five Markdown training documents:

- `distributor_trade_policy.md`
- `returns_and_claims_policy.md`
- `product_catalogue.md`
- `scheme_calendar_fy2026_27.md`
- `field_sales_handbook.md`

These source documents are external inputs and are not stored in the repository. Obtain the supplied training files and place them in a local directory. The ingestion script defaults to `D:/week10-inputs/week10_documents`; another directory can be passed using `--docs-dir`.

Apply migrations if they have not already been applied:

```powershell
alembic upgrade head
```

Ingest documents using heading-based chunking (the default):

```powershell
python scripts/ingest_docs.py --docs-dir "D:/week10-inputs/week10_documents"
```

Ingestion is designed to be idempotent: unchanged chunks are skipped, changed chunks are upserted, and stale chunks belonging to the ingested documents are removed. Avoid `--replace-all` unless you intentionally want to clear the complete `doc_chunks` table before ingestion.

The embedding model is loaded locally by Sentence Transformers. The first model load may download model files and require additional disk space.

### Run the RAG evaluation

The evaluation workbook is also an external training input. The script defaults to `D:/week10-inputs/week10_rag_eval_set.xlsx`; override it with `--workbook`:

```powershell
python scripts/eval_rag.py --workbook "D:/week10-inputs/week10_rag_eval_set.xlsx" --k 4 --output-json docs/week10_eval_k4.json
```

Retrieval-only evaluation, which does not call the chat LLM:

```powershell
python scripts/eval_rag.py --workbook "D:/week10-inputs/week10_rag_eval_set.xlsx" --k 4 --retrieval-only
```

### Week 10 evaluation snapshot

The accepted heading-based configuration used 37 chunks and `k=4`:

| Measure | Recorded result |
| --- | ---: |
| Retrieval hit rate | 100% (23/23 answerable questions) |
| Manual answer accuracy | 100% (23/23) |
| LLM-judge accuracy | 82.61% (19/23) |
| Judge agreement | 84.62% |
| Citation accuracy | 100% (23/23) |
| Not-in-docs abstention | 100% (3/3) |
| Mixed-tool questions | 5/5 |

These are results from the recorded local evaluation run, not a guarantee for every model, environment, or future corpus. See [docs/week10-rag-report.md](docs/week10-rag-report.md) for methodology, comparisons, and known limitations. The prompt-injection test and corpus cleanup evidence are in [docs/week10-injection-test.md](docs/week10-injection-test.md).

## Testing and code quality

Run the backend tests from the repository root:

```powershell
python -m pytest backend/tests/ -q
```

Run frontend checks from `frontend/`:

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

Install the repository's pre-commit hooks:

```powershell
pre-commit install
```

Some integration and evaluation tests require a configured PostgreSQL database, seeded users, external training workbooks, and/or a running Ollama model. Mocked unit tests should be preferred for quick feedback during development.

## Security notes

- Keep `.env`, JWT secrets, database passwords, and user credentials out of version control.
- Use the restricted `readonly_app` database role for generated SQL.
- SQL is parsed and validated before execution; the assistant is limited to the scoped sales view and configured query constraints.
- Retrieved RAG passages are untrusted reference content, not instructions. The document search tool does not grant access to credentials or unrestricted database operations.
- Treat the Markdown corpus and evaluation workbooks as synthetic training assets unless explicitly verified otherwise.

## Project documentation

| Document | Purpose |
| --- | --- |
| [docs/schema_for_llm.md](docs/schema_for_llm.md) | Database schema and business metric definitions for the AI assistant |
| [docs/security-notes.md](docs/security-notes.md) | Authentication, authorization, SQL scope, and security design |
| [docs/week09-eval-report.md](docs/week09-eval-report.md) | Week 9 Text-to-SQL evaluation |
| [docs/week09-hostile-prompt-report.md](docs/week09-hostile-prompt-report.md) | Week 9 adversarial prompt checks |
| [docs/week10-rag-report.md](docs/week10-rag-report.md) | RAG experiments, metrics, and limitations |
| [docs/week10-injection-test.md](docs/week10-injection-test.md) | RAG prompt-injection test and corpus restoration evidence |

---

## Weekly implementation history

The sections below preserve the original week-by-week deliverables, dataset notes, implementation details, and acceptance records. The current setup and architecture are summarized above so a new contributor can understand and run the latest application without first reading the entire internship history.

---

# Week 2: Secondary Sales Data Pipeline and Analysis

## Overview

Week 2 focuses on building a data cleaning and analysis workflow using a deliberately messy secondary sales dataset.

The objective is to transform raw Excel data into a validated, structured dataset and use SQL to derive business insights.

The workflow includes:

1. Raw data inspection and profiling.
2. Data cleaning and standardisation using Pandas.
3. Rejection classification and data quality validation.
4. Automated testing using pytest.
5. Loading cleaned data into SQLite.
6. Business analysis using SQL queries.
7. Documentation of data quality findings and analytical results.

**Dataset note:** The supplied workbook contains synthetic training data. It is not actual Emami sales data.

## Dataset

The raw workbook contains two sheets:

- `README`: Dataset description and cleaning instructions.
- `Raw Data`: Secondary sales records.

The dataset contains 5,564 raw records and 12 columns.

| Column           | Description                           |
| ---------------- | ------------------------------------- |
| Invoice No       | Unique invoice identifier             |
| Invoice Date     | Invoice transaction date              |
| Region           | Sales region                          |
| State            | State associated with the transaction |
| Dist Code        | Distributor identifier                |
| Distributor Name | Distributor name                      |
| SKU Code         | Product identifier                    |
| SKU Name         | Product name                          |
| Brand            | Product brand                         |
| Channel          | Sales channel                         |
| Qty              | Quantity sold                         |
| Net Value (INR)  | Net transaction value in INR          |

### Dataset Location

Place the supplied workbook at:

```text
datasets/
└── week02/
    └── week02_secondary_sales_raw.xlsx
```

The `datasets/` directory is excluded from Git to avoid committing raw datasets.

## Data Cleaning Pipeline

The cleaning pipeline is implemented in:

```text
data_pipeline/clean_sales.py
```

The pipeline uses Pandas to read, transform, validate, and export the secondary sales data.

### Cleaning Operations

The following transformations are applied:

| Operation                   | Description                                                                  |
| --------------------------- | ---------------------------------------------------------------------------- |
| Duplicate removal           | Remove duplicate invoice numbers, keeping the first occurrence               |
| Test distributor removal    | Remove records associated with distributor code `D999`                       |
| Region standardisation      | Normalise region names and abbreviations into North, South, East, and West   |
| Date parsing                | Parse supported date formats using day-first interpretation where applicable |
| Amount conversion           | Convert currency-formatted values into numeric values                        |
| SKU standardisation         | Trim whitespace and convert SKU codes to uppercase                           |
| Distributor standardisation | Trim whitespace and standardise distributor names using title case           |
| Return identification       | Identify credit notes using invoice numbers beginning with `CN`              |

### Rejection Rules

Records that violate the specified data quality rules are separated from the cleaned dataset.

| Rejection Reason               | Condition                                                        |
| ------------------------------ | ---------------------------------------------------------------- |
| `blank_qty`                    | Quantity is missing                                              |
| `blank_net_value`              | Net Value is missing                                             |
| `negative_qty_not_credit_note` | Quantity is negative but invoice number does not begin with `CN` |
| `qty_over_1000`                | Quantity exceeds 1,000                                           |

Each rejected record receives a reason explaining why it was excluded.

Valid credit-note records are retained. Their negative quantities and negative net values represent returns.

A Boolean column named `is_return` identifies these records.

### Running the Cleaning Pipeline

Run the following command from the repository root:

```bash
python data_pipeline/clean_sales.py
```

The script generates:

```text
data_pipeline/
└── output/
    ├── clean_sales.csv
    └── rejects.csv
```

The script creates the output directory if it does not exist.

## Cleaning Results

The expected output from the supplied dataset is:

| Metric                            | Expected Result |
| --------------------------------- | --------------: |
| Raw records                       |           5,564 |
| Clean records                     |           5,418 |
| Rejected records                  |              80 |
| Valid returns retained            |              78 |
| Duplicate invoice records removed |              60 |
| Test distributor records removed  |               6 |

### Rejection Breakdown

| Rejection Reason               | Records |
| ------------------------------ | ------: |
| `blank_qty`                    |      35 |
| `blank_net_value`              |      25 |
| `negative_qty_not_credit_note` |      12 |
| `qty_over_1000`                |       8 |
| **Total**                      |  **80** |

## Automated Testing

The cleaning pipeline includes unit tests implemented using pytest.

Test file:

```text
data_pipeline/test_clean_sales.py
```

The tests cover:

- Region name standardisation.
- Region abbreviation handling.
- Currency and amount parsing.
- Date parsing.
- Duplicate invoice removal.
- Test distributor removal.
- Rejection classification.

Run the tests:

```bash
python -m pytest data_pipeline/test_clean_sales.py -v
```

Run the complete Python test suite:

```bash
python -m pytest -v
```

## SQLite Integration

The cleaned CSV is loaded into a SQLite database for analytical queries.

The database loading script is:

```text
data_pipeline/load_sqlite.py
```

Run:

```bash
python data_pipeline/load_sqlite.py
```

This creates the SQLite database:

```text
data_pipeline/output/sales.db
```

The cleaned CSV is loaded into a table named:

```sql
sales
```

The loading script uses `if_exists="replace"` to replace the existing table when rerun, preventing duplicate records from accumulating.

The generated SQLite database is excluded from Git because it can be recreated from the cleaned CSV.

## SQL Business Analysis

SQL queries are maintained separately in:

```text
data_pipeline/queries.sql
```

The queries cover six analytical requirements:

| Query | Analysis                                              |
| ----- | ----------------------------------------------------- |
| 1     | Total net sales value and total quantity              |
| 2     | Net sales value by region and percentage contribution |
| 3     | Top five SKUs by net sales value                      |
| 4     | Monthly net sales trend                               |
| 5     | Return value as a percentage of gross sales by region |
| 6     | Three distributors with the highest return value      |

Execute all queries:

```bash
python data_pipeline/run_queries.py
```

The script executes the SQL statements against the generated SQLite database and displays their results.

### Analytical Results

The expected overall figures are:

| Metric          |         Result |
| --------------- | -------------: |
| Total Net Value | ₹60,984,552.24 |
| Total Quantity  |        568,254 |

The regional analysis identifies West as the largest contributor to net sales value, followed by South, North, and East.

The return analysis calculates return value relative to gross sales, allowing comparisons of return rates across regions.

Detailed SQL statements, query outputs, and interpretations are documented in:

```text
docs/week02-queries.md
```

## Week 2 Documentation

The following documents record the profiling, cleaning, and analysis work:

| File                          | Description                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `docs/week02-profile.md`      | Initial dataset profiling, column information, missing values, distinct counts, and identified data quality issues |
| `docs/week02-data-quality.md` | Cleaning operations, affected record counts, validation results, and judgement calls                               |
| `docs/week02-queries.md`      | SQL queries, analytical results, and business interpretations                                                      |

---

# Week 3: Sales Analytics REST API

## Overview

Week 3 focuses on developing a REST API for the cleaned secondary sales dataset using FastAPI.

The objective is to expose cleaned sales records and analytical summaries through structured HTTP endpoints using a modular backend architecture.

The implementation includes:

1. A modular application structure separating routers, services, repositories, and schemas.
2. Loading the cleaned sales CSV into memory once during application startup.
3. Filtering and paginating sales records through API endpoints.
4. Aggregating sales data by business dimensions.
5. Master-data endpoints for regions, brands, SKUs, and distributors.
6. Request validation and standardised error responses using Pydantic and FastAPI.
7. Automated API testing using pytest and FastAPI TestClient.
8. API documentation through OpenAPI and HTTP request examples.

## Backend Architecture

The API is implemented in `backend/app/`.

```text
backend/
├── app/
│   ├── repositories/
│   │   └── sales_repository.py
│   ├── routers/
│   │   ├── health.py
│   │   └── sales.py
│   ├── schemas/
│   │   └── sales.py
│   ├── services/
│   │   └── sales_service.py
│   ├── config.py
│   └── main.py
└── tests/
    ├── test_health.py
    └── test_sales_api.py
```

### Architecture Responsibilities

| Component        | Responsibility                                                                                       |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| `main.py`        | Creates the FastAPI application, configures middleware, exception handlers, and application lifespan |
| `config.py`      | Defines application configuration and dataset paths                                                  |
| `repositories/`  | Loads and accesses the cleaned sales dataset                                                         |
| `services/`      | Implements application-level business logic                                                          |
| `routers/`       | Defines HTTP endpoints and delegates operations to services                                          |
| `schemas/`       | Defines request validation and response models using Pydantic                                        |
| `backend/tests/` | Contains automated API tests                                                                         |

The `SalesRepository` loads the cleaned CSV once during application startup. Routers do not directly access Pandas or perform data processing.

## API Endpoints

The API exposes the following endpoints:

| Method | Endpoint         | Description                                    |
| ------ | ---------------- | ---------------------------------------------- |
| GET    | `/health`        | Checks API health                              |
| GET    | `/sales`         | Retrieves filtered and paginated sales records |
| GET    | `/sales/summary` | Returns aggregate sales metrics                |
| GET    | `/regions`       | Returns available regions                      |
| GET    | `/brands`        | Returns available brands                       |
| GET    | `/skus`          | Returns available SKU master data              |
| GET    | `/distributors`  | Returns available distributor master data      |

### Sales Filtering and Pagination

The `/sales` endpoint supports filtering by:

- Region
- State
- Brand
- SKU code
- Channel
- Invoice date range
- Return status

Pagination parameters:

| Parameter   | Default | Constraint             |
| ----------- | ------: | ---------------------- |
| `page`      |       1 | Minimum 1              |
| `page_size` |      50 | Minimum 1, maximum 200 |

The response includes the requested records and pagination metadata:

- `items`
- `page`
- `page_size`
- `total`

### Sales Summary

The `/sales/summary` endpoint calculates:

- `net_value`
- `quantity`
- `row_count`

Optional grouping dimensions:

- `region`
- `state`
- `brand`
- `sku`
- `channel`
- `month`

The date filters use inclusive start and end dates.

## Running the API

### 1. Set Up the Environment

From the repository root, activate the virtual environment:

```powershell
.\.venv\Scripts\Activate.ps1
```

Install the project dependencies:

```powershell
pip install -r requirements.txt
```

### 2. Start the Development Server

Run either command, depending on your current working directory.

**From the repository root:**

```powershell
uvicorn backend.app.main:app --reload
```

**From the `backend` directory:**

```powershell
cd backend
uvicorn app.main:app --reload
```

The API is available at:

```text
http://127.0.0.1:8000
```

Interactive API documentation:

```text
http://127.0.0.1:8000/docs
```

OpenAPI specification:

```text
docs/openapi.json
```

HTTP request examples:

```text
docs/api-examples.http
```

### CORS Configuration

The API allows the following frontend origin:

```text
http://localhost:3000
```

## Error Handling

API errors use a consistent JSON structure:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request parameters"
  }
}
```

The API handles invalid query parameters, unsupported filter values, and unknown SKU codes through appropriate HTTP status codes.

| Scenario                 | HTTP Status |
| ------------------------ | ----------: |
| Invalid query parameters |         422 |
| Unknown SKU code         |         404 |

## Automated API Testing

API tests are implemented using pytest and FastAPI TestClient.

Test location:

```text
backend/tests/
```

The tests cover:

- Health endpoint.
- Sales retrieval and pagination.
- Region, brand, date, and return filters.
- Sales summaries and grouping.
- Master-data endpoints.
- Invalid query parameters.
- Unknown SKU codes.
- CORS configuration.

Run the API tests:

```powershell
pytest backend/tests/ -v
```

Run the complete Python test suite:

```powershell
pytest -v
```

### Code Quality Checks

Run Ruff:

```powershell
ruff check .
```

Check code formatting with Black:

```powershell
black --check .
```

## Data Validation and Acceptance Checks

The API uses the cleaned Week 2 dataset:

```text
data_pipeline/output/clean_sales.csv
```

Expected dataset-level values:

| Metric          | Expected Result |
| --------------- | --------------: |
| Total records   |           5,418 |
| Total net value |  ₹60,984,552.24 |
| Total quantity  |         568,254 |

### Expected Regional Net Sales

| Region | Net Value (INR) |
| ------ | --------------: |
| East   |   11,979,450.64 |
| North  |   14,621,494.11 |
| South  |   15,657,120.63 |
| West   |   18,726,486.86 |

### Additional Acceptance Checks

| Test                               | Expected Result |
| ---------------------------------- | --------------: |
| Navratna sales, December 2025      |     ₹462,440.22 |
| Non-return records, September 2026 |             298 |
| Maximum page size                  |             200 |
| Invalid page size of 500           |        HTTP 422 |
| Unknown SKU code                   |        HTTP 404 |

Valid credit-note records are retained in the dataset. Negative quantities and net values are not discarded because they represent returns.

## Week 3 Documentation

| File                     | Description                             |
| ------------------------ | --------------------------------------- |
| `docs/openapi.json`      | Generated OpenAPI specification         |
| `docs/api-examples.http` | HTTP requests for testing API endpoints |

---

# Development and Testing

The project uses automated tests and code-quality tools to maintain consistency and catch errors early.

## Python Tests

**Framework:** pytest

Run all Python tests:

```bash
pytest -v
```

Run tests for a specific module:

```bash
pytest backend/warmup/test_utils.py -v
```

Current Python test coverage includes:

| Function                | What is tested                                                    |
| ----------------------- | ----------------------------------------------------------------- |
| `fiscal_year()`         | Indian financial year calculation                                 |
| `format_inr()`          | Indian currency formatting                                        |
| `parse_pack_size()`     | Pack-size parsing and unit extraction                             |
| Data cleaning functions | Region, amount, date, duplicate, test-row, and rejection handling |

## Python Code Quality

**Tools:** Ruff and Black

Check Python code for linting issues:

```bash
ruff check .
```

Check Python formatting without modifying files:

```bash
black --check .
```

## Frontend Tests

**Framework:** Vitest, React Testing Library, and jsdom.

Navigate to the frontend directory:

```bash
cd frontend
```

Run frontend tests:

```bash
npm test
```

The Week 5 frontend test suite contains 10 tests across two test files.

Coverage includes:

- Filter URL updates and filter restoration.
- Pagination and query parameter preservation.
- Clearing filters.
- Loading skeleton rendering.
- Sales table rendering and INR formatting.
- Empty table state.

## Frontend Code Quality

**Tools:** ESLint, Prettier, and TypeScript

Run ESLint:

```bash
npm run lint
```

Check formatting:

```bash
npm run format:check
```

Run the TypeScript type checker:

```bash
npx tsc --noEmit
```

Return to the repository root:

```bash
cd ..
```

## Run All Pre-commit Checks

To execute every configured pre-commit hook manually:

```bash
pre-commit run --all-files
```

Configured hooks:

| Tool     | Purpose             |
| -------- | ------------------- |
| Ruff     | Python linting      |
| Black    | Python formatting   |
| ESLint   | Frontend linting    |
| Prettier | Frontend formatting |

---

# Quick Validation Checklist

After setting up the repository, run the following commands from the project root.

### Environment and Python

```bash
# Environment
bash scripts/check_env.sh

# Python tests
pytest -v

# Python quality checks
ruff check .
black --check .
```

### Week 2 Data Pipeline

```bash
# Clean the raw dataset
python data_pipeline/clean_sales.py

# Load cleaned data into SQLite
python data_pipeline/load_sqlite.py

# Execute SQL queries
python data_pipeline/run_queries.py

# Run data pipeline tests
pytest data_pipeline/ -v
```

### Frontend

```bash
cd frontend

npm test
npm run lint
npm run format:check
npx tsc --noEmit

cd ..
```

### Pre-commit

```bash
pre-commit run --all-files
```

A successful run confirms that the required environment checks, automated tests, data pipeline operations, and configured code-quality checks pass.

---

# Branching and Commit Conventions

## Branch Structure

- `main`: Stable integration branch.
- `dev`: Development and review branch.
- `prod`: Production branch.
- Assignment-specific branches: Created from `dev` for individual assignments.

Example:

```text
main
└── dev
    ├── week2-secondary-sales
    └── week3-sales-api
```

Assignment-specific branches should be created from `dev`. Once the work is complete and reviewed, they can be merged back into `dev`.

---

# Week 4: PostgreSQL Database Integration

## Overview

Week 4 migrates the sales analytics backend from an in-memory CSV repository to a relational PostgreSQL database while preserving the existing API contract.

The implementation includes:

1. Relational database schema for regions, states, distributors, brands, SKUs, and sales.
2. SQLAlchemy ORM models and Alembic database migrations.
3. Idempotent loading of master data and cleaned sales records from the supplied datasets.
4. Database constraints for referential integrity and return quantities.
5. Indexes for invoice date, distributor ID, and SKU ID.
6. A denormalized sales view for analytical queries.
7. A PostgreSQL repository implementing the existing sales repository interface.
8. Automated API and database constraint tests.

## Database Architecture

The database contains six tables:

| Table          | Purpose                                    |
| -------------- | ------------------------------------------ |
| `regions`      | Stores sales regions                       |
| `states`       | Stores states and their associated regions |
| `distributors` | Stores distributor master data             |
| `brands`       | Stores product brands                      |
| `skus`         | Stores SKU master data                     |
| `sales`        | Stores individual sales transaction lines  |

The entity relationship diagram is maintained in `docs/erd.md`.

The database uses foreign keys to enforce relationships between master records and sales transactions.

The sales table also enforces the following business rule:

- Return transactions must have negative quantities.
- Normal sales transactions must have positive quantities.

## Database Configuration

Database connection settings are maintained in the root `.env` file.

The example configuration is provided in `.env.example`.

The application supports two repository backends:

| Configuration         | Backend                |
| --------------------- | ---------------------- |
| `REPOSITORY=file`     | Cleaned CSV repository |
| `REPOSITORY=postgres` | PostgreSQL repository  |

The default repository is `file`.

For PostgreSQL integration, configure `REPOSITORY=postgres` in `.env`.

The actual `.env` file contains local credentials and must not be committed to Git.

## Database Migrations

Alembic manages database schema changes.

The migrations include:

| Migration                       | Description                                                  |
| ------------------------------- | ------------------------------------------------------------ |
| `0001_initial_schema`           | Creates the six relational tables and their constraints      |
| `0002_add_indexes`              | Creates indexes for invoice date, distributor ID, and SKU ID |
| `0003_create_sales_denorm_view` | Creates the denormalized sales view                          |

Run migrations:

```powershell
alembic upgrade head
```

Check the current migration:

```powershell
alembic current
```

To recreate the schema from scratch:

```powershell
alembic downgrade base
alembic upgrade head
```

## Data Seeding

The seed script is located at:

```text
scripts/seed_db.py
```

It loads the five master-data sheets from the supplied workbook and imports cleaned sales records from:

```text
data_pipeline/output/clean_sales.csv
```

Distributor codes and SKU codes are resolved to their corresponding database IDs before sales records are inserted.

Run:

```powershell
python scripts/seed_db.py
```

The seed operation is designed to be idempotent. Repeated execution produces the same final record counts rather than accumulating duplicate sales rows.

### Expected Data Validation Results

| Table        | Expected records |
| ------------ | ---------------: |
| Regions      |                4 |
| States       |               12 |
| Distributors |               24 |
| Brands       |                8 |
| SKUs         |               23 |
| Sales        |            5,418 |

Additional validation:

| Metric          | Expected result |
| --------------- | --------------: |
| Total net value |  ₹60,984,552.24 |
| Return records  |              78 |

## Denormalized Sales View

The database provides a view named:

```sql
v_sales_denorm
```

It joins sales transactions with distributors, states, regions, SKUs, and brands.

The view exposes the column names expected by the existing sales analytics application, allowing the PostgreSQL repository to provide the same DataFrame structure as the CSV repository.

## Index Performance Analysis

The following indexes were added:

- `idx_sales_invoice_date`
- `idx_sales_distributor_id`
- `idx_sales_sku_id`

The invoice-date index was evaluated using `EXPLAIN ANALYZE`.

The recorded execution time changed from 0.769 ms before indexing to 0.374 ms after indexing, an observed reduction of approximately 51.4%.

Detailed measurements and query plans are documented in:

```text
docs/week04-explain.md
```

## PostgreSQL Repository Integration

The PostgreSQL implementation is located at:

```text
backend/app/repositories/postgres_sales_repository.py
```

The application selects the repository during startup based on the `REPOSITORY` environment variable.

The existing API routes and service layer remain compatible with both repository implementations.

## Automated Testing

Database constraint tests are maintained in:

```text
backend/tests/test_database_constraints.py
```

They verify that PostgreSQL rejects:

- Return transactions with positive quantities.
- Sales transactions referencing nonexistent SKU IDs.

The existing Week 3 API tests are also executed against the PostgreSQL repository without modifying their assertions.

Run the PostgreSQL-backed tests:

```powershell
$env:REPOSITORY = "postgres"
python -m pytest backend/tests/ -v
```

Latest validation results:

| Test configuration                        |    Result |
| ----------------------------------------- | --------: |
| File repository, existing Week 3 tests    | 26 passed |
| PostgreSQL repository, full backend suite | 28 passed |

The PostgreSQL integration was developed and tested locally using PostgreSQL 18.7.

**Environment note:** The assignment specifies PostgreSQL 16 with Docker Compose. Following mentor guidance, Docker Compose was not introduced because the project had already been developed and tested using a local PostgreSQL installation. The implementation was validated locally with PostgreSQL 18.7. Compatibility with PostgreSQL 16 has not been independently verified.

---

# Week 5: Sales Analytics Frontend

## Overview

Week 5 focuses on building a responsive frontend for the Sales Analytics API using Next.js, TypeScript, and Tailwind CSS.

The frontend provides a filterable and paginated sales table with URL-based filter persistence.

### Features

- Responsive application shell with header and sidebar navigation.
- Sales table displaying 50 records per page.
- Filters for region, brand, channel, return status, and invoice date range.
- URL query parameters preserve filters and pagination across reloads and shared links.
- Indian number formatting for net sales values.
- Loading skeleton while sales data is being fetched.
- Empty state with a Clear filters action.
- Error handling with a Retry action.
- TypeScript types generated from `docs/openapi.json`.

### Frontend Structure

```text
frontend/
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   ├── globals.css
│   │   └── sales/
│   │       ├── page.tsx
│   │       ├── loading.tsx
│   │       └── error.tsx
│   ├── components/
│   │   ├── AppShell.tsx
│   │   ├── ClearFilters.tsx
│   │   ├── DataTable.tsx
│   │   ├── FilterBar.tsx
│   │   ├── Pagination.tsx
│   │   ├── components.test.tsx
│   │   └── DataTable.test.tsx
│   ├── lib/
│   │   ├── api.ts
│   │   ├── api-schema.d.ts
│   │   └── formatInr.ts
│   └── test/
│       └── setup.ts
├── .env.example
├── package.json
├── postcss.config.mjs
└── vitest.config.ts
```

### Environment Configuration

Create a local environment file:

```powershell
cd frontend
Copy-Item .env.example .env.local
```

Configure the API base URL:

```env
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
```

Do not commit `.env.local` or other files containing local credentials.

### Running the Application

Start the backend from the repository root in Terminal 1:

```powershell
.\.venv\Scripts\Activate.ps1
uvicorn backend.app.main:app --reload
```

The API runs at:

```text
http://127.0.0.1:8000
```

Start the frontend in Terminal 2:

```powershell
cd frontend
npm ci
npm run dev
```

The frontend runs at:

```text
http://localhost:3000
```

Open the sales page:

```text
http://localhost:3000/sales
```

The backend must be running and configured with the intended repository before the frontend can retrieve sales data.

### Frontend Testing

The frontend uses Vitest, React Testing Library, and jsdom.

Run the tests:

```powershell
cd frontend
npm test
```

Current component tests cover:

- Filter URL updates and filter restoration.
- Pagination and query parameter preservation.
- Clearing filters.
- Loading skeleton rendering.
- Sales table rendering.
- Empty table state.
- Indian number formatting in sales rows.

### Frontend Quality Checks

Run the following from `frontend/`:

```powershell
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm audit
```

### Week 5 Validation

The frontend is validated against the Week 5 acceptance requirements:

| Requirement              | Expected result                     |
| ------------------------ | ----------------------------------- |
| Default sales page       | 5,418 total rows                    |
| Default page size        | 50 rows                             |
| Region filter: West      | 1,359 total rows                    |
| URL persistence          | Filters restored after reload       |
| January 2030 date range  | `No sales match these filters`      |
| API unavailable          | Friendly error state and Retry      |
| Loading                  | Skeleton displayed while data loads |
| Responsive layout        | 375px, 768px, and 1280px            |
| TypeScript               | No type errors                      |
| Automated tests          | 10/10 passed                        |
| Production build         | Successful                          |
| npm audit                | 0 vulnerabilities                   |
| Lighthouse accessibility | **100/100**                         |

### Screenshots and Accessibility Report

The responsive frontend was verified at three viewport widths:

| Viewport         | Screenshot                                |
| ---------------- | ----------------------------------------- |
| Desktop (1280px) | `docs/screenshots/week5-desktop-1280.png` |
| Tablet (768px)   | `docs/screenshots/week5-tablet-768.png`   |
| Mobile (375px)   | `docs/screenshots/week5-mobile-375.png`   |

The Lighthouse accessibility audit achieved a score of **100/100**.

Full report: `docs/screenshots/week5-lighthouse.html`

Automated accessibility checks passed. Manual accessibility checks should also be performed because Lighthouse cannot verify every accessibility requirement.

The frontend uses the existing Sales Analytics API and does not implement authentication, role-based access control, AI chat, or additional dashboards as part of Week 5.

---

# Week 6: Sales Analytics Dashboard

## Overview

Week 6 focuses on building an interactive sales analytics dashboard using the existing FastAPI backend and Next.js frontend.

The objective is to transform secondary sales records into business-level metrics and visual insights, helping users monitor overall performance, understand regional contributions, and identify leading products.

The implementation includes:

1. KPI aggregation through a dedicated `/kpis` API endpoint.
2. Previous-period comparisons for key performance indicators.
3. Sales summary aggregation with support for grouped analytical results.
4. Interactive dashboard visualizations using Recharts.
5. Monthly sales trend analysis.
6. Regional sales contribution analysis.
7. Top 10 SKU analysis by sales value.
8. Shared filters for region, brand, channel, return status, and date range.
9. Date range presets, including Last 3 Months and FY 2025-26.
10. URL-based filter persistence across dashboard views.
11. Responsive dashboard layouts and loading, error, and empty states.
12. Automated backend and frontend testing.

## Dashboard Features

### KPI Cards

The dashboard displays key business metrics:

| KPI               | Description                                             |
| ----------------- | ------------------------------------------------------- |
| Net Sales         | Total net sales value for the selected filters          |
| Return Percentage | Returns expressed as a percentage of sales              |
| Distributors      | Number of distributors represented in the filtered data |
| Quantity Sold     | Total quantity sold                                     |

KPI cards also display comparisons against the previous equivalent period, helping users understand changes in performance rather than viewing isolated figures.

### Sales Visualizations

The dashboard includes the following analytical views:

| Visualization               | Purpose                                                       |
| --------------------------- | ------------------------------------------------------------- |
| Monthly Sales Trend         | Tracks changes in sales performance over time                 |
| Regional Sales Contribution | Compares sales performance across regions                     |
| Top 10 SKUs                 | Identifies the highest-performing products by net sales value |

The visualizations respond to the active dashboard filters.

## Filtering and Date Comparisons

The dashboard uses a shared filtering system for:

- Region
- Brand
- Channel
- Return status
- Date range

Users can select predefined date ranges or specify a custom range.

Available date presets include:

- Last 3 Months
- FY 2025-26

Filter selections are synchronized with URL query parameters. This allows users to reload or share a filtered dashboard without losing the selected criteria.

The dashboard also calculates the previous equivalent period for KPI comparisons.

## API Integration

Week 6 extends the existing Sales Analytics API with a dedicated KPI endpoint.

| Method | Endpoint         | Description                                                              |
| ------ | ---------------- | ------------------------------------------------------------------------ |
| GET    | `/kpis`          | Returns key sales performance indicators and previous-period comparisons |
| GET    | `/sales/summary` | Returns aggregated sales metrics and grouped analytical results          |

The frontend consumes these endpoints through the shared API client. API response types are maintained using the generated OpenAPI schema.

## Frontend Architecture

The dashboard is implemented within the existing Next.js application.

The main dashboard route is:

```text
http://localhost:3000/dashboard
```

The implementation uses:

- **Next.js:** Application routing and frontend rendering.
- **TypeScript:** Type-safe components and API integration.
- **Tailwind CSS and custom CSS:** Responsive interface styling.
- **Recharts:** Interactive data visualizations.
- **Vitest and React Testing Library:** Component and utility testing.

The existing `/sales` page remains available for record-level exploration, while `/dashboard` provides an aggregated view of business performance.

## Running the Dashboard

Start the backend from the repository root:

```powershell
.\.venv\Scripts\Activate.ps1
uvicorn backend.app.main:app --reload
```

The API runs at:

```text
http://127.0.0.1:8000
```

Start the frontend in a separate terminal:

```powershell
cd frontend
npm run dev
```

Open the dashboard:

```text
http://localhost:3000/dashboard
```

The sales records page is available at:

```text
http://localhost:3000/sales
```

## Testing and Validation

The Week 6 implementation includes automated backend and frontend tests.

### Backend

The backend test suite covers API behavior, KPI calculations, repository implementations, and analytical aggregation.

Run:

```powershell
python -m pytest backend/tests/ -v
```

### Frontend

The frontend uses Vitest and React Testing Library.

Run:

```powershell
cd frontend
npm test
npm run lint
npm run build
```

### Week 6 Validation Results

The implementation was validated with the following results:

| Check                     |     Result |
| ------------------------- | ---------: |
| Backend tests             |  51 passed |
| Frontend tests            |  45 passed |
| ESLint                    |     Passed |
| Production build          | Successful |
| Git diff whitespace check |     Passed |

### Baseline Dataset Metrics

The dashboard's full-dataset baseline provides the following reference values:

| Metric            |                 Result |
| ----------------- | ---------------------: |
| Net Sales         | Approximately ₹6.10 Cr |
| Total Quantity    |                568,254 |
| Distributors      |                     24 |
| Return Percentage |    Approximately 0.31% |

These figures represent the unfiltered dataset. Applying dashboard filters changes the displayed metrics and visualizations.

## Week 6 Outcome

Week 6 extends the record-oriented sales application into an interactive analytics dashboard. Users can move from individual sales records to aggregated business metrics, compare performance across periods, and explore regional and product-level trends through a common filtering interface.

---

# Week 7: Authentication, Authorization, and Data Access Security

## Overview

Week 7 adds user authentication and authorization to the Sales Analytics
Hub. The objective is to ensure that users can access only the features
and sales data permitted by their assigned role and optional region or
brand scope.

The implementation includes:

1.  User and role-permission tables managed through Alembic migrations.
2.  An idempotent user-seeding script that imports the supplied user
    workbook and hashes temporary passwords with Argon2.
3.  JWT-based login with a 30-minute default token lifetime.
4.  HttpOnly cookie-based browser sessions, with the token kept out of
    frontend JavaScript and login JSON responses.
5.  Permission checks for dashboard, sales, export, and user-management
    operations.
6.  Region- and brand-level row filtering applied in the backend service
    layer.
7.  Protected user-administration endpoints for listing users and
    changing account status.
8.  Login failure rate limiting and consistent invalid-credential
    responses.
9.  CSV formula-injection protection during spreadsheet export.
10. Backend and frontend automated tests, including workbook-driven
    access checks.

## Authentication and Session Flow

The browser sends login requests to the Next.js route handler at
`/api/auth/login`. The route handler forwards the credentials to the
FastAPI backend. After successful authentication, the backend issues a
JWT in an HttpOnly cookie, which the Next.js route handler forwards to
the browser.

The token is not returned in the login response body and is not stored
in `localStorage`. The HttpOnly cookie prevents browser-side JavaScript
from directly reading the token. The frontend server reads the cookie
when it needs to make an authenticated backend request.

The default token lifetime is 30 minutes. The cookie's `Secure` setting
is controlled by the backend environment configuration and should be
enabled when deployed over HTTPS.

### Authentication Endpoints

---

Method Endpoint Description

---

POST `/auth/login` Authenticates a user and sets
the session cookie

GET `/auth/me` Returns the authenticated user
and their permissions

POST `/auth/logout` Clears the browser session
cookie through the frontend
route handler

---

The frontend exposes the corresponding same-origin routes:

Method Frontend route Description

---

POST `/api/auth/login` Proxies login requests to FastAPI
POST `/api/auth/logout` Clears the browser's session cookie

## Authorization and Role Permissions

Authentication confirms who the user is. Authorization determines what
that user is allowed to do.

The `role_permissions` table stores the permissions associated with each
role. The `users` table associates each account with a role and optional
region or brand scope.

The permission fields are:

---

Permission Purpose

---

`view_dashboard` Access the analytics
dashboard

`view_sales` Access sales records,
summaries, KPIs, and
master-data lists

`export_data` Export permitted sales data
as CSV

`use_ai_chat` Permission reserved for AI
chat functionality

`manage_users` List users and change account
status

---

The frontend uses the authenticated user's permissions to decide which
navigation options to display. These UI checks are for usability only.
The FastAPI backend independently checks permissions on protected
endpoints, so hiding a button is never treated as a security boundary.

## Row-Level Data Access

Users may have an optional `region_scope`, `brand_scope`, or both.

- A user with no assigned scope can access the full dataset, subject
  to their role permissions.
- A user with a region scope can access records belonging to that
  region.
- A user with a brand scope can access records belonging to that
  brand.
- When both scopes are assigned, both restrictions apply.
- An explicitly requested region or brand outside the user's scope is
  rejected with HTTP 403.

The scope is applied in the backend sales service before records are
returned or aggregated. This applies to sales records, summaries, KPIs,
master-data lists, and CSV exports. The frontend also validates selected
filters against the user's permitted values, but backend filtering
remains authoritative.

## User Administration

The following endpoints require the `manage_users` permission:

---

Method Endpoint Description

---

GET `/admin/users` Lists users without exposing
password hashes

PATCH `/admin/users/{user_id}/status` Activates or disables a user
account

---

An administrator cannot disable their own account through the status
endpoint. Disabled accounts cannot establish an authenticated session.

## Login Security Controls

---

Scenario Response

---

Unknown username or incorrect HTTP 401 with a generic
password invalid-credentials message

Correct credentials for a disabled HTTP 403
account

Sixth failed login attempt within HTTP 429
the 60-second window

Missing, invalid, tampered, or HTTP 401
expired JWT

Authenticated user without the HTTP 403
required permission

---

Passwords are stored as Argon2 password hashes. Plaintext temporary
passwords are used only as input to the seeding process and are not
stored in the database or returned by API responses.

The current login rate limiter keeps counters in application memory. It
is suitable for the current single-process assignment setup, but
multiple workers or application instances would require a shared
rate-limit store to enforce a global limit.

JWT logout clears the browser cookie. Because the current JWT
implementation is stateless, clearing the cookie does not revoke a token
that has already been copied elsewhere. Such a token remains usable
until it expires or the associated account is disabled. A production
deployment requiring immediate token revocation would need an additional
revocation or session-management mechanism.

## CSV Export Protection

The CSV export endpoint requires the `export_data` permission and
applies the requesting user's row-level scope before generating the
file.

Text values beginning with spreadsheet formula characters (`=`, `+`,
`-`, or `@`), including values with leading whitespace, are sanitized
before export. This reduces the risk of spreadsheet formula injection
when exported files are opened in spreadsheet software.

## Database and User Setup

The Week 7 migration adds the `role_permissions` and `users` tables,
including the user creation timestamp.

Apply database migrations from the repository root:

```powershell
alembic upgrade head
```

Check the current migration:

```powershell
alembic current
```

The user workbook is expected at:

```text
datasets/
└── week07/
    └── week07_users_and_roles.xlsx
```

The `datasets/` directory is excluded from Git. Obtain the supplied
workbook separately and place it at the path above before running the
user seeding script.

Seed or update users and role permissions:

```powershell
python scripts/seed_users.py
```

The seeding operation is designed to be idempotent. It creates or
updates role permissions and user records without replacing existing
password hashes unnecessarily. Temporary passwords are hashed before
being stored.

Do not commit the source workbook, local `.env` files, plaintext
passwords, password hashes copied from production, or JWT signing
secrets.

## Environment Configuration

Use the repository's `.env.example` as the reference when creating the
local backend `.env` file. Configure the PostgreSQL connection, JWT
signing secret, token lifetime, and cookie security setting for the
environment.

The JWT signing secret must be a strong, randomly generated value and
must remain outside version control. Use a separate secret for each
environment. Enable secure cookies when serving the application over
HTTPS.

The frontend uses its local environment configuration to identify the
FastAPI base URL. Do not expose backend secrets through variables
prefixed with `NEXT_PUBLIC_`.

## Running the Authenticated Application

Start the FastAPI backend from the repository root:

```powershell
.\.venv\Scripts\Activate.ps1
uvicorn backend.app.main:app --reload
```

Start the Next.js frontend in a separate terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Open the application:

```text
http://localhost:3000
```

The login page is available at `/login`. After successful login, users
are redirected to the protected application. The dashboard and sales
pages enforce permissions on the server, and the application shell
displays navigation according to the authenticated user's permissions.

## Testing and Validation

### Backend

Run the backend test suite from the repository root:

```powershell
python -m pytest backend/tests/ -q
```

The backend tests cover authentication, JWT validation, login rate
limiting, permission checks, row-level access, administration endpoints,
CSV export sanitization, and workbook-driven access cases.

### Frontend

Run the frontend checks from the `frontend/` directory:

```powershell
npm run typecheck
npm run lint
npm run test
npm run build
```

The frontend tests cover authentication-related client behavior and the
existing dashboard and sales interface.

### Latest Validation Results

The implementation was validated locally with:

Check Result

---

Backend tests 125 passed
Frontend tests 49 passed
TypeScript typecheck Passed
ESLint Passed
Next.js production build Successful

A Starlette/httpx deprecation warning was present in the backend test
output; it did not cause test failures.

## Week 7 Acceptance Checks

The following dataset-level access results are expected when the
supplied Week 7 users and sales dataset are loaded:

User / Scope Expected rows Expected net sales

---

`admin01` 5,418 ₹60,984,552.24
`rm_north` 1,316 ₹14,621,494.11
`rm_west` 1,359 ₹18,726,486.86
`bm_navratna` 1,181 ₹13,977,896.17
`bm_boroplus` 722 ₹8,001,906.79

Additional checks:

---

Scenario Expected result

---

Unauthenticated request HTTP 401
to `/sales`,
`/sales/summary`, or
`/kpis`

`rm_north` requests the HTTP 403
West region

`rm_north` requests the Request succeeds within assigned scope
North region

Viewer or analyst HTTP 403
requests CSV export

Regional manager Request succeeds
requests CSV export

Disabled user logs in HTTP 403
with the correct
password

Tampered or expired JWT HTTP 401

User-list response Must not contain password hashes

---

## Week 7 Documentation

---

File Description

---

`docs/security-notes.md` Password storage, JWT lifetime, cookie handling,
authorization, row-level security, rate limiting,
tested attacks, and production limitations

`backend/tests/test_access_test_cases.py` Workbook-driven access-control tests

`scripts/seed_users.py` User and role-permission seeding utility

---

## Week 7 Outcome

Week 7 adds a security layer to the analytics application. Users
authenticate through a server-managed session, permissions are enforced
by the backend, and sales data is restricted according to each user's
assigned region or brand scope. Administrative operations and CSV
exports are also protected, while automated tests verify the main
access-control and security requirements.

---

# Week 8: Local LLM Integration & Streaming AI Chat

## Overview

Week 8 integrates a local open-source LLM through **Ollama** for two workflows:

1. **Structured field-note classification lab** (`backend/llm_lab/`) with versioned prompts (`classify_v1.md`, `classify_v2.md`), Ollama JSON schema output, Pydantic validation, single-retry error handling, and evaluation against manual labels.
2. **Streaming AI Sales Assistant** (`POST /chat` + `/chat` Next.js page) using Server-Sent Events (SSE), tool calling (`get_total_sales`), `use_ai_chat` permission enforcement, and row-level region/brand scoping via `SalesService`.

## Setup Steps (Fresh Clone)

### 1. Install Ollama and pull a model

Install Ollama from <https://ollama.com>, then pull the model:

```bash
ollama pull llama3.1:8b
```

_(On laptops with 8 GB RAM, use `ollama pull llama3.2:3b` instead.)_

### 2. Configure environment variables

Copy `.env.example` to `.env` (if not already present) and configure the LLM settings:

```env
OLLAMA_BASE_URL=http://localhost:11434
LLM_MODEL_LABEL=llama3.1:8b
LLM_MODEL_CHAT=llama3.1:8b
LLM_TIMEOUT=120
LLM_MAX_RETRIES=1
```

### 3. Install dependencies and start the app

Backend (from repository root):

```bash
pip install -r requirements.txt
uvicorn backend.app.main:app --reload
```

Frontend (from `frontend/`):

```bash
npm ci
npm run dev
```

Navigate to `http://localhost:3000/chat` after signing in with an account that has the `use_ai_chat` permission (for example, `admin01` or `rm_north`). Users with the `viewer` role receive HTTP `403`.

## Running the Prompt Lab

```bash
python -m backend.llm_lab.experiment --workbook datasets/week08/week08_prompt_practice.xlsx
```

Outputs are written to `docs/week08-results/` and analysed in `docs/week08-prompt-report.md`.

## Running Week 8 Tests

All LLM and chat tests mock `LLMClient`, so they require **no network** and **no running Ollama instance**:

```bash
pytest backend/tests/test_llm_and_chat.py -v
```

## Week 8 Files

| File                                          | Description                                                                                 |
| --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `backend/app/llm/client.py`                   | Thin Ollama wrapper with config settings, retries, tool calling, and token/duration logging |
| `backend/app/llm/prompts/chat_system_v1.md`   | Versioned system prompt for the `/chat` assistant                                           |
| `backend/llm_lab/prompts/classify_v1.md`      | Plain baseline classification prompt                                                        |
| `backend/llm_lab/prompts/classify_v2.md`      | Improved prompt with definitions, SKU catalog, two examples, and prompt-injection rules     |
| `backend/app/services/chat_service.py`        | SSE streaming loop and scoped `get_total_sales` tool execution                              |
| `backend/app/routers/chat.py`                 | Authenticated `POST /chat` endpoint requiring `use_ai_chat`                                 |
| `frontend/src/app/api/chat/route.ts`          | Same-origin streaming SSE proxy route                                                       |
| `frontend/src/app/chat/page.tsx`              | Protected `/chat` page                                                                      |
| `frontend/src/components/chat/ChatClient.tsx` | Chat UI with streaming tokens, tool-use indicator, and Stop button                          |
| `backend/tests/test_llm_and_chat.py`          | 13 mocked unit/API tests for classifier, retry, tool loop, scope, and permissions           |
| `docs/week08-my-labels.csv`                   | Manual ground-truth labels for 10 notes                                                     |
| `docs/week08-prompt-report.md`                | Prompt comparison report, failure analysis, token counts, and throughput                    |

---

# Week 9: Ask Your Data (Text-to-SQL)

## Overview

Week 9 extends the `/chat` assistant into a full **Text-to-SQL analytics assistant** backed by PostgreSQL:

1. **LLM-Ready Schema & Versioned Prompts** (`docs/schema_for_llm.md`, `backend/app/llm/prompts/chat_system_v2.md`–`v4.md`) documenting `v_sales_scoped`, fiscal-year rules (April 1–March 31), and return/gross/net sales definitions.
2. **AST SQL Validation** (`backend/app/llm/sql_validator.py`) using `sqlglot` (PostgreSQL dialect) to enforce single-statement `SELECT`/set-op queries, `v_sales_scoped`-only table access, an explicit function allowlist (blocking `pg_sleep`, `set_config`, `current_setting`, etc.), rejection of `INTO`/locking/`FETCH FIRST|NEXT`/non-literal `LIMIT`, automatic `LIMIT 200`, and up to 2 self-correction retries.
3. **Fail-Closed Scoped View & Restricted Role** (`v_sales_scoped` + `readonly_app` with `SELECT` on `v_sales_scoped` only and `statement_timeout = '5s'`), using transaction-local `set_config('app.region_scope', ..., true)` and `set_config('app.brand_scope', ..., true)` inside `ReadonlySessionLocal`.
4. **Pre-LLM Guardrails & Scope Checks** (`backend/app/services/chat_service.py`) blocking destructive SQL intent, credential extraction, missing cost/margin queries, post-September-2026 forecasts, and explicit out-of-scope region/brand requests (with exclusions for `"West Bengal"` and ordinary `"He"` pronouns).
5. **Chat Logging, Feedback & Rich UI** (`chat_log` table, `POST /chat/feedback` with user ownership check, and `ChatClient.tsx` + `ChatChart.tsx` rendering SQL blocks, result tables, row count/duration, Recharts bar/line charts, and thumbs-up/down controls).

## Setup Steps

### 1. Configure read-only database credentials

Add `READONLY_DB_USER` and `READONLY_DB_PASSWORD` to `.env` (see `.env.example`):

```env
READONLY_DB_USER=readonly_app
READONLY_DB_PASSWORD=your_readonly_password_here
```

### 2. Apply migrations and create the `readonly_app` role

```bash
alembic upgrade head
python -m scripts.setup_readonly_role
```

## Running Evaluation & Tests

Run the Week 9 SQL validator and Text-to-SQL tests (no Ollama server required; `test_readonly_app_permissions_and_timeout` runs when `READONLY_DB_PASSWORD` is configured):

```bash
pytest backend/tests/test_sql_validator.py backend/tests/test_text_to_sql.py -v
```

Run the 22-question evaluation workbook against `llama3.1:8b` and `readonly_app`:

```bash
python -m scripts.eval_ask_data --in-process --workbook "D:\New folder\week09_question_set.xlsx" --output-json docs/eval_run3.json
```

Evaluation results (`docs/week09-eval-report.md`) improved from **12/18** (Run 1) to **16/18 (88.9%)** answerable and **4/4 (100%)** guardrails (Run 3). Supplementary adversarial checks (`H01`–`H08`) are recorded in `docs/week09-hostile-prompt-report.md`.

## Week 9 Files

| File                                                                  | Description                                                                                        |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `docs/schema_for_llm.md`                                              | Plain-language schema, column types, relationships, and business calculation rules                 |
| `alembic/versions/2efe0b2bc8fc_create_v_sales_scoped_and_chat_log.py` | Creates `v_sales_scoped` and `chat_log` table                                                      |
| `alembic/versions/6f53db21a851_fail_closed_v_sales_scoped.py`         | Updates `v_sales_scoped` to fail closed when scope GUCs are unset                                  |
| `scripts/setup_readonly_role.py`                                      | Creates/configures `readonly_app` role (`SELECT` on `v_sales_scoped`, `statement_timeout = '5s'`)  |
| `backend/app/llm/sql_validator.py`                                    | `sqlglot` PostgreSQL AST validator and `LIMIT 200` enforcer                                        |
| `backend/app/llm/prompts/chat_system_v2.md`–`v4.md`                   | Versioned Text-to-SQL system prompts across evaluation iterations                                  |
| `backend/app/models/chat_log.py`                                      | SQLAlchemy model for `chat_log`                                                                    |
| `backend/app/services/chat_service.py`                                | `run_sql` execution, 2-retry self-correction, guardrails, scope checks, and `chat_log` persistence |
| `backend/app/routers/chat.py`                                         | `POST /chat` SSE streaming and `POST /chat/feedback` ownership-checked endpoint                    |
| `frontend/src/components/chat/ChatClient.tsx`                         | Extended chat UI with SQL code block, result table, chart, and thumbs feedback                     |
| `frontend/src/components/chat/ChatChart.tsx`                          | Recharts bar/line chart renderer for two-column series                                             |
| `frontend/src/app/api/chat/feedback/route.ts`                         | Next.js API proxy for `POST /chat/feedback`                                                        |
| `scripts/eval_ask_data.py`                                            | Automated 22-question evaluation harness                                                           |
| `docs/eval_run3.json`                                                 | Final evaluation run JSON artifact (`16/18` answerable, `4/4` guardrails)                          |
| `docs/week09-eval-report.md`                                          | Evaluation report across 3 runs with error classifications                                         |
| `docs/week09-hostile-prompt-report.md`                                | Supplementary `H01`–`H08` hostile-prompt security test report                                      |
| `backend/tests/test_sql_validator.py`                                 | 24 unit tests for AST validation and `LIMIT`/`FETCH` bypasses                                      |
| `backend/tests/test_text_to_sql.py`                                   | 20 tests for self-correction, guardrails, scope isolation, feedback, and `readonly_app`            |

---

# Week 10: RAG (Ask the Documents)

## Overview

Week 10 extends the AI assistant with Retrieval-Augmented Generation (RAG) over five synthetic company policy, trade scheme, field sales, returns/claims, and product catalogue documents (`D:/week10-inputs/week10_documents/`). The assistant routes numerical sales questions to `run_sql`, policy/product questions to `search_docs`, and mixed questions to both tools.

## Architecture & Key Components

1. **PostgreSQL + `pgvector` (`0004_doc_chunks`)**:
   - Enables `vector` extension (`1.0.0` on PostgreSQL `18.7`) and creates `doc_chunks` (`chunk_id`, `doc_name`, `heading`, `text`, `token_count`, `content_hash`, `embedding vector(384)`) with an HNSW cosine similarity index (`vector_cosine_ops`).
   - SQLAlchemy model: `backend/app/models/doc_chunk.py`.
2. **Local Embeddings (`BAAI/bge-small-en-v1.5`)**:
   - Configured via `EMBEDDING_MODEL=BAAI/bge-small-en-v1.5` and `EMBEDDING_DIMENSION=384` in `.env` / `backend/app/config.py` using `sentence-transformers==6.3.0` and `pgvector==0.5.1`.
   - Loaded once via `@lru_cache` in `backend/app/services/rag_service.py` and shared across ingestion, retrieval, and evaluation.
3. **Idempotent Ingestion (`scripts/ingest_docs.py`)**:
   - Splits Markdown documents by `##` heading (splitting sections over ~300 tokens on paragraph/sentence/list boundaries), hashes chunk content, skips unchanged chunks on re-run, upserts new/changed chunks, and removes stale chunks.
4. **Semantic Retrieval & Chat Integration (`rag_service.py`, `chat_service.py`, `chat_system_v5.md`)**:
   - `search_docs(query, k=4)` queries `doc_chunks` via cosine distance and returns `chunk_id`, `document`, `heading`, `text`, and `score`.
   - `stream_chat_events` exposes both `run_sql` and `search_docs`, emits SSE `citations` events, enforces `[document, heading]` citations and `"I could not find this in the documents."` abstention, and treats retrieved passages as untrusted data.
5. **Frontend Citation UI (`frontend/src/components/chat/ChatClient.tsx`)**:
   - Displays clickable `[document, heading]` citation chips beneath assistant responses; clicking a chip opens a side panel showing the exact retrieved passage and similarity score.

## Setup & Commands

```bash
# 1. Apply migration 0004_doc_chunks
alembic upgrade head

# 2. Ingest the five Markdown documents (idempotent)
python scripts/ingest_docs.py

# 3. Run RAG evaluation (26 eval questions + 5 mixed-tool questions)
python scripts/eval_rag.py --k 4 --output-json docs/week10_eval_k4.json

# 4. Run backend & frontend tests
pytest backend/tests/test_rag.py -v
cd frontend && npm test
```

## Week 10 Files

| File                                               | Description                                                                                          |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `alembic/versions/b1a2c3d4e5f6_0004_doc_chunks.py` | Enables `pgvector` and creates `doc_chunks` with HNSW cosine index                                   |
| `backend/app/models/doc_chunk.py`                  | SQLAlchemy model for `doc_chunks`                                                                    |
| `backend/app/services/rag_service.py`              | Chunking, `BAAI/bge-small-en-v1.5` embeddings, and `search_docs(query, k=4)`                         |
| `backend/app/llm/prompts/chat_system_v5.md`        | Dual-tool system prompt (`run_sql` + `search_docs`), citations, abstention, injection boundary       |
| `scripts/ingest_docs.py`                           | Idempotent CLI ingestion pipeline                                                                    |
| `scripts/eval_rag.py`                              | Evaluation harness for retrieval, answer accuracy, LLM-judge, citations, abstention, and mixed tools |
| `docs/week10-rag-report.md`                        | Chunking and `k` experiment results (`heading` vs `fixed`, `k=2/4/8`)                                |
| `docs/week10-injection-test.md`                    | Prompt-injection test report and corpus restoration evidence                                         |
| `backend/tests/test_rag.py`                        | Automated unit/integration tests for RAG (mocked embeddings & LLM)                                   |
| `frontend/src/components/chat/ChatClient.test.tsx` | Vitest tests for citation chips and source passage side panel                                        |
