import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { NoteImage } from "@/lib/notes";

export const documents=sqliteTable("documents",{id:text("id").primaryKey(),name:text("name").notNull(),size:integer("size").notNull(),storageKey:text("storage_key").notNull().unique(),createdAt:text("created_at").notNull()});
export const marks=sqliteTable("marks",{id:text("id").primaryKey(),documentId:text("document_id").notNull().references(()=>documents.id,{onDelete:"cascade"}),page:integer("page").notNull(),x:real("x").notNull(),y:real("y").notNull(),name:text("name"),count:integer("count").notNull().default(1),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull()},(table)=>[index("idx_marks_document_count_page").on(table.documentId,table.count,table.page)]);
export const bookmarks = sqliteTable("bookmarks", {
  id: text("id").primaryKey(),
  documentId: text("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  name: text("name"),
  page: integer("page").notNull(),
  x: real("x").notNull(),
  y: real("y").notNull(),
}, (table) => [index("idx_bookmarks_document_page").on(table.documentId, table.page)]);

export const dailyNotes = sqliteTable("daily_notes", {
  date: text("date").primaryKey(),
  title: text("title"),
  documentId: text("document_id").references(() => documents.id, { onDelete: "set null" }),
  content: text("content").notNull().default(""),
  images: text("images", { mode: "json" }).$type<NoteImage[]>().notNull().default([]),
  imageWidths: text("image_widths", { mode: "json" }).$type<Record<string, number>>().notNull().default({}),
  pomodoros: integer("pomodoros").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});

export const studyTimes = sqliteTable("study_times", {
  date: text("date").primaryKey(),
  minutes: integer("minutes").notNull(),
});
export const reviewHistory = sqliteTable("review_history", {
  id: text("id").primaryKey(),
  source: text("source").notNull(),
  step: integer("step").notNull(),
  scheduled: text("scheduled").notNull(),
  status: text("status").$type<"again" | "hard" | "good" | "easy" | "done" | "missed" | "pending">().notNull(),
  nextDate: text("next_date").notNull(),
});

// A completion ID makes retries safe; its insert trigger updates both daily counters atomically.
export const pomodoroSessions = sqliteTable("pomodoro_sessions", {
  id: text("id").primaryKey(),
  date: text("date").notNull(),
  minutes: integer("minutes").notNull(),
  completedAt: text("completed_at").notNull(),
});

export const studyCards = sqliteTable("study_cards", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  content: text("content").notNull(),
});
