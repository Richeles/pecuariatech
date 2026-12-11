export const dynamic = 'force-dynamic';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="pt-dashboard min-h-screen">{children}</div>;
}