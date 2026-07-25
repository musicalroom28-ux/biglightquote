# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Running the App

No build step. Open `index.html` directly in a browser, or serve it with any static server:

```
npx serve .
# or
python -m http.server 8080
```

External dependencies are loaded from CDN: `html2canvas` and `jsPDF` (for PDF export), `Noto Sans KR` (Google Fonts).

## Architecture

Single-page app — three files with no framework, no module system, no bundler.

### State (`app.js`)

All mutable data lives in one global `state` object:

```js
{
  projectInfo: { eventName, clientName, quoteDate, eventDate, managerName },
  personnel: [{ grade, count, unitPrice, days }, ...],   // always exactly 3 rows (1급/2급/3급)
  equipment: [{ id, category, itemName, qty, unitPrice, days }, ...],
  extraFees: [{ id, name, description, amount }, ...],
  discounts:  [{ id, name, description, amount }, ...],
  vatApplied: bool,
  _nextId: number   // incremented for each new equipment/extraFee/discount row
}
```

State is persisted to `localStorage` under key `stage-lighting-quote-v1` on every mutation.

### Render pattern

Each section follows the same two-tier update model:

- `render*Table()` — full tbody re-render from state (called on add/remove)
- `refresh*Row(id)` + `refresh*Subtotal()` — lightweight DOM patch for field edits
- `refreshSummary()` — always recalculates all totals and updates the right-side panel

### Fixed vs. dynamic equipment rows

Equipment items with `category !== '기타장비'` are "fixed" (무빙스팟, 무빙워시): their name is read-only and they have no delete button. User-added rows have `category === '기타장비'`.

### PDF generation flow

1. `showPreview()` calls `buildPDFHTML()` which renders a self-contained HTML string into `#pdf-content` (styled to 794px wide / A4 proportions).
2. `downloadPDF()` rasterises that DOM node with `html2canvas` at 2× scale, then slices the canvas into A4 pages with `jsPDF`.

### CSS layout

Two-column grid (`1fr 280px`) at ≥1024 px. Summary panel is `position: sticky`. PDF preview styles (`.pdf-*`) are scoped inside `#pdf-content` and must survive `html2canvas` capture, so they use inline-compatible properties only.
