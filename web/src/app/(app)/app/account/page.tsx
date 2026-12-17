import type { Metadata } from "next";
import { requirePageUser } from "@/lib/server/page-auth";
import { AccountSettings } from "./account-settings";

export const metadata: Metadata = { title: "Account", robots: { index: false } };

export default async function AccountPage() {
  const user = await requirePageUser("/app/account");
  return <AccountSettings email={user.email} name={user.name} emailVerified={user.emailVerified} />;
}
