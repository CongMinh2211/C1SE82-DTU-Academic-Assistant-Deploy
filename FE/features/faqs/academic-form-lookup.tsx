"use client";

import { useState } from "react";
import { useApp } from "@/components/app-provider";
import { ButtonLink, Card, SearchInput } from "@/components/ui";
import { academicForms, normalizeFormQuery } from "@/lib/academic-forms";

export function AcademicFormLookup() {
  const { language } = useApp();
  const [query, setQuery] = useState("");
  const key = normalizeFormQuery(query);
  const copy = {
    vi: ["Tìm biểu mẫu", "Tên mẫu hoặc thủ tục", "Mở PDF chính thức", "Chưa tìm thấy mẫu phù hợp."],
    en: ["Find a student form", "Form or procedure name", "Open official PDF", "No matching form."],
    hi: ["विद्यार्थी फ़ॉर्म खोजें", "फ़ॉर्म या प्रक्रिया का नाम", "आधिकारिक PDF खोलें", "कोई फ़ॉर्म नहीं मिला।"],
  }[language];
  const forms = academicForms.filter((form) =>
    form.pattern.test(key) || normalizeFormQuery(form.title + " " + form.sourceTitle).includes(key),
  );
  return (
    <Card>
      <section aria-label={copy[0]}>
        <h2>{copy[0]}</h2>
        <SearchInput aria-label={copy[1]} placeholder={copy[1]} value={query} onChange={(event) => setQuery(event.target.value)} />
        {forms.map((form) => (
          <details className="faq-item" key={form.id} open={key && forms.length === 1 ? true : undefined}>
            <summary className="faq-question"><strong>{form.title}</strong></summary>
            <div className="faq-answer">
              <p>{form.instructions}</p>
              <small>{form.scope}</small>
              <div className="row"><ButtonLink href={form.url}>{copy[2]}</ButtonLink></div>
            </div>
          </details>
        ))}
        {forms.length === 0 && <p role="status">{copy[3]}</p>}
      </section>
    </Card>
  );
}
