# Ask Pairy — design

Date: 2026-12-04 · Status: approved by Matthew (mascot and corner button chosen in the visual companion)

## Why

"Ask AirPairy" is a full page in the sidebar that owners rarely find. Matthew wants a friendly assistant that is
always at hand: a waving robot mascot, **Pairy**, in the corner of every dashboard page that opens a compact chat
about the owner's business, without leaving the page.

## Approaches considered

There is one sensible way: keep the assistant backend (read-only business tools, daily limit, conversation sent
by the browser) and replace the page with a global widget in the dashboard layout. A separate chat service or
streaming were not needed for this change.

## What owners see

- **Corner button (option A, chosen):** the full Pairy robot (approved mockup `pairy-v3`) standing bottom-right on
  every `/dashboard/*` page, waving every few seconds, gently floating, a green "online" dot, lifts on hover.
  No circle around it; a soft drop shadow keeps it readable on light and dark themes.
- **Greeting:** a bubble beside Pairy — "**Hi, I'm Pairy 👋** Ask me about your business." — at most once per day
  per business on this device, closable with ×, fades by itself after ~8 s. Never shown while the panel is open.
- **Panel (approved mockup):** navy header with Pairy's face, "Pairy", "AI assistant · reads your figures", a
  minimise button and "New chat"; message bubbles (Pairy's face on its answers); starter chips when empty; a
  "thinking" state; error and limits (questions left today, chat full, daily limit used); input with send;
  footer "Pairy only reads your AirPairy figures · it can't change anything" plus the existing "answers can be
  wrong" note. Desktop: ~380 px wide card above the button. Phones: full-screen sheet.
- **Conversation** lives in `sessionStorage` keyed by business (as today), so it follows the owner across pages
  and never leaks between businesses on one device.

## What changes

- Remove "Ask AirPairy" from the sidebar. `/dashboard/assistant` redirects to `/dashboard?pairy=open`, which opens
  the panel.
- Backend system prompt: the assistant is "Pairy", AirPairy's business assistant. Tools, limits, safety rules unchanged.
- Pairy is not rendered when the assistant is switched off, on print pages (`/dashboard/vouchers/print`), or in print.
- Accessibility: the button has a label ("Ask Pairy"); the panel is a dialog (Esc closes, focus moves to the input
  and back to the button); answers announced via `aria-live`; animations stop under `prefers-reduced-motion`.

## Non-goals

Streaming answers, voice, attachments, new assistant tools, server-side chat history.

## Constraints

Frontend: Next.js 16 / React 19 / Tailwind 4, existing `/api/assistant/status` and `/api/assistant/chat` unchanged.
Mascot is original SVG (no third-party art). No database changes.
