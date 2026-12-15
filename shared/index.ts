export interface Build { character: { name: string; level: number }; passiveNodeIds: number[]; skillGroups: { skillId: string; level: number; supports: string[]; minionCount: number }[]; equipment: { slot: string; itemText: string }[] }
export interface CalculationResult { status: "unsupported" | "success" | "error"; totalDps: number | null; warnings: string[] }
