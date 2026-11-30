
# Emami Insights Hub Mini - Wireframes

> Week 5: Frontend Development
>
> Product: Emami Insights Hub Mini
> Reference: http://emamianalytics.in/
> Design direction: Enterprise-native, data-focused, minimal and distinctive.

---

## 1. Design Philosophy

The frontend should feel like a smaller, focused application belonging to
the existing Emami Analytics Hub ecosystem.

The existing Emami Analytics Hub is the primary visual reference.

We are NOT attempting to reproduce its complete functionality. This
application focuses on the Secondary Sales Analytics workflow.

### Design principles

- Preserve the visual identity of the existing Emami Hub.
- Use a persistent left navigation sidebar.
- Use a restrained blue identity for the Sales section.
- Keep the interface light, clean and information-dense.
- Prefer structured layouts over decorative dashboard cards.
- Use whitespace to establish hierarchy.
- Use borders and subtle shadows rather than excessive decoration.
- Prioritize readability of business data.
- Make the interface usable at desktop, tablet and mobile widths.

### Visual direction

| Element | Design |
|---|---|
| Main background | #F8F8FC |
| Surface | #FFFFFF |
| Primary text | #24283A |
| Secondary text | #9298A9 |
| Sales accent | #315FFF |
| Secondary accent | #00A69A |
| Sidebar | #FFFFFF |
| Border | #EAEAF0 |
| Active navigation | Light blue tint |
| Font | Geist Sans or equivalent |
| Border radius | 10-16px |
| Shadows | Subtle, minimal |

Avoid generic SaaS dashboard styling, excessive gradients,
unnecessary KPI cards and decorative charts.

---

# 2. Screen A - Application Shell

Purpose:
Establish the shared application structure and navigation.

The shell consists of:

1. Left sidebar
2. Top application header
3. Main content area

### Desktop Wireframe - 1280px and above

```text
+-----------------------------------------------------------------------+
|                                                                       |
|  +----------------+  +---------------------------------------------+  |
|  |                |  |                                             |  |
|  |    EMAMI       |  |       Search dashboards and sections        |  |
|  |    INSIGHTS    |  |                                             |  |
|  |      HUB       |  |                        Apps  Bell  Profile   |  |
|  |                |  |                                             |  |
|  +----------------+  +---------------------------------------------+  |
|  |                |  |                                             |  |
|  |  HOME          |  |                                             |  |
|  |                |  |                                             |  |
|  |  SALES         |  |              MAIN CONTENT                   |  |
|  |  > Active      |  |                                             |  |
|  |                |  |                                             |  |
|  |  DASHBOARD     |  |                                             |  |
|  |                |  |                                             |  |
|  |  LOGIN         |  |                                             |  |
|  |                |  |                                             |  |
|  |                |  |                                             |  |
|  |                |  |                                             |  |
|  +----------------+  +---------------------------------------------+  |
|                                                                       |
+-----------------------------------------------------------------------+
```

### Sidebar

- Emami Insights Hub branding at the top.
- Home navigation item.
- Sales navigation item.
- Dashboard placeholder.
- Login placeholder.
- Sales is highlighted when the current route is /sales.
- Use recognizable icons and restrained section colors.
- Sidebar remains visible on desktop.

### Header control scope

- Application name or brand identity.
- Search area (visual placeholder for now).
- Profile area.
- Main navigation actions where appropriate.
- Search is a visual placeholder. Search functionality is not included in Week 5.
- Apps is a visual placeholder.
- Notifications are non-functional placeholders.
- Profile is a visual placeholder. Authentication is outside Week 5 scope.
- Do not implement backend integrations for these controls.

### Main content

- Uses the remaining available viewport width.
- Consistent horizontal padding.
- No unnecessary nested containers.
- Responsive spacing.

### Mobile Wireframe - 375px

```text
+-----------------------------------+
|                                   |
|  [Menu]  EMAMI HUB       [Profile]|
|                                   |
+-----------------------------------+
|                                   |
|  Sales Analytics                  |
|                                   |
|  Main content                     |
|                                   |
|                                   |
|                                   |
|                                   |
+-----------------------------------+
```

On mobile:

- Sidebar collapses into a navigation drawer.
- A menu button opens and closes navigation.
- Header controls remain accessible.
- Main content uses the available width.
- No horizontal page scrolling.

---

# 3. Screen B - Sales Analytics

Route: /sales

Purpose:
Allow users to explore secondary sales records using filters,
inspect individual transactions and navigate through paginated results.

### Desktop Wireframe - 1280px

```text
+-----------------------------------------------------------------------+
| SIDEBAR  |  SEARCH                         APPS  BELL  PROFILE        |
|          +------------------------------------------------------------+
|          |                                                            |
| HOME     |  Home / Sales                                              |
|          |                                                            |
| SALES    |  [SALES ICON]  Sales Analytics                             |
| ACTIVE   |                Secondary sales performance and records     |
|          |                                                            |
| DASHBOARD|------------------------------------------------------------|
|          |                                                            |
| LOGIN    |  FILTERS                                                   |
|          |                                                            |
|          |  Region     Brand      Channel       Return                |
|          |  [All v]    [All v]    [All v]        [All v]               |
|          |                                                            |
|          |  Date From             Date To              [Clear]        |
|          |  [YYYY-MM-DD]          [YYYY-MM-DD]                        |
|          |                                                            |
|          |------------------------------------------------------------|
|          |                                                            |
|          |  SALES RECORDS                                             |
|          |                                                            |
|          |  Showing 5,418 rows                    50 rows per page    |
|          |                                                            |
|          |------------------------------------------------------------|
|          |                                                            |
|          | Date       Distributor  SKU    Brand    Channel  Qty  NSV  |
|          |------------------------------------------------------------|
|          |                                                            |
|          | 2026-...  Dist A       SKU01  Navratna  GT       120  ₹... |
|          | 2026-...  Dist B       SKU02  Boroplus  MT        85  ₹... |
|          | 2026-...  Dist C       SKU03  Zandu     GT       210  ₹... |
|          | 2026-...  Dist D       SKU04  Navratna  MT        50  ₹... |
|          | 2026-...  Dist E       SKU05  Boroplus  GT        95  ₹... |
|          |                                                            |
|          |  ...                                                       |
|          |                                                            |
|          |------------------------------------------------------------|
|          |                                                            |
|          |  Showing 1-50 of 5,418 records                             |
|          |                                                            |
|          |               [Previous]  1  2  3 ... 109 [Next]             |
|          |                                                            |
+-----------------------------------------------------------------------+
```

### FilterBar

Filters:

1. Region
2. Brand
3. Channel
4. Date From
5. Date To
6. Return (Yes / No / All)

Requirements:

- Every input has an accessible label.
- Filter changes update the URL query parameters.
- Date inputs use debounced updates.
- A Clear Filters action resets all filters.
- Pagination resets to page 1 when filters change.

### API Integration Contract

The frontend must follow the existing FastAPI backend contract.

Endpoint:

GET /sales

Filter mapping:

| Frontend Field | API Query Parameter | Type |
|---|---|---|
| Region | region | string |
| Brand | brand | string |
| Channel | channel | string |
| Date From | date_from | YYYY-MM-DD |
| Date To | date_to | YYYY-MM-DD |
| Return | is_return | boolean |
| Current Page | page | integer |
| Page Size | page_size | integer |

Return filter mapping:

| UI Selection | API Query Parameter |
|---|---|
| Yes | is_return=true |
| No | is_return=false |
| All | Omit is_return |

Default API parameters:

- page_size is fixed at 50 for the Week 5 implementation.
- The frontend must send page_size=50 to the API.
- Page size does not need to be user-configurable.

The API response contains:

- items: Sales records for the requested page.
- page: Current page number.
- page_size: Number of records per page.
- total: Total matching records across all pages.

Implementation requirements:

- Use the existing API endpoint.
- Do not duplicate filtering logic in the frontend.
- Let the backend handle filtering and pagination.
- Use the total field to display the matching record count.
- Use the API response to calculate the total number of pages.
- Handle API validation errors gracefully.
- Do not use TypeScript any types.

Base URL:
- Read the API base URL from NEXT_PUBLIC_API_URL.
- Construct the sales endpoint using the base URL and /sales.
- Do not hardcode localhost or a production API URL in components.

### DataTable

Columns:

| Column | Description |
|---|---|
| Date | Invoice date |
| Distributor | Distributor name |
| SKU | Product SKU |
| Brand | Product brand |
| Channel | Sales channel |
| Quantity | Sold quantity |
| Net Value | Net sales value in INR |

Requirements:

- Use semantic HTML table elements.
- Table headers must use scope="col".
- Display INR using the formatInr utility.
- Display 50 records per page.
- Maintain readable column spacing.
- Provide a mobile-friendly table presentation.
- Horizontal scrolling is permitted inside the table container when necessary.
- The overall page must never introduce horizontal scrolling.
- Ensure table headers and values remain readable at smaller widths.
- Preserve access to all seven columns on mobile.

### Pagination

- Previous and Next controls.
- Current page indicator.
- Total records count.
- 50 rows per page.
- Page number stored in the URL.
- Disabled states at the first and last page.

### Expected initial state

```text
URL: /sales

Total records: 5,418
Rows per page: 50
Current page: 1
Active filters: None
```

### Data Display Rules

- Sample table rows in this document are illustrative only.
- Actual records must come from the FastAPI backend.
- Total record counts must come from the API response.
- Never hardcode 5,418 or 1,359 as displayed values.
- Currency values must be formatted using formatInr.
- Empty results must display the designated empty state.
- Loading, error and empty states must never display fabricated records.
- The values 5,418 and 1,359 are expected backend validation results for the current seed dataset.
- They must not be used as frontend constants.
- The displayed count must always come from the API response.

### Filtered state example

```text
URL:
/sales?region=West&page=1

Total records: 1,359
Rows per page: 50
Current page: 1
Active filters:
- Region: West
```

---

# 4. Screen C - Loading, Empty and Error States

Purpose:
Communicate the current data-fetching state clearly and allow
users to recover from problems.

## A. Loading State

```text
+-----------------------------------------------------------------------+
|                                                                       |
|  SALES ANALYTICS                                                      |
|                                                                       |
|  FILTERS                                                              |
|  [Region] [Brand] [Channel] [Date] [Return]                            |
|                                                                       |
|  SALES RECORDS                                                        |
|                                                                       |
|  Loading sales records...                                             |
|                                                                       |
|  +---------------------------------------------------------------+    |
|  |  [Skeleton] [Skeleton] [Skeleton] [Skeleton] [Skeleton]        |    |
|  +---------------------------------------------------------------+    |
|  |  [Skeleton] [Skeleton] [Skeleton] [Skeleton] [Skeleton]        |    |
|  +---------------------------------------------------------------+    |
|  |  [Skeleton] [Skeleton] [Skeleton] [Skeleton] [Skeleton]        |    |
|  +---------------------------------------------------------------+    |
|  |  [Skeleton] [Skeleton] [Skeleton] [Skeleton] [Skeleton]        |    |
|  +---------------------------------------------------------------+    |
|                                                                       |
+-----------------------------------------------------------------------+
```

Behavior:

- Display skeleton rows while the API request is pending.
- Avoid flashing an empty state during loading.
- Preserve the existing layout dimensions.
- Do not display misleading zero values.

## B. Empty State

Example:
User selects a date range in January 2030.

```text
+-----------------------------------------------------------------------+
|                                                                       |
|  SALES ANALYTICS                                                      |
|                                                                       |
|  FILTERS                                                              |
|  [Region] [Brand] [Channel] [Date] [Return]                            |
|                                                                       |
|  SALES RECORDS                                                        |
|                                                                       |
|                                                                       |
|                       No sales match these filters                    |
|                                                                       |
|                  Try changing your selected filters.                  |
|                                                                       |
|                         [Clear Filters]                               |
|                                                                       |
|                                                                       |
+-----------------------------------------------------------------------+
```

Behavior:

- Display the exact message:
  "No sales match these filters"
- Provide a Clear Filters button.
- Clear Filters resets the URL parameters.
- Fetch the default sales records again.

## C. Error State

Example:
FastAPI backend is unavailable.

```text
+-----------------------------------------------------------------------+
|                                                                       |
|  SALES ANALYTICS                                                      |
|                                                                       |
|  FILTERS                                                              |
|  [Region] [Brand] [Channel] [Date] [Return]                            |
|                                                                       |
|  SALES RECORDS                                                        |
|                                                                       |
|                                                                       |
|                         Unable to load sales data                     |
|                                                                       |
|                 The sales service is currently unavailable.          |
|                                                                       |
|                     Please check your connection and retry.          |
|                                                                       |
|                              [Retry]                                  |
|                                                                       |
+-----------------------------------------------------------------------+
```

Behavior:

- Display a friendly error message.
- Do not expose internal stack traces.
- Provide a Retry button.
- Retry triggers a fresh API request.
- Preserve the selected filters and URL state.

---

# 5. Responsive Design Requirements

The interface must work at three viewport widths.

| Viewport | Expected behavior |
|---|---|
| 375px | Collapsed navigation, compact filters, mobile table treatment |
| 768px | Compact navigation, adaptive filter layout |
| 1280px | Full sidebar, complete header, desktop table |

### Mobile considerations

- No horizontal page scrolling.
- Navigation becomes a drawer.
- Filter controls stack into a single column or compact grid.
- Table should use a mobile-friendly presentation or a
  horizontally scrollable table region contained within its panel.
- Buttons must remain large enough to operate comfortably.
- Text must not be clipped.

---

# 6. URL State Management

Every filter and pagination value must be represented in the URL.

Example:

```text
/sales?region=West&brand=Navratna&channel=GT&page=2
```

Expected behavior:

1. Selecting a filter updates the URL.
2. Changing pages updates the URL.
3. Refreshing restores the same filters and page.
4. Sharing the URL reproduces the same view.
5. Clearing filters removes the filter parameters.
6. Invalid or unsupported values are handled safely.

### Query Parameter Mapping

Use the following URL parameter names:

| Filter | URL Parameter |
|---|---|
| Region | region |
| Brand | brand |
| Channel | channel |
| Date From | date_from |
| Date To | date_to |
| Return | is_return |
| Page | page |

Example:

/sales?region=West&brand=Navratna&channel=GT&page=2

Date example:

/sales?date_from=2030-01-01&date_to=2030-01-31

Additional rules:

- Use is_return=true or is_return=false.
- An unselected return filter must be omitted.
- Omit default page=1 from the URL unless required.
- Changing any filter resets pagination to page 1.
- Changing pages preserves all active filters.
- Clearing filters resets the page to 1.
- Invalid query parameter values must be handled safely.
- URL state must remain the source of truth for the selected filters and page.

Date parameters should use ISO format:

```text
/sales?date_from=2030-01-01&date_to=2030-01-31
```

---

# 7. Accessibility

- Semantic HTML landmarks.
- Properly labelled filter inputs.
- Keyboard-operable navigation and controls.
- Visible keyboard focus indicators.
- Accessible button names.
- Table headers with appropriate scope.
- Appropriate contrast ratios.
- Meaningful loading and error announcements.
- Avoid relying on color alone to communicate status.

Target Lighthouse accessibility score: 90 or above.

---

# 8. Implementation Scope

### Included in Week 5

- Next.js application.
- AppShell.
- Sidebar navigation.
- Responsive header.
- Sales page.
- FilterBar.
- DataTable.
- Pagination.
- Typed API client.
- OpenAPI-generated TypeScript types.
- URL state synchronization.
- Loading, error and empty states.
- INR formatting.
- Accessibility.
- Vitest and Testing Library tests.

### Not included in the initial Week 5 implementation

- Full Emami Hub homepage.
- Microsoft authentication integration.
- Real role-based authorization.
- AI chat interface.
- Supply Chain, Marketing and other department dashboards.
- Production notification system.
- Advanced analytics charts.

These features are outside the immediate Week 5 frontend deliverable.

---

# 9. Acceptance Checklist

- [ ] AppShell implemented.
- [ ] Sidebar navigation works.
- [ ] Responsive layout works at 375px, 768px and 1280px.
- [ ] Unfiltered API response reports 5,418 total records.
- [ ] Default pagination displays 50 rows.
- [ ] Region West API response reports 1,359 total records.
- [ ] All filters synchronize with URL parameters.
- [ ] Refresh restores filter and pagination state.
- [ ] Date inputs are debounced.
- [ ] Loading skeleton works.
- [ ] Empty state works.
- [ ] Clear Filters works.
- [ ] Error state works.
- [ ] Retry works after API recovery.
- [ ] INR formatting is correct.
- [ ] At least six frontend tests pass.
- [ ] No TypeScript any types.
- [ ] ESLint passes.
- [ ] Next.js production build passes.
- [ ] Lighthouse accessibility score is at least 90.
- [ ] README updated.
- [ ] Pull request opened into dev.

---

**Design principle:**

The goal is not to make another dashboard that looks impressive
in a screenshot.

The goal is to build a practical, reliable sales analytics
interface that feels like a natural extension of Emami Insights Hub.
