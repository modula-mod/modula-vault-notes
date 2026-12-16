import {action} from "@modula/product-ui";
import {VAULT_PATHS} from "../../lib/routes";

export const reviewTemplateAction = action({
  id: "reviewTemplate",
  family: "route.open",
  label: "Use template",
  route: VAULT_PATHS.useTemplate,
  recordParam: "templateId",
});

export const createFromTemplateAction = action({
  id: "createFromTemplate",
  family: "function.invoke",
  label: "Create note",
  functionInvoke: {
    contractVersion: "1",
    functionId: "digital.modula.vault-notes.function.note.create",
    functionVersion: "1.0.0",
    inputBindings: [
      {target: "title", source: {kind: "formField", fieldId: "titlePattern"}},
      {target: "document", source: {kind: "formField", fieldId: "document"}},
      {target: "idempotencyKey", source: {kind: "idempotencyKey"}},
    ],
    onSuccess: {kind: "route.open", route: VAULT_PATHS.note, routeParams: [
      {name: "noteId", source: {kind: "outputField", field: "id"}},
    ]},
  },
});

export const createDailyNoteAction = action({
  id: "createDailyNote",
  family: "function.invoke",
  label: "Open today’s note",
  functionInvoke: {
    contractVersion: "1",
    functionId: "digital.modula.vault-notes.function.note.create-daily",
    functionVersion: "1.0.0",
    inputBindings: [
      {target: "date", source: {kind: "localDate"}},
      {target: "idempotencyKey", source: {kind: "idempotencyKey"}},
    ],
    onSuccess: {kind: "route.open", route: VAULT_PATHS.note, routeParams: [
      {name: "noteId", source: {kind: "outputField", field: "id"}},
    ]},
  },
});
