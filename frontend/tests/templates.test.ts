import {describe, expect, it} from "vitest";
import {action, artifact, nodes, view} from "./artifact";

describe("Vault advanced surfaces", () => {
  it("registers templates and Daily Note through reviewed functions", () => {
    expect(nodes(view("templates").root).map(node => node.type)).toContain("recordList");
    expect(artifact.actions.filter(item => item.family === "function.invoke").map(item => item.id).sort()).toEqual(["createDailyNote", "createFromTemplate"]);
    expect(action("reviewTemplate")).toMatchObject({family: "route.open", route: "/template/:templateId/use", recordParam: "templateId"});
    expect(nodes(view("templates").root).some(node => node.action === "reviewTemplate")).toBe(true);
    const review = view("useTemplate");
    expect(review.kind).toBe("form");
    expect(review.bindings).toContainEqual(expect.objectContaining({source: "record.detail", recordType: "template", recordIdParam: "templateId"}));
    expect(nodes(review.root).flatMap(node => node.field ? [node.field.id] : [])).toEqual(["titlePattern", "document"]);
    expect(nodes(review.root).some(node => node.action === "createFromTemplate")).toBe(true);
    for (const [id, name, bindings] of [
      ["createFromTemplate", "note.create", [
        {target: "title", source: {kind: "formField", fieldId: "titlePattern"}},
        {target: "document", source: {kind: "formField", fieldId: "document"}},
      ]],
      ["createDailyNote", "note.create-daily", [{target: "date", source: {kind: "localDate"}}]],
    ] as const) {
      expect(action(id)).not.toHaveProperty("functionId");
      expect(action(id)).toMatchObject({family: "function.invoke", functionInvoke: {
        contractVersion: "1", functionId: "digital.modula.vault-notes.function." + name, functionVersion: "1.0.0",
        inputBindings: [...bindings, {target: "idempotencyKey", source: {kind: "idempotencyKey"}}],
        onSuccess: {kind: "route.open", route: "/note/:noteId", routeParams: [{name: "noteId", source: {kind: "outputField", field: "id"}}]},
      }});
    }
  });

  it("keeps history, attachments, and graph honest about host capabilities", () => {
    expect(view("history").states?.empty?.type).toBe("emptyState");
    expect(nodes(view("attachments").root).map(node => node.text)).toContain("Open a note to add, view, or remove its files.");
    expect(view("graph").states?.capabilityUnavailable?.text).toContain("unavailable");
  });
});
