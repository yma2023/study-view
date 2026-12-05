export type NoteImage = { url: string; name: string };
export type Note = {
  date: string;
  title: string;
  documentId: string | null;
  content: string;
  images: NoteImage[];
  imageWidths: Record<string, number>;
  pomodoros: number;
  updatedAt: string;
};

// A null title identifies records written before titles were stored separately.
export function normalizeNote<T extends { title: string | null; content: string }>(note: T) {
  if (note.title !== null) return { ...note, title: note.title };
  const [title, ...body] = note.content.split(/\r?\n/);
  return { ...note, title, content: body.join("\n") };
}
