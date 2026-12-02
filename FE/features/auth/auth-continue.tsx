"use client";
import {useEffect} from "react";
import {useRouter} from "next/navigation";
import {readPendingQuestion,sessionStore} from "@/lib/pending-question";
import {routes} from "@/lib/routes";

export function AuthContinue({role}:{role:string}) {
  const router=useRouter();
  useEffect(()=>{
    // OAuth quay về cùng origin/cùng tab; không đưa câu hỏi vào callback URL.
    router.replace(readPendingQuestion(sessionStore())?routes.chat:role==="admin"?routes.dashboard:routes.home);
    router.refresh();
  },[role,router]);
  return <main className="auth-continuing"><p role="status">Đăng nhập thành công. Đang mở không gian của bạn…</p></main>;
}
