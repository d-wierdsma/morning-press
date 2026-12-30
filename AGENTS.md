# AGENTS.md

## UI Component Library (`ui-sdk`)

This app uses `@ui-sdk/react` and `@ui-sdk/core` (`https://ui-sdk.dev`) for UI primitives.

- Always consult `node_modules/@ui-sdk/react/docs/llms.txt` before adding or editing UI primitives.
- Consult individual component docs under `node_modules/@ui-sdk/react/docs/components/` for exact props and usage patterns.
- Always import each primitive from its subpath entry (e.g., `@ui-sdk/react/dialog`, `@ui-sdk/react/toggle`, `@ui-sdk/react/radio`, `@ui-sdk/react/toast`).
- Keep `@layer ui-sdk;` at the top of `src/index.css` followed by `@import "tailwindcss";` and `@import "@ui-sdk/core/web.css" layer(components);`.

## Gemini API

- Uses the official `@google/genai` SDK (`client.interactions.create`) with `gemini-helium` as the default model.
- Gracefully falls back to RSS-only curation when `GEMINI_API_KEY` is not set.
