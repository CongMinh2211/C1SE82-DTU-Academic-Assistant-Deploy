---
name: dtu-sprint-qa
description: Run DTU Academic Assistant sprint acceptance workbooks and verify chat answers, citations and timing on Railway.
---

Read the four current Sprint test workbooks in the project documents. Use the Frontend and Backend sheets as the test specification and preserve each original ID in the report.

- Compare the case steps, inputs and expected result to the evidence before marking it passed. Record failures, blocked prerequisites and specification drift per ID.
- Run account, document and configuration mutations against a disposable database with fixture accounts. Use the Railway app for read checks and authorized test conversations.
- For academic answers, check the actual citation URL, page and scope before accepting the answer. Record server response time separately from browser wait time.
- For PDF ingestion, record the original URL, revision, extraction status, page and chunk counts, publication status and an answer that cites the source.

For chat regressions, run `npm run test:chat:verified` on known examples before measuring on Railway. Capture historical questions from the requested page before replaying, so new turns do not shift the page boundary. Normalize punctuation and spelling for duplicate grouping, but keep distinct semesters, course sections, names, and follow-up context. Replay only academic/public questions or sanitized fixtures and reconstruct the relevant previous turn where needed.

Mark a factual answer as correct only when the expected claim matches the applicable primary source and the citation supports the claim. Record acceptable clarification for an ambiguous name separately from missing evidence. For cases without a reference answer, mark the result for review. Record server processing time and request-to-result wall time separately.
