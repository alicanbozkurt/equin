import {
  getSecret,
  setSecret,
  deleteSecret,
  getSecretMetadata,
} from "@plugins/infra/plugins/secrets/server";
import {
  SecretsMainOfflineError,
  SecretsRefusedError,
} from "@plugins/infra/plugins/secrets/core";
import type { FieldStorageProvider } from "@plugins/config_v2/server";
import { getAllDescriptors } from "@plugins/config_v2/server";
import { configSecretMetaServed } from "./resource";
import { CONFIG_FIELD_SECRETS } from "../../core";

function secretKey(descriptorName: string, fieldKey: string): string {
  return `${descriptorName}.${fieldKey}`;
}

function findStorePath(descriptorName: string): string | undefined {
  for (const [path, desc] of getAllDescriptors()) {
    if (desc.name === descriptorName) return path;
  }
  return undefined;
}

export const secretStorageProvider: FieldStorageProvider = {
  async load(descriptorName, fieldKey) {
    try {
      const key = secretKey(descriptorName, fieldKey);
      const ref = { namespace: CONFIG_FIELD_SECRETS, key };
      const value = await getSecret(ref);
      const meta = await getSecretMetadata(ref);
      return { value: value ?? "", set: meta.set };
    } catch (err) {
      if (err instanceof SecretsMainOfflineError) {
        return { value: "", set: false };
      }
      // Not main: `config-fields` is main-only, so this checkout is not handed
      // the value. It is set (Settings shows so, from the metadata); the
      // value stays main's, and a save here is refused with the reason.
      if (err instanceof SecretsRefusedError) {
        console.warn(
          `[config-fields] ${descriptorName}.${fieldKey}: not handed to this checkout — ${err.message}`,
        );
        return { value: "", set: true };
      }
      throw err;
    }
  },

  async save(descriptorName, fieldKey, value) {
    await setSecret(
      {
        namespace: CONFIG_FIELD_SECRETS,
        key: secretKey(descriptorName, fieldKey),
      },
      value,
    );
    const path = findStorePath(descriptorName);
    if (path) configSecretMetaServed.notify({ path });
  },

  async clear(descriptorName, fieldKey) {
    await deleteSecret({
      namespace: CONFIG_FIELD_SECRETS,
      key: secretKey(descriptorName, fieldKey),
    });
    const path = findStorePath(descriptorName);
    if (path) configSecretMetaServed.notify({ path });
  },
};
