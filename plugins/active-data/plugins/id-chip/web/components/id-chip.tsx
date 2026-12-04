import { renderInlineChip } from "@plugins/primitives/plugins/text-editor/plugins/inline-chip/web";

/**
 * The chip of any registered id, drawn outside the inline-chip hosts (a tool
 * call's target, a teammate message): `<IdChip id="task-…" />` renders the
 * same chip a transcript draws for that token — through the inline-chip
 * registry, where `idChip` registered the kind's chip — so a consumer never
 * names the family that owns the kind. A token no chip claims is the text as
 * given.
 */
export function IdChip({ id }: { id: string }) {
  return renderInlineChip(id) ?? <>{id}</>;
}
