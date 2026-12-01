/**
 * Render-level checks for the sign-off sheet (FR-08 AC-08.3, B-07). These render the real component to HTML,
 * so a reason dropped in JSX fails here even when the view model (sign-off.ts) is correct.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEPARTMENT_LABEL } from "../../../lib/workflow";
import { getCaseViewMock } from "../mock/api";
import { MOCK_NOW, mockCases } from "../mock/data";
import { buildSignOff } from "../sign-off";
import { SignOffSheet } from "../sign-off-sheet";

/** HTML text with tags stripped and entities decoded, whitespace collapsed. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

async function render(id: string) {
  const r = await getCaseViewMock(id, "u-admin-sen");
  if (!r.ok) throw new Error(r.message);
  const sheet = buildSignOff(r.data);
  const html = renderToStaticMarkup(createElement(SignOffSheet, { sheet, asOf: MOCK_NOW, discharged: r.data.discharged }));
  return { view: r.data, sheet, html, txt: text(html) };
}

describe("sign-off sheet renders every engine reason (AC-08.3)", () => {
  for (const m of mockCases()) {
    it(`${m.snapshot.id}: each reason's words and owner department appear on the page`, async () => {
      const { view, txt } = await render(m.snapshot.id);
      if (view.case.status === "discharged") return; // locked record: no reasons to show, checked below
      for (const reason of view.case.eligibility.reasons) {
        expect(txt).toContain(reason.message);
        expect(txt).toContain(DEPARTMENT_LABEL[reason.owner]);
      }
    });
  }

  it("a case the engine cannot judge shows the engine's own message, not only fixed text", async () => {
    const { view, txt } = await render("CF-2026-0139");
    const reason = view.case.eligibility.reasons.find((r) => r.requirementId === "case_status");
    expect(reason).toBeDefined();
    expect(txt).toContain(reason!.message); // "Case is requested"
  });

  it("a ready case says so in words, not only by colour", async () => {
    const { txt } = await render("CF-2026-0138");
    expect(txt).toContain("Ready for checkout");
  });

  it("a discharged case shows who discharged it and that the record is locked", async () => {
    const { txt } = await render("CF-2026-0131");
    expect(txt).toMatch(/Discharged by .*Rahul Roy/);
    expect(txt).toContain("locked");
  });
});

describe("no invented signatures", () => {
  it('"Department tasks closed" never names a signer: nobody signs that line', async () => {
    for (const m of mockCases()) {
      const { sheet } = await render(m.snapshot.id);
      const line = sheet.lines.find((l) => l.id === "mandatory_activities_closed")!;
      expect(line.signed).toBeNull();
    }
  });

  it("every signer shown on the page is a real stamp from the case record", async () => {
    for (const m of mockCases()) {
      const { view, sheet } = await render(m.snapshot.id);
      const stamps = [
        ...view.activities.map((a) => a.completed),
        ...view.clearances.map((c) => c.decided),
        ...view.documents.flatMap((d) => d.versions.map((v) => v.decided)),
      ].filter(Boolean);
      for (const l of sheet.lines) if (l.signed) expect(stamps).toContainEqual(l.signed);
    }
  });
});
