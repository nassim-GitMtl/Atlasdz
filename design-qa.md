# Seller Center design QA

- Source visual truth: `/Users/nams/.codex/generated_images/01a236e6-ec14-7791-9ab4-839460b63e13/exec-eebd4d24-8980-4d44-aaa5-0cc60dd805f6.png`
- Implementation screenshot: unavailable
- Intended viewport: 1440 × 1024 CSS px, device scale factor 1
- Source pixels: 1488 × 1057
- Implementation pixels: unavailable
- State: authenticated seller, French, populated offers and delivery coverage

## Full-view comparison evidence

Blocked. The selected mockup was opened and inspected. The updated app compiled on port 3012, but the local synthetic-login security boundary intentionally permits only port 3002. Port 3002 is occupied by a separate stale Seller Center process, so the updated authenticated screens could not be captured without interrupting that process or weakening the security boundary.

## Focused region comparison evidence

Blocked for the same reason. No browser-rendered implementation image was available for a valid combined comparison.

## Findings

- P1: Browser-rendered fidelity is unverified for the Offers table and Delivery coverage workspace.
- P2: Responsive overflow and table density still require visual inspection at desktop and mobile breakpoints.

## Comparison history

- Initial pass: blocked before a valid implementation capture. No visual fixes were made from screenshot evidence.

## Implementation checklist

- Stop or move the stale process on port 3002.
- Start the updated Seller Center on its required port.
- Capture Offers and Delivery at 1440 × 1024 and a narrow breakpoint.
- Compare the Offers capture with the selected mockup in one combined image.
- Fix any P0–P2 differences and repeat.

## Required fidelity surfaces

- Fonts and typography: Manrope and existing weights preserved in code; browser verification blocked.
- Spacing and layout rhythm: table/workspace structure implemented; browser verification blocked.
- Colors and visual tokens: existing Atlas blue and semantic tokens reused; browser verification blocked.
- Image quality and asset fidelity: no new raster assets were introduced; product markers remain text-based because seller product media is not present in the list contract.
- Copy and content: French, Arabic, and English activation copy added; browser verification blocked.

final result: blocked
