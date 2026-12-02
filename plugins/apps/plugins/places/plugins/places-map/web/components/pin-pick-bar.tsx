import type { ReactNode } from "react";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { Surface } from "@plugins/primitives/plugins/css/plugins/surface/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import {
  Button,
  Input,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { transient } from "@plugins/primitives/plugins/kept-state/core";
import type { LatLng } from "@plugins/map/core";
import {
  placeName,
  type Place,
} from "@plugins/apps/plugins/places/plugins/places-core/core";

/**
 * The map is asked for a point: to drop a new custom place (named here
 * first), or to move a custom place's pin. Or the point is already given — a
 * spot held on the map (`spot`): named here, then saved.
 */
export type PinPick =
  | { kind: "drop"; name: string }
  | { kind: "move"; place: Place }
  | { kind: "spot"; at: LatLng; name: string };

/** What a held spot is called when it is saved without a name. */
export const SPOT_FALLBACK_NAME = "Dropped pin";

/** The name a held spot is saved under: the typed one, else the fallback. */
export function spotName(pick: { name: string }): string {
  const name = pick.name.trim();
  return name === "" ? SPOT_FALLBACK_NAME : name;
}

/** The name a drop will create, or null while there is none to drop yet. */
export function dropName(pick: PinPick): string | null {
  if (pick.kind !== "drop") return null;
  const name = pick.name.trim();
  return name === "" ? null : name;
}

/**
 * The floating bar while the map is in pick mode: the new pin's name (a drop
 * needs one before the map takes a click), what a click will do, and Cancel.
 * For a held spot: its name (optional — saved as "Dropped pin"), Save and
 * Cancel.
 */
export function PinPickBar({
  pick,
  phone,
  topInset,
  onNameChange,
  onSaveSpot,
  onCancel,
}: {
  pick: PinPick;
  /** Drawn on a phone: a narrower field, so the bar fits a phone's width. */
  phone: boolean;
  /** Room left above the bar, px (a phone's chips over the map). */
  topInset: number;
  onNameChange: (name: string) => void;
  /** Save the held spot under its name (`spot` only). */
  onSaveSpot: () => Promise<void>;
  onCancel: () => void;
}): ReactNode {
  if (pick.kind === "spot") {
    return (
      <Surface level="overlay" className="p-sm" style={{ marginTop: topInset }}>
        {/* A form: Enter in the field submits through Save itself, so it
            shares the button's pending state (no second save while one runs). */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
          }}
        >
          <Line className="gap-sm">
            <Input
              keep={transient(
                "controlled by PlacesScreen's held spot, a transient map mode a reload ends",
              )}
              value={pick.name}
              onChange={(e) => onNameChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") onCancel();
              }}
              placeholder="Name this spot"
              aria-label="Name of the dropped pin"
              className={phone ? "w-36" : "w-56"}
            />
            <Button type="submit" onClick={onSaveSpot}>
              Save
            </Button>
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          </Line>
        </form>
      </Surface>
    );
  }
  const hint =
    pick.kind === "move"
      ? `Click the map where “${placeName(pick.place)}” goes`
      : dropName(pick) === null
        ? "Name the pin, then click the map where it goes"
        : "Click the map where it goes";
  return (
    <Surface level="overlay" className="p-sm" style={{ marginTop: topInset }}>
      <Line className="gap-sm">
        {pick.kind === "drop" ? (
          <Input
            keep={transient(
              "controlled by PlacesScreen's pick mode, a transient map mode a reload ends",
            )}
            autoFocus
            value={pick.name}
            onChange={(e) => onNameChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onCancel();
            }}
            placeholder="Name the pin"
            aria-label="Custom pin name"
            className="w-56"
          />
        ) : null}
        <Text variant="caption" tone="muted">
          {hint}
        </Text>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </Line>
    </Surface>
  );
}
