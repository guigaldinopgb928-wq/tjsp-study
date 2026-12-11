import type { Citation } from "@/lib/learning-types";

export type MindMapNode = { id: string; label: string; detail?: string; kind?: "central" | "concept" | "example" | "attention"; source_ids?: string[]; source_note?: string };
export type MindMapEdge = { source: string; target: string; label?: string };
export type MindMap = { id: string; title: string; content?: string; caveat?: string; verified: boolean; nodes: MindMapNode[]; edges: MindMapEdge[]; citations: Citation[] };
export type MindMapSummary = { id: string; title: string; verified: boolean; created_at: string };
