type SpeechResult = { isFinal: boolean; 0: { transcript: string } };

export function normalizeVoiceSpeech(text: string): string {
  return text.replace(/(\p{Script=Han})[ \t\u00a0]+(?=[\p{Script=Han}，。！？；：、,.!?;:])/gu, "$1").trim();
}

export function appendVoiceTranscript(draft: string, speech: string, limit = 2500): string {
  const spoken = normalizeVoiceSpeech(speech.replace(/\s+/g, " "));
  if (!spoken || draft.length >= limit) return draft;
  const last = Array.from(draft).at(-1) || "";
  const first = Array.from(spoken)[0];
  const adjacentHan = /\p{Script=Han}/u.test(last) && /\p{Script=Han}/u.test(first);
  const punctuation = /^[.,!?;:%，。！？；：、।]/u.test(spoken);
  const space = last && !/\s/u.test(last) && !adjacentHan && !punctuation ? " " : "";
  return (draft + space + spoken).slice(0, limit).replace(/[\uD800-\uDBFF]$/, "");
}

export function readVoiceTranscript(results: ArrayLike<SpeechResult>) {
  let final = "";
  let interim = "";
  // Every event includes the cumulative results; rebuilding avoids duplicating
  // confirmed segments and lets the browser retract provisional words.
  for (const result of Array.from(results)) {
    if (result.isFinal) final = appendVoiceTranscript(final, result[0]?.transcript || "");
    else interim = appendVoiceTranscript(interim, result[0]?.transcript || "");
  }
  return { final, preview: appendVoiceTranscript(final, interim) };
}
