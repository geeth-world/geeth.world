/** A page of the docs, made from guru by tools/guides.ts. */
export type Doc = { title: string; html: string; headings: { id: string; text: string; level: number }[]; summary?: string };
