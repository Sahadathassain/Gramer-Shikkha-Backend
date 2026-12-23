import assert from "node:assert/strict";
import { test } from "node:test";
import { checkAdminTarget } from "../src/lib/adminTarget.js";
import { compareAccounts, maskEmail } from "../src/lib/migration.js";

test("admin is not granted to an unconfirmed address unless chosen by uid", () => {
  const account = { uid: "u", emailVerified: false, disabled: false };
  assert.throws(() => checkAdminTarget(account, {}), /never confirmed/);
  checkAdminTarget(account, { byUid: true });
  checkAdminTarget(account, { remove: true });
  checkAdminTarget({ ...account, emailVerified: true }, {});
  assert.throws(() => checkAdminTarget({ ...account, disabled: true }, { byUid: true }), /disabled/);
});

test("the migration report finds every account that needs a decision", () => {
  const auth = ["admin", "fake", "st", "te", "conflict", "new"].map((uid) => ({ uid, email: `${uid}@x.test`, emailVerified: uid === "admin", admin: uid === "admin" }));
  const firestore = [
    { uid: "admin", role: "admin" }, { uid: "fake", role: "admin" }, { uid: "st", role: "student" },
    { uid: "te", role: "teacher", verificationStatus: "verified" }, { uid: "conflict", role: "teacher" },
  ];
  const mongo = [{ firebaseUid: "conflict", role: "student" }, { firebaseUid: "gone", role: "teacher", verificationStatus: "verified" }, { firebaseUid: "gone", role: "admin" }];
  const r = compareAccounts({ auth, firestore, mongo });
  const ids = (key) => r[key].map((x) => x.uid);
  assert.deepEqual(ids("firestoreAdmins"), ["admin", "fake"]);
  assert.deepEqual(ids("claimAdmins"), ["admin"]);
  assert.deepEqual(ids("mongoAdminsWithoutClaim"), ["gone"]);
  assert.deepEqual(ids("teachersToApproveAgain"), ["te"]);
  assert.deepEqual(ids("roleConflicts"), ["conflict"]);
  assert.deepEqual(ids("verifiedTeachersToConfirm"), ["gone"]);
  assert.deepEqual([r.importedOnNextLogin, r.mustChooseRole, r.profilesWithoutAccount], [2, 2, 2]);
  assert.deepEqual(r.duplicateMongoProfiles, ["gone"]);
  assert.equal(maskEmail("rahim@example.com"), "r***@example.com");
});
