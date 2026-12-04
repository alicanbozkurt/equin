import type { ReactNode } from "react";
import { computerVolume } from "@plugins/infra/plugins/paths/plugins/file-systems/core";
import { useLive } from "@plugins/network/plugins/live/web";
import {
  Meter,
  RingMeter,
} from "@plugins/primitives/plugins/css/plugins/meter/web";
import { Center } from "@plugins/primitives/plugins/css/plugins/center/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import {
  ControlSizeProvider,
  SidebarMenu,
  SidebarMenuItem,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { useHomeDir } from "@plugins/apps/plugins/file-explorer/plugins/browser/web";
import { formatSize } from "@plugins/apps/plugins/file-explorer/plugins/browser/core";

/** On the places' icon column: the sidebar's rail plus a row's own padding. */
const METER_INSET = {
  paddingInline: "calc(var(--sidebar-rail) + var(--sidebar-row-pad-x))",
};

interface VolumeReading {
  name: string;
  total: number;
  free: number;
  used: number;
  /** The used share, 0..1. */
  fraction: number;
}

/**
 * The startup volume's reading, or `null` while there is nothing to draw:
 * until the volume has answered — a meter at zero would claim an empty disk —
 * nor when it cannot (the startup-volume place says why), nor on a host
 * without the computer's disk: only it has a volume to measure — nor under a
 * stand-in home folder (the startup volume is a fact about the machine; a
 * stand-in home names none). Free space is a `files.computer.volume` snapshot
 * — measured as the sidebar mounts (nothing signals a change).
 */
function useStartupVolume(): VolumeReading | null {
  const volume = useLive(computerVolume, { path: "/" });
  const home = useHomeDir();
  if (home.kind === "ready" && home.standIn) return null;
  switch (volume.status) {
    case "loading":
    case "error":
    case "unavailable":
      return null;
    case "ready":
      break;
  }
  const { name, total, free } = volume.data;
  const used = Math.max(0, total - free);
  return { name, total, free, used, fraction: total > 0 ? used / total : 0 };
}

/**
 * The startup volume's storage, at the foot of the Places sidebar: its name,
 * a bar filled to the used fraction, and "X GB free of Y GB".
 */
export function StorageMeter(): ReactNode {
  const reading = useStartupVolume();
  if (reading === null) return null;
  const { name, total, free, used, fraction } = reading;
  return (
    // A compact region: its captions take the small rung (`2xs`).
    <ControlSizeProvider size="xs">
      <Stack gap="none" className="pt-sm pb-lg" style={METER_INSET}>
        <Text variant="caption" tone="faint">
          {name}
        </Text>
        <div className="py-xs">
          <Meter
            value={fraction}
            label={`${name} storage used`}
            valueText={`${formatSize(used)} of ${formatSize(total)}`}
          />
        </div>
        <Text variant="caption" tone="faint">
          {formatSize(free)} free of {formatSize(total)}
        </Text>
      </Stack>
    </ControlSizeProvider>
  );
}

/**
 * The storage meter's icon-rail form: the same reading as a glyph-sized ring
 * on the rail's glyph column, its words in the tooltip (the peek shows the
 * full meter).
 */
export function StorageRing(): ReactNode {
  const reading = useStartupVolume();
  if (reading === null) return null;
  const { name, total, free, used, fraction } = reading;
  return (
    <SidebarMenu className="pb-lg">
      <SidebarMenuItem>
        {/* The rail glyph's box (a rail row is `size-8`), so the ring sits
            on the places' glyph column. */}
        <Center className="size-8">
          <RingMeter
            value={fraction}
            label={`${name} storage used`}
            valueText={`${formatSize(used)} of ${formatSize(total)}`}
            title={`${name}: ${formatSize(free)} free of ${formatSize(total)}`}
            className="size-sidebar-icon"
          />
        </Center>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
