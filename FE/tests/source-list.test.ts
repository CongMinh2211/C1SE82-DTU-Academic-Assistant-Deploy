import test from "node:test";
import assert from "node:assert/strict";
import { deduplicateMessageCitations, recentSources } from "../features/chat/source-list";
import type { Message, Citation } from "../lib/contracts";

test("source panel deduplicates documents, caps three and preserves source message links", () => {
  const citation = (documentId:string,id:string) => ({documentId,id,title:documentId} as Citation);
  const old = {id:"old",role:"assistant",citations:[citation("b","1"),citation("c","2"),citation("d","3")]} as Message;
  const latest = {id:"new",role:"assistant",citations:[citation("a","1"),citation("a","2")]} as Message;
  const result=recentSources(latest,[old,latest]);
  assert.deepEqual(result.map(r=>r.citation.documentId),["a","b","c"]);
  assert.deepEqual(result.map(r=>r.messageId),["new","old","old"]);
});

test("deduplicateMessageCitations collapses duplicate URL/document citations to a single number and deduplicates inline markers", () => {
  const citations = [
    { id: "1", documentId: "doc-1", revisionId: "rev-1", title: "Sổ tay ĐKHT", url: "https://duytan.edu.vn/sotay.pdf" },
    { id: "2", documentId: "doc-2", revisionId: "rev-2", title: "ĐKHP HK II", url: "https://duytan.edu.vn/dkhp-hk2.pdf" },
    { id: "3", documentId: "doc-2", revisionId: "rev-2", title: "ĐKHP HK II", url: "https://duytan.edu.vn/dkhp-hk2.pdf#page=2" },
    { id: "4", documentId: "web", revisionId: "", title: "ĐKHP HK II", url: "https://duytan.edu.vn/dkhp-hk2.pdf/" },
    { id: "5", documentId: "doc-3", revisionId: "rev-3", title: "Quy định 3197" },
    { id: "6", documentId: "doc-3", revisionId: "rev-3", title: "Quy định 3197" },
  ] as Citation[];
  const result = deduplicateMessageCitations(
    "Ý 1 [1]\n\nÝ 2 [2] [3]\n\nÝ 3 [3] [4]\n\nÝ 4 [5] [6]",
    citations,
  );
  assert.equal(result.citations.length, 3);
  assert.deepEqual(
    result.citations.map((c) => [c.displayId, c.originalId, c.title]),
    [
      ["1", "1", "Sổ tay ĐKHT"],
      ["2", "2", "ĐKHP HK II"],
      ["3", "5", "Quy định 3197"],
    ],
  );
  assert.equal(result.content, "Ý 1 [1]\n\nÝ 2 [2]\n\nÝ 3 [2]\n\nÝ 4 [3]");
});
