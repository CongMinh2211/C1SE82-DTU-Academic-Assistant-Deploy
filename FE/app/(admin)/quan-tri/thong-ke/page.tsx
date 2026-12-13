import { UsageAnalytics } from "@/components/admin-usage";
import { ScreenPage } from "@/components/screen-page";

export default function Page() {
  return (
    <ScreenPage screen="analytics">
      <UsageAnalytics />
    </ScreenPage>
  );
}
