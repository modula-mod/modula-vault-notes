import {Field, Form, ModuleScreen, Stack, Text, screen, useForm, useRecord, type FieldDefinition} from "@modula/product-ui";
import {ReturnHomeButton} from "../components/ReturnHome";
import {errorState, loadingState} from "../components/ScreenStates";
import {createFromTemplateAction} from "../features/templates/template-actions";
import {NOTE_BODY_FIELD} from "../lib/validation";

const templateTitle: FieldDefinition = {
  id: "titlePattern", type: "text", label: "Note title", required: true,
  validation: {maxLength: 240},
};

function UseTemplateScreen() {
  const template = useRecord({id: "template", type: "template", idParam: "templateId"});
  const form = useForm({id: "templateReview"});
  return (
    <ModuleScreen title="Review new note">
      <ReturnHomeButton />
      <Text text="Edit the copy and replace any date placeholders. The original template stays unchanged." />
      <Form action={createFromTemplateAction} accessibility={{label: "Review new note", role: "form"}}>
        <Stack direction="vertical" gap="regular">
          <Field binding={form} field={templateTitle} />
          <Field binding={form} field={NOTE_BODY_FIELD} />
        </Stack>
      </Form>
    </ModuleScreen>
  );
}

export const useTemplateScreen = screen("useTemplate", "form", "Review new note", UseTemplateScreen, {
  states: {
    loading: loadingState("Opening template"),
    error: errorState("Could not open this template or create the note."),
    permissionDenied: errorState("You need access to the template and permission to create notes."),
    offline: errorState("Reconnect to create a note from this template."),
  },
});
