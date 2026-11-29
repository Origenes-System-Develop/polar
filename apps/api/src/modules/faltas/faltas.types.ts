import { z } from "zod";

export const createFaltaSchema = z.object({
  alunoId: z.string().trim().min(1),
  data: z.string().date(),
  // Costuma receber motivo de saude: limite igual ao dos outros campos livres curtos.
  justificativa: z.string().trim().min(1).max(200).nullable().optional()
});
