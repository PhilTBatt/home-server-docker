import { mostLessonMail, mostLessons, type EmailData, type KeptMail, type Lesson } from "./store.js";
import type { EmailKind } from "./types.js";

export type Learned = "never" | "less" | null;

export function learnedOf(lessons: readonly Lesson[], sender: string, kind: EmailKind): Learned {
  const lesson = lessons.find((one) => one.sender === sender && one.kind === kind);
  if (lesson === undefined) return null;
  return lesson.from.length >= 2 || lesson.from.some((one) => one.list) ? "never" : "less";
}

export function spared(mail: Pick<KeptMail, "kind" | "list" | "secret" | "grave">): boolean {
  return mail.grave || mail.secret || mail.kind === "account" || (mail.kind === "person" && !mail.list);
}

export function learnedFor(lessons: readonly Lesson[], mail: Pick<KeptMail, "sender" | "kind" | "list" | "secret" | "grave">): Learned {
  return spared(mail) ? null : learnedOf(lessons, mail.sender, mail.kind);
}

const these: Record<EmailKind, string> = {
  bill: "Everyday bill emails",
  tax: "Everyday tax emails",
  government: "Everyday official emails",
  insurance: "Insurance emails like this",
  home: "Emails like this about your home",
  car: "Car emails like this",
  health: "Health emails like this",
  parcel: "Parcel emails like this",
  booking: "Booking emails like this",
  ticket: "Ticket emails like this",
  work: "Work emails like this",
  person: "Emails like this",
  account: "Emails like this",
  other: "Emails like this",
};

export function lessonSays(lessons: readonly Lesson[], mail: Pick<KeptMail, "sender" | "kind" | "list" | "secret">): string {
  const learned = learnedFor(lessons, { ...mail, grave: false });
  if (learned === "never") return `${these[mail.kind]} from them won't come up again. One that's overdue, has failed or has a day you must act by still will.`;
  if (learned === "less") return "Off the list. More like it from them go lower down, and pressing it on another stops them coming up.";
  return "Off the list. The next one from them still comes up.";
}

export function teach(data: EmailData, mail: Pick<KeptMail, "key" | "sender" | "kind" | "list">, at: number): void {
  const lesson = data.lessons.find((one) => one.sender === mail.sender && one.kind === mail.kind);
  const from = [{ key: mail.key, list: mail.list }, ...(lesson?.from ?? []).filter((one) => one.key !== mail.key)].slice(0, mostLessonMail);
  const next: Lesson = { sender: mail.sender, kind: mail.kind, from, at };
  data.lessons = [next, ...data.lessons.filter((one) => one !== lesson)].slice(0, mostLessons);
}

export function unteach(data: EmailData, mail: Pick<KeptMail, "key" | "sender" | "kind">): void {
  data.lessons = data.lessons.flatMap((one) => {
    if (one.sender !== mail.sender || one.kind !== mail.kind) return [one];
    const from = one.from.filter((taught) => taught.key !== mail.key);
    return from.length === 0 ? [] : [{ ...one, from }];
  });
}
