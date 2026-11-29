import { Badge } from "../../components/ui/Badge";
import { STATUS_LABEL, type PrioridadeOcorrencia, type StatusOcorrencia } from "../../services/domain";

// Um termo so na interface: "prioridade" (o mesmo do campo do formulario e da API).
const seloPorPrioridade: Record<
  PrioridadeOcorrencia,
  { label: string; tone: "success" | "warning" | "danger" | "critical" }
> = {
  BAIXA: { label: "Prioridade baixa", tone: "success" },
  MEDIA: { label: "Prioridade média", tone: "warning" },
  ALTA: { label: "Prioridade alta", tone: "danger" },
  URGENTE: { label: "Prioridade urgente", tone: "critical" }
};

export function StatusBadge({ status }: { status: StatusOcorrencia }) {
  const tone = status === "ENCERRADA" || status === "RESOLVIDA" ? "success" : status === "EM_ANALISE" ? "warning" : "info";
  return <Badge tone={tone}>{STATUS_LABEL[status]}</Badge>;
}

export function PrioridadeBadge({ prioridade }: { prioridade: PrioridadeOcorrencia }) {
  const selo = seloPorPrioridade[prioridade];
  return <Badge tone={selo.tone}>{selo.label}</Badge>;
}
