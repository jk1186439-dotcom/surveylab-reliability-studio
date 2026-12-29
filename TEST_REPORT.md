# Test Report — SurveyLab v1.0.0 (2026-12-29)
- Core tests: `node tests/core.test.js` — 10,685 assertions passed, including:
  - Hand-computed α (=0.75 case, identical items =1), analytic KMO for equicorrelated
    matrix (0.6923), Bartlett on identity matrix, chi-square p-values vs known critical
    values (df=1/2/10 at p=0.05), matrix inverse/determinant, duration parsing
    (seconds / 1分30秒 / mm:ss / h:mm:ss), CSV quoting + TSV + headerless parsing,
    Chinese option re-basing, reverse-item effect on α, straight-liner/missing flags.
  - 300-trial fuzz: α ≤ 1, correlation matrix symmetric & bounded, KMO ∈ [0,1].
  - Demo (fictional, seeded): α=0.754, KMO=0.777, 5 flagged responses.
- Syntax check: `node --check` on core.js/app.js/sw.js.
- DOM contract: every getElementById target exists in index.html (scripted check).
- Local HTTP: all assets 200. Secret/PII scan: no hits. External links: GitHub footer only.
- NOT verified (no headless browser in this environment): multi-width real screenshots,
  real-device touch, clipboard/download clicks, PWA install, Lighthouse. Preview image is
  a program-rendered illustration using fictional demo values, not a screenshot.
