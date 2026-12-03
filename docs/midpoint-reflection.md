# Midpoint Reflection: Emami Analytics Hub

**Project:** Emami Insights Hub Mini
**Period:** Weeks 1–6
**Role:** AI and Data Engineering Intern

## 1. Three Things I Learned

### 1. Data quality is the foundation of reliable analytics

I learned that building useful analytics starts well before creating charts or dashboards. Raw sales data can contain duplicate records, inconsistent region names, incorrectly formatted dates, missing values, and return transactions that need special treatment.

Working with Pandas, I learned to profile datasets, apply explicit cleaning rules, separate rejected records with reasons, and validate the cleaned output using SQL queries. This helped me understand why data quality directly affects the accuracy of every downstream report.

### 2. Backend architecture and database design matter as much as the API endpoints

I learned how to structure a backend using separate router, service, repository, and schema layers. Each layer has a distinct responsibility, which makes the application easier to test and maintain.

I also gained practical experience with PostgreSQL, SQLAlchemy models, foreign-key relationships, database migrations, constraints, indexes, and database views. Implementing both CSV-based and PostgreSQL-backed repositories helped me understand how the same application interface can work with different data sources.

### 3. A dashboard should answer business questions, not simply display available data

While building the sales dashboard, I learned to translate business requirements into API responses, KPI calculations, filters, and visualizations.

For example, net sales, return percentage, regional contribution, monthly trends, and top-performing SKUs answer different business questions. I also learned how URL-based filters, parallel API requests, chart selection, Indian currency formatting, loading states, and accessible table alternatives contribute to a useful analytics interface.

## 2. Three Things That Were Hard

### 1. Handling inconsistent data without losing valid information

The data-cleaning stage required careful handling of duplicates, invalid quantities, currency strings, date formats, and credit notes. One difficult part was distinguishing invalid negative quantities from legitimate returns.

The important lesson was that cleaning should follow explicit business rules rather than applying broad transformations that might remove valid records.

### 2. Maintaining consistent behaviour across database repositories

Supporting both CSV and PostgreSQL repositories introduced challenges around aggregation, filtering, joins, and keeping their outputs consistent.

I had to understand how relational joins and foreign keys affect the data returned by a query, and how the repository abstraction should hide the underlying storage implementation from the API layer.

### 3. Connecting frontend filters, backend aggregation, and visualizations

Building the dashboard required several components to work together. A selected filter had to be reflected in the URL, passed to the relevant API requests, and applied consistently to KPI tiles and charts.

I also had to handle chart responsiveness, loading states, empty results, currency formatting, and table toggles. Testing these interactions required more than checking whether individual components rendered successfully.

## 3. One Thing I Would Redo

**I would establish a stronger testing and validation strategy earlier in the project.**

I initially focused on implementing each pipeline, backend layer, and frontend feature as the weekly requirements progressed. In retrospect, I would define reusable test fixtures and validation cases earlier, especially for data-cleaning edge cases, repository consistency, API filter combinations, and frontend state changes.

I would also validate the expected outputs at each layer before integrating them with the next one. This would make integration issues easier to isolate and reduce the time spent debugging problems across multiple layers.

## Closing Reflection

The first six weeks helped me understand the complete path from raw data to a working analytics application: cleaning and validating data, storing it in a relational database, exposing it through APIs, and presenting it through an interactive dashboard.

More importantly, I have started thinking beyond making individual components work. I now pay more attention to data correctness, separation of responsibilities, testability, API contracts, and the business questions that the final product needs to answer.
