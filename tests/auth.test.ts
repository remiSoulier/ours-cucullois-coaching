/**
 * Authentification et rôles.
 *
 * Le parcours réel : le coach ouvre l'accès (script d'administration), l'athlète demande son
 * lien depuis l'écran de connexion, le reçoit par e-mail (boîte locale Mailpit), et le lien
 * ouvre sa session. Les inscriptions libres sont fermées.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, anonyme, env, ok, supprimerComptes } from "./support/supabase";
import { ouvrirAccesAthlete, ouvrirAccesCoach } from "../scripts/acces";

const run = Date.now().toString(36);
const emailAthlete = `athlete-${run}@test.local`;
const emailCoach = `coach-${run}@test.local`;
const emailInconnu = `inconnu-${run}@test.local`;
const nomAthlete = `Athlète auth ${run}`;

let athleteId: string;
const comptes: string[] = [];

/** Dernier e-mail reçu par une adresse dans la boîte locale, avec son lien de connexion. */
async function dernierLien(email: string): Promise<{ sujet: string; lien: string } | null> {
  for (let essai = 0; essai < 20; essai++) {
    const recherche = await fetch(`${env.mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`).then((r) => r.json());
    const id = recherche.messages?.[0]?.ID;
    if (id) {
      const message = await fetch(`${env.mailpitUrl}/api/v1/message/${id}`).then((r) => r.json());
      const lien = String(message.HTML).match(/href="([^"]*\/auth\/confirm\?[^"]*)"/)?.[1]?.replaceAll("&amp;", "&");
      return lien ? { sujet: message.Subject, lien } : null;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
}

beforeAll(async () => {
  athleteId = ok(await admin.from("athlete").insert({ nom: nomAthlete }).select("id").single()).id;
});

afterAll(async () => {
  await admin.from("athlete").delete().eq("id", athleteId);
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data.users) if (u.email?.endsWith(`-${run}@test.local`)) comptes.push(u.id);
  await admin.from("coach").delete().in("user_id", comptes);
  await supprimerComptes(comptes);
});

describe("ouverture des accès", () => {
  it("rattache un compte à la fiche de l'athlète", async () => {
    const { userId } = await ouvrirAccesAthlete(admin, nomAthlete, emailAthlete);
    const fiche = ok(await admin.from("athlete").select("user_id").eq("id", athleteId).single());
    expect(fiche.user_id).toBe(userId);
  });

  it("est rejouable sans effet de bord", async () => {
    await expect(ouvrirAccesAthlete(admin, nomAthlete, emailAthlete)).resolves.toBeDefined();
  });

  it("refuse une fiche introuvable ou déjà rattachée à un autre compte", async () => {
    await expect(ouvrirAccesAthlete(admin, `Personne ${run}`, emailAthlete)).rejects.toThrow(/0 fiche/);
    await expect(ouvrirAccesAthlete(admin, nomAthlete, `autre-${run}@test.local`)).rejects.toThrow(/déjà un autre compte/);
  });

  it("refuse qu'un même compte soit coach et athlète", async () => {
    await ouvrirAccesCoach(admin, `Coach ${run}`, emailCoach);
    await expect(ouvrirAccesCoach(admin, "x", emailAthlete)).rejects.toThrow(/compte de l'athlète/);
  });
});

describe("connexion par lien magique", () => {
  it("n'envoie rien et ne crée aucun compte pour une adresse inconnue", async () => {
    const { error } = await anonyme().auth.signInWithOtp({ email: emailInconnu, options: { shouldCreateUser: false } });
    expect(error).not.toBeNull();
    const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
    expect(data.users.some((u) => u.email === emailInconnu)).toBe(false);
  });

  it("ne crée aucun compte même si on le demande : inscriptions fermées", async () => {
    const { error } = await anonyme().auth.signInWithOtp({ email: emailInconnu, options: { shouldCreateUser: true } });
    expect(error).not.toBeNull();
  });

  it("envoie un lien en français qui passe par /auth/confirm, et ce lien ouvre la session de l'athlète", async () => {
    ok(await anonyme().auth.signInWithOtp({ email: emailAthlete, options: { shouldCreateUser: false } }));
    const mail = await dernierLien(emailAthlete);
    expect(mail?.sujet).toMatch(/lien de connexion/);
    const url = new URL(mail!.lien);
    expect(url.pathname).toBe("/auth/confirm");
    expect(url.searchParams.get("type")).toBe("email");

    const client = anonyme();
    ok(await client.auth.verifyOtp({ token_hash: url.searchParams.get("token_hash")!, type: "email" }));
    expect(ok(await client.rpc("mon_role"))).toBe("athlete");

    // Usage unique : le même lien ne rouvre pas de session.
    const rejoue = await anonyme().auth.verifyOtp({ token_hash: url.searchParams.get("token_hash")!, type: "email" });
    expect(rejoue.error).not.toBeNull();
  });

  it("le lien expire au bout de 15 minutes", async () => {
    const reglages = await fetch(`${env.url}/auth/v1/settings`, { headers: { apikey: env.anonKey } }).then((r) => r.json());
    expect(reglages.disable_signup).toBe(true);
    // otp_expiry n'est pas exposé par l'API : on vérifie la configuration versionnée.
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("supabase/config.jsonc", "utf8")).toMatch(/"otp_expiry": 900,/);
  });
});

describe("rôles", () => {
  it("donne le rôle coach au compte coach", async () => {
    ok(await anonyme().auth.signInWithOtp({ email: emailCoach, options: { shouldCreateUser: false } }));
    const mail = await dernierLien(emailCoach);
    const client = anonyme();
    ok(await client.auth.verifyOtp({ token_hash: new URL(mail!.lien).searchParams.get("token_hash")!, type: "email" }));
    expect(ok(await client.rpc("mon_role"))).toBe("coach");
  });

  it("ne donne aucun rôle à un compte rattaché à rien", async () => {
    const email = `orphelin-${run}@test.local`;
    const cree = ok(await admin.auth.admin.createUser({ email, email_confirm: true }));
    comptes.push(cree.user!.id);
    const lien = ok(await admin.auth.admin.generateLink({ type: "magiclink", email }));
    const client = anonyme();
    ok(await client.auth.verifyOtp({ token_hash: lien.properties!.hashed_token, type: "email" }));
    expect(await client.rpc("mon_role").then((r) => r.data)).toBeNull();
    expect(ok(await client.from("athlete").select("id"))).toEqual([]);
  });

  it("refuse mon_role à un visiteur non connecté", async () => {
    const r = await anonyme().rpc("mon_role");
    expect(r.error).not.toBeNull();
  });
});
