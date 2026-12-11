import type { ReactNode } from "react";
import { requireProducerDashboardAccess } from "@/app/dashboard/rtv/requireProducerDashboardAccess";

export default async function ProducerOnlyLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  await requireProducerDashboardAccess(lang);
  return <>{children}</>;
}
