import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, registerFarmer, getAdmin } from "./helpers.js";

/**
 * DOM-18: phone numbers are stored in one canonical form (01XXXXXXXXX), but
 * the admin user search compared the raw query against it. An operator who
 * typed the number the way the caller read it out — +880…, 880…, with spaces
 * or dashes, or in Bengali digits — found no one. Every spelling that
 * normalizes to a Bangladeshi mobile number now finds that account; partial
 * digits and names still search as before.
 */
describe("admin user search — every spelling of a phone finds the account", () => {
  it("+880, 880, spaced and Bengali-digit spellings all match", async () => {
    const f = await registerFarmer();
    const admin = await getAdmin();
    const local = f.phone; // 01XXXXXXXXX
    const spellings = [
      `+880${local.slice(1)}`,
      `880${local.slice(1)}`,
      `${local.slice(0, 5)} ${local.slice(5, 8)} ${local.slice(8)}`,
      `${local.slice(0, 5)}-${local.slice(5)}`,
      [...local].map((d) => "০১২৩৪৫৬৭৮৯"[Number(d)]).join(""),
    ];
    for (const spelling of spellings) {
      const res = await request(app)
        .get(`/api/v1/admin/users?search=${encodeURIComponent(spelling)}`)
        .set("Authorization", `Bearer ${admin.accessToken}`);
      expect(res.status, spelling).toBe(200);
      expect(res.body.data.items.map((u: { id: string }) => u.id), spelling).toContain(f.user.id);
    }
  });

  it("a partial number still searches by substring", async () => {
    const f = await registerFarmer();
    const admin = await getAdmin();
    const res = await request(app)
      .get(`/api/v1/admin/users?search=${encodeURIComponent(f.phone.slice(-6))}`)
      .set("Authorization", `Bearer ${admin.accessToken}`);
    expect(res.body.data.items.map((u: { id: string }) => u.id)).toContain(f.user.id);
  });
});
