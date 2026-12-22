import type { ReactNode } from "react";
import FinanceiroAtalho from "./components/FinanceiroAtalho";
export default function FinanceiroLayout({ children }: { children: ReactNode }) {
  return <><div className="[&:empty]:hidden mb-4"><FinanceiroAtalho ocultarNoPrincipal /></div>{children}</>;
}
