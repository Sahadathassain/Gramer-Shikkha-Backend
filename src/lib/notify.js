import Notification from "../models/Notification.js";

const ignoreDuplicates = (error) => {
  const errors = error.writeErrors ?? [error];
  if (!errors.every((e) => (e.code ?? e.err?.code) === 11000)) throw error;
};

/** Sends once per user and dedupeKey. A notification failure never fails the request. */
export async function notify(userIds, { type, title, body = "", link = "", dedupeKey }) {
  if (!userIds.length) return;
  try {
    await Notification.insertMany(
      userIds.map((userId) => ({ userId, type, title, body, link, dedupeKey })),
      { ordered: false }
    ).catch(ignoreDuplicates);
  } catch (error) {
    console.error("Notification failed:", error.message);
  }
}
