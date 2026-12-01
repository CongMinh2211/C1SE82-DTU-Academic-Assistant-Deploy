import test from "node:test";
import assert from "node:assert/strict";
import { recentSources } from "../features/chat/source-list";
import type { Message, Citation } from "../lib/contracts";

test("source panel deduplicates documents, caps three and preserves source message links", () => {
  const citation = (documentId:string,id:string) => ({documentId,id,title:documentId} as Citation);
  const old = {id:"old",role:"assistant",citations:[citation("b","1"),citation("c","2"),citation("d","3")]} as Message;
  const latest = {id:"new",role:"assistant",citations:[citation("a","1"),citation("a","2")]} as Message;
  const result=recentSources(latest,[old,latest]);
  assert.deepEqual(result.map(r=>r.citation.documentId),["a","b","c"]);
  assert.deepEqual(result.map(r=>r.messageId),["new","old","old"]);
});
