import { describe, expect, it } from "vitest";
import { assistantInstructions, type HubIndex } from "../AssistantAccess";
import { keyName, keySummary } from "../AssistantKeys";

describe("assistant instructions", () => {
  it("are built from the live index and never contain a key", () => {
    const index: HubIndex = {
      schemaVersion: 2,
      caller: { type: "staff", name: "admin", scopes: ["operations", "financials"] },
      rules: ["Never invent mileage."],
      startHere: ["Call fleet-attention first."],
      endpoints: [{ id: "fleet", path: "/api/ai-hub/fleet", scope: "operations", summary: "Every active vehicle.", available: true }],
    };
    const text = assistantInstructions(index, "https://goldenluxuryauto.com");
    expect(text).toContain("GET https://goldenluxuryauto.com/api/ai-hub");
    expect(text).toContain("- Never invent mileage.");
    expect(text).toContain("- GET /api/ai-hub/fleet (operations): Every active vehicle.");
    expect(text).not.toMatch(/glahub_/);
  });
});

describe("what a key may do, in a sentence", () => {
  const cathy = { userId: 41, employeeId: 9, name: "Cathy Ops", email: "cathy@example.com" };
  it("says what it reads and whether it can act", () => {
    expect(keySummary({ adminRead: true, actionsEnabled: true, actsAs: cathy })).toBe("Reads everything an admin can see. Acts as Cathy Ops, with an employee's permissions.");
    expect(keySummary({ adminRead: true, actionsEnabled: true, actsAs: null })).toBe("Reads everything an admin can see. Cannot change anything until you choose who it acts as.");
    expect(keySummary({ adminRead: false, actionsEnabled: false, actsAs: cathy })).toBe("Reads the AI Hub summaries only. Cannot change anything.");
  });
  it("says when a key acts with an admin's permissions, and that even that key needs a person", () => {
    expect(keySummary({ adminRead: true, actionsEnabled: true, actsAs: cathy, adminActions: true })).toBe("Reads everything an admin can see. Acts as Cathy Ops, with an admin's permissions.");
    expect(keySummary({ adminRead: true, actionsEnabled: true, actsAs: null, adminActions: true })).toBe("Reads everything an admin can see. Cannot change anything until you choose who it acts as.");
  });
});

describe("the name a key is saved under", () => {
  it("is what was typed, in lower case with dashes, and nothing the server would refuse", () => {
    expect(keyName("  Office Turo computer ")).toBe("office-turo-computer");
    expect(keyName("Jay's Mac (front desk)")).toBe("jays-mac-front-desk");
    expect(keyName("-ops_bot.2")).toBe("ops_bot-2");
    expect(keyName("x".repeat(60))).toHaveLength(40);
    expect(keyName("!!!")).toBe("");
  });
});
