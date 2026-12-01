import { useState, type ReactNode } from "react";
import {
  Button,
  ControlSizeProvider,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import {
  insetClass,
  Stack,
} from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import type { FieldDef, FieldValue } from "../../core";
import { useResolveCellEditor } from "../cell-editor-slot";

const editIcon = symbol("edit");

const noop = (): void => {};

/**
 * Whether `field` can be edited on `row` right now — the same gates
 * `FieldCell` applies before it offers its pencil: a write-back declared, the
 * field's values known (not pending, not failed) and this row's own read
 * answered.
 */
export function isFieldEditableOn(
  field: FieldDef<unknown>,
  row: unknown,
): boolean {
  if (field.onEdit == null && field.onEditValues == null) return false;
  if (field.readError || field.pending === true) return false;
  const rowState = field.rowState?.(row);
  return rowState === undefined || rowState.status === "known";
}

/**
 * Whether `field` writes back, its values are known and its type has an
 * editor — the view-wide half of {@link isFieldEditableOn} (a row's own read
 * is the other).
 */
export function hasFieldEditor(
  field: FieldDef<unknown>,
  resolveEditor: ReturnType<typeof useResolveCellEditor>,
): boolean {
  if (field.onEdit == null && field.onEditValues == null) return false;
  if (field.readError || field.pending === true) return false;
  return (
    resolveEditor({
      field,
      value: null,
      raw: undefined,
      onCommit: noop,
      onCommitValues: noop,
      onCancel: noop,
    }) !== undefined
  );
}

/**
 * The touch path into a row's field editors, listed in its `⋯` (row-actions'
 * `RowActionsMenu`): one "Edit <field>" entry per field the view draws that
 * is editable on this row and has a type editor. Tapping one puts that
 * field's own inline editor (the same `DataViewSlots.CellEditor` the pencil
 * opens) in its place; committing writes back through the field's
 * `onEdit` / `onEditValues` and closes the `⋯`, cancelling returns to the
 * list.
 *
 * Touch only: on a pointer with hover the pencil beside each value is the
 * way in, and `EditableCell` draws none on touch — so a value edited on a
 * phone is reached here, whether or not the view drew it editable in place
 * (the phone table's meta line is read-only).
 */
export function FieldEditEntries(props: {
  row: unknown;
  fields: readonly FieldDef<unknown>[];
  close: () => void;
}): ReactNode {
  const { row, close } = props;
  const resolveEditor = useResolveCellEditor();
  const [editingId, setEditingId] = useState<string | null>(null);
  const editorFor = (
    field: FieldDef<unknown>,
    onDone: () => void,
  ): ReactNode | undefined =>
    resolveEditor({
      field,
      value: field.value?.(row),
      values: field.values?.(row),
      raw: row,
      onCommit: (next: FieldValue) => {
        setEditingId(null);
        onDone();
        void field.onEdit?.(row, next);
      },
      onCommitValues: (next: string[]) => {
        setEditingId(null);
        onDone();
        void field.onEditValues?.(row, next);
      },
      onCancel: () => setEditingId(null),
    });
  // The view offers only fields with an editor (`hasFieldEditor`); this row
  // adds its own read state.
  const fields = props.fields.filter((f) => isFieldEditableOn(f, row));
  if (fields.length === 0) return null;

  const editing = fields.find((f) => f.id === editingId);
  if (editing) {
    return (
      <Stack
        gap="2xs"
        align="stretch"
        className={insetClass({ x: "xs", y: "xs" })}
        data-field-editor={editing.id}
      >
        <Text variant="caption" tone="muted">
          {editing.label}
        </Text>
        {editorFor(editing, close)}
      </Stack>
    );
  }
  // `md`: these are entries of a sheet a finger taps, not chrome inside a
  // line of data (the cluster around them declares `xs`).
  return (
    <ControlSizeProvider size="md">
      <Stack gap="none" align="start">
        {fields.map((f) => (
          <Button key={f.id} variant="ghost" onClick={() => setEditingId(f.id)}>
            <Icon icon={editIcon} />
            Edit {f.label}
          </Button>
        ))}
      </Stack>
    </ControlSizeProvider>
  );
}
