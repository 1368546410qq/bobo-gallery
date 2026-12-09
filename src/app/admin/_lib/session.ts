import { redirect } from "next/navigation";
import { getSession, type AdminSession } from "../../../lib/auth";

/** Server-component gate: unauthenticated visitors never see an admin page render. */
export async function requireAdminPage(): Promise<AdminSession> {
  const session = await getSession();
  if (!session) redirect("/admin/login");
  return session;
}
