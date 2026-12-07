import {Metadata, RecordRow, Row, Stack, Text, type BindingRef} from "@modula/product-ui";
import {NoteMetadata} from "./NoteMetadata";
import {NotePreview} from "./NotePreview";

export function SearchResultRow({note}: {note: BindingRef}) {
  return (
    <RecordRow binding={note} accessibility={{label: "Search result", role: "listitem"}}>
      <Stack direction="vertical" gap="compact">
        <Text binding={note} valuePath="title" accessibility={{role: "header"}} />
        <NotePreview note={note} />
        <Row gap="compact">
          <Metadata binding={note} valuePath="metadata.folderName" accessibility={{label: "Folder"}} />
          <Metadata binding={note} valuePath="metadata.wordCount" accessibility={{label: "Word count"}} />
          <Metadata binding={note} valuePath="metadata.readingTimeMinutes" accessibility={{label: "Reading time in minutes"}} />
        </Row>
        <NoteMetadata note={note} />
      </Stack>
    </RecordRow>
  );
}
