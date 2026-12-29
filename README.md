# SurveyLab · 问卷体检台

![Preview](assets/preview.png)

Paste a questionnaire export (Wenjuanxing / Tencent Survey / Excel / CSV) and get a full reliability & validity checkup in seconds: **Cronbach's α, standardized α, per-dimension α, KMO, Bartlett's test, item diagnostics, and careless-response screening** — with a Chinese report you can paste into a thesis. Everything runs locally in your browser; nothing is uploaded or stored.

**Live demo:** https://jk1186439-dotcom.github.io/surveylab-reliability-studio/

## Why
English α calculators only accept numeric codes. Chinese questionnaire exports contain text options （非常同意…), duration columns, and reverse-worded items. SurveyLab handles the whole Chinese workflow: text-option scoring → careless-response flags (straight-lining, missing, too-fast) → reliability/validity → cleaned CSV + Chinese report.

## Features
- Paste / drag-drop / open CSV·TSV; quoted fields supported
- Auto column typing: Likert numbers, Chinese text options (12 option sets, re-based per column), duration, metadata
- Reverse-item marking (auto-detected from headers), editable dimensions with per-dimension α
- Cronbach's α, standardized α, mean inter-item r, corrected item–total r, α-if-item-deleted, item distributions
- KMO (overall) + Bartlett's sphericity test with exact chi-square p-values
- Careless-response screening; optionally recompute excluding flagged responses
- Export: Chinese Markdown report (with a thesis-ready sentence), cleaned scored CSV with flag column
- Liquid-glass UI, light/dark/system theme, mobile-first, PWA offline, zero dependencies

## Run locally
Open `index.html` in any modern browser, or serve the folder: `python3 -m http.server`. Tests: `node tests/core.test.js`.

## Privacy
All computation is local. Pasted data is never uploaded, stored, or sent anywhere; refreshing clears it. The built-in demo dataset is fictional and labelled as such.

## Limits
KMO/Bartlett check factor-analysis suitability only; this is not a full EFA/CFA tool. α/KMO are rules of thumb, not proof of validity — interpret alongside item wording.

## License
MIT
