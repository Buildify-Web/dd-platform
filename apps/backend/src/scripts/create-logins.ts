/**
 * One-off: create app logins for the parent and tutor form responses, WITHOUT sending any email.
 *
 * Each account is created in the INVITED state with a random temporary password that is hashed
 * and immediately discarded (nobody is given it). Sign-in therefore returns ACCOUNT_NOT_ACTIVATED.
 * When the app is published, send the set-password email with the existing forgot-password
 * flow (POST /v1/auth/password/forgot), which issues a fresh temporary password for INVITED accounts.
 *
 * Existing emails are skipped, never modified.
 *
 *   pnpm --filter @dd/backend exec tsx --env-file-if-exists=.env src/scripts/create-logins.ts
 */
import { randomBytes } from "node:crypto";
import { nextStaffCode } from "../lib/codes";
import { hashPassword } from "../lib/crypto";
import { db, disconnectDb } from "../lib/db";

type ParentRow = { email: string; name: string; mobile: string };
type TutorRow = { email: string; name: string; mobile: string; address: string; subject: string };

const PARENTS: ParentRow[] = [
  { email: "annajosh001@gmail.com", name: "Omkar J Barve", mobile: "9843668337" },
  { email: "dhanalakshmi.in@gmail.com", name: "Samyuktha.S.D", mobile: "9941213579" },
  { email: "devisri.nada@gmail.com", name: "MR Builders", mobile: "9840885329" },
  { email: "prk181073@gmail.com", name: "SHRI PRANAV NATH", mobile: "9282417632" },
  { email: "vikram13apr1990@gmail.com", name: "Hethika T.G", mobile: "9003419957" },
  { email: "arulramya0512@gmail.com", name: "DD", mobile: "6381863534" },
  { email: "karthci@gmail.com", name: "K.GOKUL", mobile: "9789750725" },
  { email: "sumaiya_g786@yahoo.co.in", name: "MOMIN", mobile: "9003630021" },
  { email: "mythilipriya.ramu@gmail.com", name: "Roshna Sai D", mobile: "9840538974" },
  { email: "niranjanaagr@gmail.com", name: "Venba Karthikeyan", mobile: "7904300655" },
  { email: "bsilpa626@gmail.com", name: "Yashwanth", mobile: "8681840949" },
  { email: "vishnu4prasana@gmail.com", name: "Pravishka P", mobile: "9790867847" },
  { email: "krishnaveniece16@gmail.com", name: "Veni", mobile: "9566635366" },
  { email: "gayathriknn@gmail.com", name: "Darshana", mobile: "8939910179" },
  { email: "amudhan.mano@gmail.com", name: "Rishva", mobile: "9962354544" },
];

const TUTORS: TutorRow[] = [
  { email: "anithastjosephsgarden@gmail.com", name: "C ANITHA", mobile: "7395986023", address: "No:1/3, MunuAdhi street, chitlapakkam, chennai-64", subject: "Maths" },
  { email: "nithyashree03v@gmail.com", name: "Nithyashree V", mobile: "8667744934", address: "No.23, Lakeview street, Ganapathipuram, Chromepet, Chennai-600044", subject: "Maths" },
  { email: "bharathimamdd@gmail.com", name: "Bharathi R", mobile: "7395967913", address: "BF1 Sri Ranga apartment, NO 5/2 LDN Chari street, Ganapathy Puram, Chrompet, Chennai 600044", subject: "Physics" },
  { email: "aishu10it@gmail.com", name: "Aishvarya", mobile: "7358961975", address: "8b Sundaram Colony, 1st Cross Street, Tambaram Sanitorium", subject: "Tamil" },
  { email: "mahavijayakumar27@gmail.com", name: "Mahalakshmi V", mobile: "9952056447", address: "No 93 nethaji nagar main road hasthinapuram chrompet Chengalpattu", subject: "Biology" },
  { email: "ddsrideviaravindh@gmail.com", name: "Sridevi D", mobile: "8754620083", address: "No:7, Kasaya Street, Kalavai, Ranipet Dist, Tamilnadu - 632506.", subject: "Maths" },
];

// A random value nobody is given: the account can only be activated after the set-password email.
const unusablePasswordHash = async () => hashPassword(randomBytes(32).toString("base64url"));

async function main() {
  const results: string[] = [];
  let created = 0;
  let skipped = 0;

  for (const p of PARENTS) {
    const email = p.email.trim().toLowerCase();
    if (await db().user.findUnique({ where: { email } })) {
      skipped++;
      results.push(`SKIP  PARENT  ${email} (already exists)`);
      continue;
    }
    await db().user.create({
      data: {
        email,
        name: p.name,
        mobile: p.mobile,
        role: "PARENT",
        status: "INVITED",
        approvedAt: new Date(),
        tempPasswordHash: await unusablePasswordHash(),
        tempPasswordExpiresAt: new Date(),
      },
    });
    created++;
    results.push(`OK    PARENT  ${email}  ${p.name}`);
  }

  for (const t of TUTORS) {
    const email = t.email.trim().toLowerCase();
    if (await db().user.findUnique({ where: { email } })) {
      skipped++;
      results.push(`SKIP  STAFF   ${email} (already exists)`);
      continue;
    }
    const staffCode = await nextStaffCode();
    await db().user.create({
      data: {
        email,
        name: t.name,
        mobile: t.mobile,
        address: t.address,
        subject: t.subject,
        designation: "Teacher",
        role: "STAFF",
        status: "INVITED",
        approvedAt: new Date(),
        staffCode,
        tempPasswordHash: await unusablePasswordHash(),
        tempPasswordExpiresAt: new Date(),
      },
    });
    created++;
    results.push(`OK    STAFF   ${email}  ${t.name}  ${staffCode}`);
  }

  console.log(results.join("\n"));
  console.log(`\nCreated ${created}, skipped ${skipped}. No email was sent.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDb());
