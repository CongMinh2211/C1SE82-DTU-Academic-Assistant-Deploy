import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";
import { pageSession } from "@/lib/server-api";
import { LandingPage } from "@/features/landing/landing-page";
export default async function Page() {
  if (await pageSession()) redirect(routes.chat);
  return <LandingPage />;
}
