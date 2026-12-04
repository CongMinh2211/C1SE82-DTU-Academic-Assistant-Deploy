---
name: dtu-sprint-qa
description: Run DTU Academic Assistant sprint acceptance workbooks and verify chat answers, citations and timing on Railway.
---

Read the four current Sprint test workbooks in the project documents. Use the Frontend and Backend sheets as the test specification and preserve each original ID in the report.

- Compare the case steps, inputs and expected result to the evidence before marking it passed. Record failures, blocked prerequisites and specification drift per ID.
- Run account, document and configuration mutations against a disposable database with fixture accounts. Use the Railway app for read checks and authorized test conversations.
- For academic answers, check the actual citation URL, page and scope before accepting the answer. Record server response time separately from browser wait time.
- For PDF ingestion, record the original URL, revision, extraction status, page and chunk counts, publication status and an answer that cites the source.
