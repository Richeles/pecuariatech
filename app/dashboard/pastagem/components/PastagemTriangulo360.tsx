"use client";

type Props = {
  status: "carregando" | "sincronizado" | "indisponivel" | "aguardando_cliente";
};

export default function PastagemTriangulo360({ status }: Props) {
  const states = {
    carregando: {
      label: "SINCRONIZANDO",
      className: "bg-yellow-500/10 text-yellow-300 border-yellow-400/20",
    },
    sincronizado: {
      label: "DADOS SINCRONIZADOS",
      className: "bg-emerald-500/10 text-emerald-300 border-emerald-400/20",
    },
    indisponivel: {
      label: "INDISPONÍVEL",
      className: "bg-red-500/10 text-red-300 border-red-400/20",
    },
    aguardando_cliente: {
      label: "AGUARDANDO CLIENTE",
      className: "bg-yellow-500/10 text-yellow-200 border-yellow-400/20",
    },
  };

  const current = states[status];

  return (
    <section className="rounded-3xl border border-[#34D399]/10 bg-[#1A3F2A]/60 p-6 shadow-xl backdrop-blur-sm">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="text-xs font-black tracking-[0.25em] text-[#A7F3D0]/50">
            ARQUITETURA PECUARIATECH
          </div>
          <h2 className="mt-2 text-xl font-bold text-white">
            Triângulo Espelhado 360°
          </h2>
          <p className="mt-1 text-sm text-[#A7F3D0]/60">
            Dados, governança e experiência conectados pelo ciclo ESR.
          </p>
        </div>

        <span className={`inline-flex w-fit rounded-full border px-4 py-2 text-xs font-black ${current.className}`}>
          {current.label}
        </span>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-2xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-5 text-center">
          <div className="text-3xl font-black text-[#34D399]">Y</div>
          <div className="mt-1 font-bold text-white">Dados</div>
          <p className="mt-1 text-xs text-[#A7F3D0]/50">
            Supabase como fonte de verdade.
          </p>
        </div>

        <div className="rounded-2xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-5 text-center">
          <div className="text-3xl font-black text-[#34D399]">Z</div>
          <div className="mt-1 font-bold text-white">Governança</div>
          <p className="mt-1 text-xs text-[#A7F3D0]/50">
            Identidade, autorização e propriedade.
          </p>
        </div>

        <div className="rounded-2xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-5 text-center">
          <div className="text-3xl font-black text-[#34D399]">X</div>
          <div className="mt-1 font-bold text-white">Experiência</div>
          <p className="mt-1 text-xs text-[#A7F3D0]/50">
            Painel operacional PecuariaTech.
          </p>
        </div>
      </div>
    </section>
  );
}