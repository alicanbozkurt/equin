import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { Apps } from "@plugins/apps-core/web";
import { keyboardPartyApp } from "../core";
import { KeyboardPartyLayout } from "./components/keyboard-party-layout";
import { PhoneActions } from "@plugins/apps-core/plugins/phone-actions/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { PartySettingsSheet } from "@plugins/apps/plugins/keyboard-party/plugins/party/web";

export default {
  description:
    "App shell for Keyboard Party: registers the /keyboard-party app entry, whose one page is the party stage. On a phone its ⋯ opens only on a two-second hold, and holds Party settings.",
  contributions: [
    Apps.App({
      app: keyboardPartyApp,
      component: KeyboardPartyLayout,
      // A child plays here: a tap on the phone's ⋯ must not leave the party
      // or open its settings — a grown-up holds it.
      phoneButton: "held",
    }),
    // On a phone the party's settings are an entry of the ⋯ (held to open),
    // offered only while the party is the focused app; the stage draws no
    // settings button there.
    PhoneActions.Action({
      id: "party-settings",
      label: "Party settings",
      icon: symbol("tune"),
      component: PartySettingsSheet,
      app: keyboardPartyApp,
    }),
  ],
} satisfies PluginDefinition;
