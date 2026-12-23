/**
 * Anyone can sign up with somebody else's address until it is confirmed, so an address
 * alone is not proof. An unconfirmed account can only be chosen by its exact uid.
 */
export function checkAdminTarget(account, { byUid, remove }) {
  if (remove) return;
  if (account.disabled) throw new Error("This account is disabled in Firebase.");
  if (!account.emailVerified && !byUid) {
    throw new Error(
      `The address of this account was never confirmed, so it may belong to someone else.\n` +
      `Ask the person to confirm it or log in with Google. If you are certain, use: --uid ${account.uid}`
    );
  }
}
