# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**DataPicker** is a Chrome Extension system for selective web data collection. Users browse any web page (static or dynamic SPA/Ajax), capture text/elements via a floating toolbar, and store them in a local SQLite database. A Site Space dashboard provides per-domain organization.

The project is in **planning/early implementation phase** — PRD v2.0, TRD v2.0, and a 68-task breakdown exist but no source code has been written yet. All documents are in Korean.

## Architecture

```
Chrome Extension (Manifest V3)
├── interceptor.js   — XHR/Fetch intercept (injected at document_start)
├── dynamic.js       — SPA route detection, MutationObserver, wait-for mode, Shadow DOM
├── core.js          — Floating toolbar, pick mode, save logic (was content_script.js in v1)
├── background.js    — Service worker: API relay, offline queue, context menus, alarms
├── popup.html/js    — Extension popup UI (stats, wait-for config, XHR toggle)
└── toolbar.css

Backend (FastAPI + SQLAlchemy + SQLite)
├── main.py          — REST API on :8000
└── migrate_v2.py    — DB migration script
```

### Key inter-module communication
- Modules communicate via `window.__dpCore`, `window.__dpDynamic` global objects
- `chrome.runtime.sendMessage` bridges content scripts ↔ background service worker
- Custom event `dp:routechange` signals SPA navigation from dynamic.js to core.js

### Data flow
1. User selects text/element or wait-for/XHR intercept triggers capture
2. Content script sends `SAVE_DATA` message to background.js
3. Background.js POSTs to `POST /api/collect` (or queues offline)
4. Backend auto-extracts `domain` and `path` from URL, stores in SQLite

## Tech Stack

- **Extension**: Vanilla JS, Chrome Manifest V3, MutationObserver, History API wrapping
- **Backend**: Python, FastAPI, SQLAlchemy ORM, SQLite (`datapicker.db`)
- **Site Space Dashboard**: React (planned, EPIC 11)
- **Architecture diagrams**: `ArchDiagram.jsx` (React component for visualization)

## API Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/collect` | Save collected item (v2 adds `selector`, `xhr_url`, `domain`, `path`) |
| GET | `/api/stats` | Collection statistics |
| GET | `/api/items` | List all items |
| DELETE | `/api/items/{id}` | Delete item |
| GET | `/api/export/csv` | Export all as CSV |
| GET | `/api/sites` | List domains with counts (v2) |
| GET | `/api/sites/{domain}/items` | Items filtered by domain (v2) |
| GET | `/api/sites/{domain}/export` | CSV export per domain (v2) |

## DB Schema

Single table `collected_items` with UUID PK. v2 adds columns: `domain` (indexed), `path`, `selector`, `xhr_url`. Types: `text`, `element`, `xhr`, `wait`.

## Key Design Decisions

- `interceptor.js` runs at `document_start` so it can wrap XHR/fetch before page scripts execute
- `dynamic.js` and `core.js` run at `document_end`
- XHR intercept is **OFF by default**, toggled via popup
- SPA route detection wraps both `history.pushState/replaceState` and listens to `popstate`, with 300ms debounce
- MutationObserver uses `requestAnimationFrame` throttling
- XHR response size capped at 100KB
- `webNavigation` permission used as backup SPA detection in background

## Task Structure

Tasks follow `EPIC-{num}-{num}` ID scheme (e.g., `BE-01-03`, `EXT-02-01`). See `Tasks.md` for the full 68-task breakdown across 12 epics.

## Language

All documentation (PRD, TRD, Tasks) is written in Korean. Code comments and variable names use English with Korean debug/toast messages.
