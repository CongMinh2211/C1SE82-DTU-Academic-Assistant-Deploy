"use client";
import Image from "next/image";
import { useState } from "react";
import { VoiceInput } from "@/components/voice-input";
import { Button, CampusImage, Icon } from "@/components/ui";
import { ChatSnowfall, ComposerFrostCorners, ComposerSnowCap } from "@/features/chat/components/chat-snow";
import { homeCopy } from "@/lib/student-copy";
import type { UiLanguage } from "@/lib/language";

// Dùng chung banner và ô hỏi; khách chưa đăng nhập không mở luồng giọng nói/API.
export function HomeHero({ask, name, language="vi",publicView=false}:{ask:(q:string)=>void;name?:string;language?:UiLanguage;publicView?:boolean}) {
 const [input,setInput]=useState("");const copy=homeCopy[language];
 return (<>
      <section className="welcome-hero student-hero">
        <ChatSnowfall variant="hero" />
        <div className="welcome-copy">
          <div className="hero-brand">
            <div className="hero-brand-logos">
              <Image className="dtu-logo" src="/figma/dtu-logo.png" alt="Đại học Duy Tân" width={104} height={51} unoptimized />
              <span className="hero-brand-divider" aria-hidden="true" />
              <Image className="hero-international-logo logo-light" src="/figma/dtu-international-school-logo.png" alt="Khoa Đào tạo Quốc tế - Đại học Duy Tân" width={180} height={22} unoptimized />
              <Image className="hero-international-logo logo-dark" src="/figma/dtu-international-school-logo-dark.png" alt="Khoa Đào tạo Quốc tế - Đại học Duy Tân" width={180} height={22} unoptimized />
            </div>
            <span><b>DTU</b> Academic Assistant</span>
          </div>
          <strong className="student-hero-greeting">{publicView ? "TRỢ LÝ HỌC VỤ CHO SINH VIÊN DUY TÂN" : `${copy.hello}, ${name || "BẠN"}`}</strong>
          <h1>{copy.title}</h1>
          <p>{copy.desc}</p>
          <label htmlFor="home-question" className="hero-question-hint">
            <span className="hero-hint-icon" aria-hidden="true">✦</span>
            {copy.hint}
            <span className="hero-pointing-hand" aria-hidden="true">👇</span>
          </label>
          <div className="home-composer-snow-wrap">
            <ComposerSnowCap />
            <form
              className="question-composer home-question-highlight"
              onSubmit={(e) => {
                e.preventDefault();
                ask(input);
              }}
            >
              <ComposerFrostCorners />
              <Icon name="search" tone="muted" />
              <input
                id="home-question"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                aria-label={copy.placeholder}
                placeholder={copy.placeholder}
                required
                maxLength={2500}
              />
              {!publicView && <VoiceInput value={input} onChange={setInput} />}
              <Button type="submit">{copy.send}</Button>
            </form>
          </div>
          <div className="hero-suggestions"><strong>{copy.try}</strong>{copy.suggestions.map(q => <button type="button" key={q} onClick={() => ask(q)}>{q}</button>)}</div>
        </div>
        <div className="student-hero-visual">
          <CampusImage variant="home" priority />
          <div className="hero-mascot-wrap">
            <Image className="hero-mascot" src="/figma/dtu-assistant-mascot-chest.png" alt="Robot trợ lý DTU đang chào" width={480} height={440} priority />
          </div>
        </div>
      </section>
 </>);
}
