/** Fills an empty development database. Everything here is sample data for local use only. */
import Chapter from "../models/Chapter.js";
import File from "../models/File.js";
import LearningCenter from "../models/LearningCenter.js";
import Lesson from "../models/Lesson.js";
import Question from "../models/Question.js";
import Quiz from "../models/Quiz.js";
import Scholarship from "../models/Scholarship.js";
import TutorProfile from "../models/TutorProfile.js";
import User from "../models/User.js";
import { saveFile } from "../lib/storage.js";
import { detectType } from "../lib/fileTypes.js";

/** A valid multi-page PDF, padded so that chunked downloads have something to do. */
function samplePdf(pages = 3, padding = 1_500_000) {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", ""];
  const kids = [];
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  for (let i = 1; i <= pages; i++) {
    const stream = `BT /F1 26 Tf 60 740 Td (Sample PDF, page ${i} of ${pages}) Tj 0 -44 Td /F1 15 Tf (For local development only.) Tj ET`;
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${objects.length} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    kids.push(`${objects.length} 0 R`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages} >>`;
  objects.push(`<< /Length ${padding} >>\nstream\n${"0".repeat(padding)}\nendstream`);
  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}
/** Eight seconds of soft tones. */
function sampleWav(seconds = 8, rate = 8000) {
  const n = seconds * rate;
  const b = Buffer.alloc(44 + n);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34);
  b.write("data", 36); b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) b[44 + i] = 128 + 40 * Math.sin((2 * Math.PI * (262 + 66 * Math.floor(i / rate)) * i) / rate);
  return b;
}

const FRACTIONS = `একটি রুটি সমান ৪ ভাগ করে ১ ভাগ খেলে তুমি রুটির চার ভাগের এক ভাগ খেয়েছ। একে লেখা হয় ১/৪।

## লব ও হর
ভগ্নাংশের নিচের সংখ্যাটি হর। এটি বলে পুরো জিনিসটি কত ভাগ করা হয়েছে। উপরের সংখ্যাটি লব। এটি বলে কত ভাগ নেওয়া হয়েছে।

- ৩/৫ ভগ্নাংশে লব ৩, হর ৫
- ১/২ মানে অর্ধেক

## একই হরের যোগ
হর একই থাকলে শুধু লব যোগ করতে হয়।

> ১/৫ + ২/৫ = ৩/৫

## আলাদা হরের যোগ
আগে হর সমান করতে হয়। ১/২ আর ১/৪ যোগ করতে ১/২ কে ২/৪ লিখি।

> ২/৪ + ১/৪ = ৩/৪

## নিজে করো
একটি জমির ১/৩ অংশে ধান আর ১/৩ অংশে পাট চাষ হয়েছে। মোট কত অংশে চাষ হয়েছে?`;
const MATTER = `আমাদের চারপাশের সব পদার্থ সাধারণত তিন অবস্থায় দেখা যায়: কঠিন, তরল ও বায়বীয়।

## কঠিন
কঠিন পদার্থের নির্দিষ্ট আকার ও আয়তন আছে। যেমন ইট, কাঠ, বরফ।

## তরল
তরলের আয়তন নির্দিষ্ট, কিন্তু আকার নেই। যে পাত্রে রাখা হয় সেই আকার নেয়। যেমন পানি, তেল, দুধ।

## বায়বীয়
গ্যাসের নির্দিষ্ট আকার বা আয়তন কোনোটাই নেই। পুরো পাত্রে ছড়িয়ে পড়ে। যেমন বাতাস, জলীয় বাষ্প।

> বরফ গলে পানি হয়, পানি ফুটে জলীয় বাষ্প হয়। পদার্থ একই থাকে, শুধু অবস্থা বদলায়।`;
const SPEECH = `ইংরেজি বাক্যের প্রতিটি শব্দ একটি নির্দিষ্ট কাজ করে। কাজ অনুযায়ী শব্দকে আট ভাগে ভাগ করা হয়। আজ চারটি দেখি।

- **Noun**: নাম বোঝায়। Rahim, river, book
- **Pronoun**: নামের বদলে বসে। he, she, they
- **Verb**: কাজ বোঝায়। read, go, eat
- **Adjective**: দোষ বা গুণ বোঝায়। good, tall, green

> Rahim reads a good book.

এখানে Rahim ও book noun, reads verb, good adjective।`;

export async function seedSampleData() {
  if (await User.estimatedDocumentCount()) return false;
  const person = (firebaseUid, name, role, extra = {}) =>
    User.create({ firebaseUid, name, email: `${firebaseUid}@example.test`, role, verificationStatus: "verified", ...extra });
  const [teacher] = await Promise.all([
    person("teacher", "নমুনা শিক্ষক", "teacher", { subjects: ["গণিত", "বিজ্ঞান"] }),
    person("newteacher", "নতুন শিক্ষক", "teacher", { verificationStatus: "pending" }),
    person("parent", "নমুনা অভিভাবক", "parent"),
    person("admin", "নমুনা অ্যাডমিন", "admin"),
  ]);
  const student = await person("student", "মিনা", "student", { classLevel: 6, district: "টাঙ্গাইল" });

  const chapter = (subjectSlug, classLevel, order, title) => Chapter.create({ subjectSlug, classLevel, order, title });
  const math = await chapter("math", 6, 1, "ভগ্নাংশ");
  const science = await chapter("science", 6, 1, "পদার্থের অবস্থা");

  const lesson = async (data, buffers = []) => {
    const files = [];
    for (const buffer of buffers) {
      files.push(await File.create({ ownerId: teacher._id, purpose: "lesson", ...detectType(buffer), ...(await saveFile(buffer)) }));
    }
    const created = await Lesson.create({
      teacherId: teacher._id, status: "published", isOfflineAvailable: true, ...data,
      files: files.map((f) => ({ fileId: f._id, kind: f.kind, mime: f.mime, bytes: f.bytes, sha256: f.sha256 })),
      totalBytes: files.reduce((n, f) => n + f.bytes, 0),
    });
    await File.updateMany({ _id: { $in: files.map((f) => f._id) } }, { parentId: created._id });
    return created;
  };
  const fractions = await lesson({
    title: "ভগ্নাংশ চেনা ও যোগ করা", description: "রুটি আর জমির উদাহরণে ভগ্নাংশ বুঝি।", classLevel: 6,
    subject: "গণিত", subjectSlug: "math", chapter: math.title, chapterId: math._id, contentType: "text", body: FRACTIONS, duration: 12,
  });
  await lesson({
    title: "ভগ্নাংশের অনুশীলনী (নমুনা PDF)", description: "PDF পড়া ও ডাউনলোড পরীক্ষার জন্য নমুনা ফাইল।", classLevel: 6,
    subject: "গণিত", subjectSlug: "math", chapter: math.title, chapterId: math._id, contentType: "pdf", duration: 10,
  }, [samplePdf()]);
  await lesson({
    title: "কঠিন, তরল ও বায়বীয়", description: "পদার্থের তিন অবস্থা সহজ ভাষায়।", classLevel: 6,
    subject: "বিজ্ঞান", subjectSlug: "science", chapter: science.title, chapterId: science._id, contentType: "text", body: MATTER, duration: 8,
  });
  await lesson({
    title: "Parts of Speech (নমুনা অডিও)", description: "লেখা পাঠের সঙ্গে নমুনা অডিও।", classLevel: 6,
    subject: "ইংরেজি", subjectSlug: "english", contentType: "audio", body: SPEECH, duration: 6,
  }, [sampleWav()]);
  await lesson({
    title: "অনুমোদনের অপেক্ষায় থাকা পাঠ", classLevel: 7, subject: "গণিত", subjectSlug: "math",
    contentType: "text", body: "নমুনা পাঠ।", status: "pending",
  });

  await Quiz.create({
    lessonId: fractions._id, title: "ভগ্নাংশ কুইজ", createdBy: teacher._id, status: "published",
    questions: [
      { text: "৩/৭ ভগ্নাংশে হর কত?", options: ["৩", "৭", "১০", "৪"], correctIndex: 1, explanation: "নিচের সংখ্যাটি হর।" },
      { text: "১/৫ + ২/৫ = ?", options: ["৩/১০", "২/৫", "৩/৫", "১/৫"], correctIndex: 2, explanation: "হর একই, তাই শুধু লব যোগ হয়।" },
      { text: "১/২ এর সমান কোনটি?", options: ["২/৪", "২/৩", "১/৪", "৩/৪"], correctIndex: 0, explanation: "লব ও হর দুটোকেই ২ দিয়ে গুণ করলে ২/৪।" },
    ],
  });
  await Question.create({ studentId: student._id, subject: "গণিত", classLevel: "6", question: "আলাদা হর থাকলে ভগ্নাংশ কীভাবে বিয়োগ করব?" });
  await Scholarship.create({
    title: "নমুনা বৃত্তি (আসল নয়)", description: "এটি শুধু ডেভেলপমেন্টের জন্য তৈরি নমুনা তথ্য।", provider: "নমুনা প্রতিষ্ঠান",
    eligibleClasses: [6, 7, 8], eligibility: ["এটি আসল বৃত্তি নয়"], deadline: new Date(Date.now() + 2 * 86400000), status: "published",
  });
  await TutorProfile.create({
    userId: teacher._id, name: "নমুনা শিক্ষক", district: "টাঙ্গাইল", upazila: "মির্জাপুর", subjects: ["গণিত", "বিজ্ঞান"], classLevels: [6, 7, 8],
    gender: "female", supportType: "free", phone: "01000000000", qualification: "নমুনা তথ্য", verificationStatus: "verified", status: "published",
  });
  await LearningCenter.create({
    name: "নমুনা পাঠাগার (আসল নয়)", type: "library", district: "টাঙ্গাইল", upazila: "মির্জাপুর", facilities: ["বই", "কম্পিউটার"], openingHours: "সকাল ৯টা থেকে বিকেল ৫টা",
  });
  return true;
}
