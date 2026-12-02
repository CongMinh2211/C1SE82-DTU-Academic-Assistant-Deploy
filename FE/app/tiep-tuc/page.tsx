import {redirect} from "next/navigation";
import {pageSession} from "@/lib/server-api";
import {routes} from "@/lib/routes";
import {AuthContinue} from "@/features/auth/auth-continue";

export default async function Page() {
  const session=await pageSession();
  if(!session) redirect(routes.login);
  return <AuthContinue role={session.user.role||"user"} />;
}
