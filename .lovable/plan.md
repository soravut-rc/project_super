# Plan v2: Collapsible Sidebar + Timeline (Pro) Visual Upgrades

Approved with three constraints. Re-issuing with constraints baked in.

> **Column-name note:** I verified the live `tasks` schema — the completion-date column is `actual_end_date` (no `actual_finish` exists). I'll use `actual_end_date` and label the UI "Actual finish" so the naming matches user expectation without breaking the DB call.

## 1. Global Sidebar — Collapsible

Edit `src/components/app-sidebar.tsx`.

- `collapsed` state, persisted to `localStorage["pm.sidebar.collapsed"]`.
- Width transitions between `w-60` (expanded) and `w-14` (collapsed) via `transition-[width] duration-200 ease-out`.
- Toggle button in the header swaps `<ChevronLeft>` / `<ChevronRight>`.
- Collapsed mode: hides brand text, email/role text, and nav labels; each icon gets a right-side `<Tooltip>` with its label; theme + sign-out become icon-only square buttons stacked vertically.
- Active route highlight preserved on the icon.
- Mobile (`md:hidden`) behavior unchanged.
- No edits to `_app.tsx` — `<main>` flex-grows into the freed pixels automatically.

## 2. Timeline (Pro) — Missing-Dates Fallback (READ-ONLY synthetic dates)

Edit `src/components/gantt/GanttPro.tsx`.

- WBS pane: render undated tasks as today (already does); prepend a small `⚠` glyph next to the title so the user knows why the bar looks faint.
- Chart side: stop filtering undated tasks out of `mapped`. Instead, synthesize fallback dates **purely for rendering**:
  - `start = Monday of current week`, `end = Friday of current week`
  - faint dashed style (`color-mix(in oklab, var(--muted-foreground) 25%, transparent)`)
  - `name` prepended with `⚠ ` and " (needs dates)" suffix
  - `isDisabled: true`
- **Constraint 1 enforcement — no synthetic writes:**
  - Track synthetic IDs in a `Set<string>` (`syntheticIds`) built alongside `mapped`.
  - In `onDateChange`: if `syntheticIds.has(t.id)` → `toast.info("Set start and end dates first")` and `return false`. Never call `dateMut`.
  - In `onProgressChange`: same guard — block the mutation.
  - In `onDelete`: still allowed (deleting a real row by id is safe; no synthetic date is involved).
- Drop the `hiddenCount` toolbar pill (nothing is hidden anymore).

## 3. Timeline (Pro) — Progress Fill, Actual Marker, Today Line

Edit `src/components/gantt/GanttPro.tsx`.

- Add `actual_end_date` to the `TaskRow` type + the `select(...)` columns.
- **Progress fill:** Change `progressColor` from `--primary-foreground` to a darker primary mix so the inner fill is visible:
  - child tasks: `color-mix(in oklab, var(--primary) 65%, black)`
  - parent (project) bars: `color-mix(in oklab, var(--muted-foreground) 65%, black)`
- **Actual-finish marker + Today line — SVG overlay (Constraint 2):**
  - Wrap `<Gantt>` in a `position: relative` div.
  - After mount, query the gantt's own horizontally-scrollable descendant (`querySelector('.ganttVerticalContainer')` then climb to its scroll parent, or fall back to the first scrollable descendant). Cache it in a ref.
  - Render an absolutely-positioned overlay `<svg pointer-events-none>` sized to the chart's full inner pixel width (`dates.length * columnWidth`) and full height. The overlay sits **as a child of the same scrolling container** as the gantt bars — so it scrolls with them and stays pixel-locked. If the library's DOM prevents direct injection, fall back to a sibling overlay with a scroll listener that mirrors `scrollLeft` via `transform: translateX(-scrollLeft)`. Use a `ResizeObserver` + `MutationObserver` so dimensions stay in sync on view change.
  - Mirror the library's `seedDates` to compute `chartStart`:
    - Day view: `chartStart = minDate - 1 day`, `pxPerDay = columnWidth`
    - Week view: `chartStart = startOfWeek(minDate) - 7 days`, `pxPerDay = columnWidth / 7`
    - Month view: `chartStart = startOfMonth(minDate) - 1 month`, `pxPerDay = columnWidth / 30` (approx OK for marker placement)
  - For each non-synthetic mapped task with `actual_end_date`: render a green diamond (rotated 45° square, fill `#16a34a`, stroke `white`, ~10px) at `x = (actualDate − chartStart) * pxPerDay`, `y = HEADER_HEIGHT + rowIndex * ROW_HEIGHT + ROW_HEIGHT/2`. Add `<title>` for hover date.
  - Today line: `<line x1={todayX} x2={todayX} y1={0} y2={chartHeight} stroke="#dc2626" strokeWidth={2}>` rendered last so it's on top. Keep library's `todayColor` faint.

## Files touched

- **Edit:** `src/components/app-sidebar.tsx`
- **Edit:** `src/components/gantt/GanttPro.tsx`

No DB migration. No new dependencies.
