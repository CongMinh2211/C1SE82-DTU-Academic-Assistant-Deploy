export const pendingQuestionKey = "dtu-pending-question-v1";
type Store = Pick<Storage,"getItem"|"setItem"|"removeItem">;
export type PendingQuestion = {question:string;id:string;createdAt:number};
export function sessionStore():Store|null { try {return window.sessionStorage;} catch {return null;} }

export function readPendingQuestion(store:Store|null, now=Date.now()):PendingQuestion|null {
  if(!store) return null;
  try {
    const value=JSON.parse(store.getItem(pendingQuestionKey)||"null");
    if (!value || typeof value.question!=="string" || !value.question.trim() || value.question.length>2500 ||
      typeof value.id!=="string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value.id) ||
      typeof value.createdAt!=="number" || !Number.isFinite(value.createdAt) || value.createdAt>now || now-value.createdAt>30*60*1000) return null;
    return value;
  } catch {return null;}
}

export function savePendingQuestion(store:Store|null,question:string):boolean {
  if(!store) return false;
  const trimmed=question.trim();
  if (!trimmed || trimmed.length>2500) return false;
  try {store.setItem(pendingQuestionKey,JSON.stringify({question:trimmed,id:crypto.randomUUID(),createdAt:Date.now()}));return true;} catch {return false;}
}

// Lấy một lần trước khi gửi; mã requestId giữ nguyên để backend chống trùng khi thử lại.
export function takePendingQuestion(store:Store|null):PendingQuestion|null {
  if(!store) return null;
  try {const value=readPendingQuestion(store);store.removeItem(pendingQuestionKey);return value;} catch {return null;}
}
