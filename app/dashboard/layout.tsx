import { DashboardProvider } from "./DashboardContext";

export const dynamic = 'force-dynamic';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <DashboardProvider>
      <div className="pt-dashboard min-h-screen">{children}</div>
    </DashboardProvider>
  );
}